import CoreMotion
import ExpoModulesCore
import Foundation

private let WALKING_EVENT = "onWalkingUpdate"
private let STOP_WALKING_DELAY_SECONDS = 5.0

private enum WalkingState: String {
  case walking
  case still
  case unknown
}

public final class WalkingDetectionModule: Module {
  private let pedometer = CMPedometer()
  private let stateQueue = DispatchQueue(label: "nl.storywalk.walking-detection")
  private var sessionId: String?
  private var sessionStart = Date()
  private var steps = 0
  private var state = WalkingState.unknown
  private var pendingStill: DispatchWorkItem?

  public func definition() -> ModuleDefinition {
    Name("StoryWalkWalkingDetection")
    Events(WALKING_EVENT)

    AsyncFunction("isAvailableAsync") {
      [
        "stepCounter": CMPedometer.isStepCountingAvailable(),
        "activityRecognition": CMPedometer.isPedometerEventTrackingAvailable()
      ]
    }

    AsyncFunction("startTracking") { (sessionId: String) in
      guard CMPedometer.isStepCountingAvailable() || CMPedometer.isPedometerEventTrackingAvailable() else {
        throw WalkingDetectionUnavailableException()
      }
      self.start(sessionId: sessionId)
    }

    AsyncFunction("stopTracking") { (sessionId: String) in
      self.stop(sessionId: sessionId)
    }

    AsyncFunction("getCurrentState") {
      self.stateQueue.sync { self.state.rawValue }
    }

    AsyncFunction("getCurrentSteps") {
      self.stateQueue.sync { self.steps }
    }

    AsyncFunction("refreshAsync") { (promise: Promise) in
      guard CMPedometer.isStepCountingAvailable() else {
        promise.resolve(self.stateQueue.sync { self.currentUpdateLocked() })
        return
      }
      let session = self.stateQueue.sync { (self.sessionStart, self.sessionId) }
      guard let sessionId = session.1 else {
        promise.resolve(self.stateQueue.sync { self.currentUpdateLocked() })
        return
      }
      self.pedometer.queryPedometerData(from: session.0, to: Date()) { data, error in
        if let error {
          promise.reject(WalkingDetectionException().causedBy(error))
          return
        }
        guard let data else {
          promise.reject(WalkingDetectionException())
          return
        }
        let update = self.recordSteps(data.numberOfSteps.intValue, sessionId: sessionId)
        promise.resolve(update)
      }
    }

    AsyncFunction("setManualPaused") { (_: Bool) in }
    AsyncFunction("setAudioControlsActive") { (_: Bool) in }

    OnDestroy {
      self.stop(sessionId: self.sessionId)
    }
  }

  private func start(sessionId: String) {
    stateQueue.sync {
      pendingStill?.cancel()
      self.sessionId = sessionId
      sessionStart = Date()
      steps = 0
      state = .unknown
      emitUpdateLocked()
    }

    if CMPedometer.isStepCountingAvailable() {
      pedometer.startUpdates(from: sessionStart) { [weak self] data, error in
        guard let self else { return }
        if let error {
          self.emitError(String(describing: error), sessionId: sessionId)
          return
        }
        guard let data else { return }
        self.recordSteps(data.numberOfSteps.intValue, sessionId: sessionId)
      }
    }

    if CMPedometer.isPedometerEventTrackingAvailable() {
      pedometer.startEventUpdates { [weak self] event, error in
        guard let self else { return }
        if let error {
          self.emitError(String(describing: error), sessionId: sessionId)
          return
        }
        guard let event else { return }
        switch event.type {
        case .resume:
          self.recordWalking(sessionId: sessionId)
        case .pause:
          self.scheduleStill(sessionId: sessionId)
        @unknown default:
          break
        }
      }
    }
  }

  private func stop(sessionId: String?) {
    let shouldStop = stateQueue.sync { () -> Bool in
      guard sessionId == nil || self.sessionId == sessionId else { return false }
      pendingStill?.cancel()
      pendingStill = nil
      self.sessionId = nil
      state = .unknown
      steps = 0
      return true
    }
    if shouldStop {
      pedometer.stopUpdates()
      pedometer.stopEventUpdates()
    }
  }

  @discardableResult
  private func recordSteps(_ count: Int, sessionId: String) -> [String: Any] {
    stateQueue.sync {
      guard self.sessionId == sessionId else { return currentUpdateLocked() }
      if count > steps {
        steps = count
        state = .walking
        pendingStill?.cancel()
        scheduleStillLocked(sessionId: sessionId)
      }
      return emitUpdateLocked()
    }
  }

  private func recordWalking(sessionId: String) {
    stateQueue.async {
      guard self.sessionId == sessionId else { return }
      self.pendingStill?.cancel()
      self.pendingStill = nil
      self.state = .walking
      self.emitUpdateLocked()
    }
  }

  private func scheduleStill(sessionId: String) {
    stateQueue.async {
      guard self.sessionId == sessionId else { return }
      self.scheduleStillLocked(sessionId: sessionId)
    }
  }

  private func scheduleStillLocked(sessionId: String) {
    pendingStill?.cancel()
    let work = DispatchWorkItem { [weak self] in
      guard let self, self.sessionId == sessionId else { return }
      self.pendingStill = nil
      self.state = .still
      self.emitUpdateLocked()
    }
    pendingStill = work
    stateQueue.asyncAfter(deadline: .now() + STOP_WALKING_DELAY_SECONDS, execute: work)
  }

  private func emitError(_ message: String, sessionId: String) {
    stateQueue.async {
      guard self.sessionId == sessionId else { return }
      var update = self.currentUpdateLocked()
      update["error"] = message
      self.sendEvent(WALKING_EVENT, update)
    }
  }

  @discardableResult
  private func emitUpdateLocked() -> [String: Any] {
    let update = currentUpdateLocked()
    sendEvent(WALKING_EVENT, update)
    return update
  }

  private func currentUpdateLocked() -> [String: Any] {
    var update: [String: Any] = [
      "state": state.rawValue,
      "steps": steps,
      "timestamp": Date().timeIntervalSince1970 * 1000
    ]
    if let sessionId {
      update["sessionId"] = sessionId
    }
    return update
  }
}

internal final class WalkingDetectionUnavailableException: Exception {
  override var reason: String {
    "Core Motion walking detection is not available on this device."
  }
}

internal final class WalkingDetectionException: Exception {
  override var reason: String {
    "Core Motion could not update walking data."
  }
}

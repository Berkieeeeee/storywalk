package expo.modules.storywalkstepcounter

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.DetectedActivity
import com.google.common.util.concurrent.ListenableFuture

private const val CHANNEL_ID = "storywalk-step-tracking"
private const val NOTIFICATION_ID = 8702
private const val AUDIO_CONTROLS_SERVICE = "expo.modules.audio.service.AudioControlsService"
private const val STOP_WALKING_DELAY_MS = 5_000L
private const val WAKE_AFTER_EVENT_MS = 10_000L

class StepTrackingService : Service(), SensorEventListener {
  private val handler = Handler(Looper.getMainLooper())
  private var sensorManager: SensorManager? = null
  private var stepSensor: Sensor? = null
  private var sessionId: String? = null
  private var walkingState = "unknown"
  private var steps = 0L
  private var lastRawSteps: Long? = null
  private var sensorRegistered = false
  private var transitionsRegistered = false
  private var isForeground = false
  private var manualPaused = false
  private var audioControlsActive = false
  private var wakeLock: PowerManager.WakeLock? = null
  private var pendingStill: Runnable? = null
  private var audioController: MediaController? = null
  private var audioControllerFuture: ListenableFuture<MediaController>? = null
  private var audioControllerRetry: Runnable? = null
  private var observedPlaying: Boolean? = null
  private var expectedPlaying: Boolean? = null

  private val audioListener = object : Player.Listener {
    override fun onIsPlayingChanged(isPlaying: Boolean) {
      val previous = observedPlaying
      observedPlaying = isPlaying
      if (expectedPlaying == isPlaying) {
        expectedPlaying = null
        return
      }
      if (previous == true && !isPlaying) {
        manualPaused = true
        savePreferences()
        emitUpdate()
      } else if (previous == false && isPlaying && manualPaused) {
        manualPaused = false
        savePreferences()
        emitUpdate()
      }
      if (manualPaused && isPlaying) {
        commandPlayback(false)
      } else {
        applyWalkingStateToAudio()
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    stepSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER, true)
      ?: sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    val preferences = preferences()
    walkingState = preferences.getString(PREF_STATE, "unknown") ?: "unknown"
    steps = preferences.getLong(PREF_STEPS, 0L)
    lastRawSteps = if (preferences.contains(PREF_LAST_RAW_STEPS)) {
      preferences.getLong(PREF_LAST_RAW_STEPS, 0L)
    } else {
      null
    }
    manualPaused = preferences.getBoolean(PREF_MANUAL_PAUSED, false)
    audioControlsActive = preferences.getBoolean(PREF_AUDIO_CONTROLS_ACTIVE, false)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val requestedSession = intent?.getStringExtra(EXTRA_SESSION_ID)
    when (intent?.action) {
      ACTION_STOP -> {
        if (requestedSession != null && requestedSession == sessionId) {
          stopTracking(startId)
        }
        return START_NOT_STICKY
      }
      ACTION_START -> {
        if (requestedSession.isNullOrBlank()) {
          emitError(requestedSession.orEmpty(), "The walking session has no valid id.")
          stopSelfResult(startId)
          return START_NOT_STICKY
        }
        if (sessionId != requestedSession) beginSession(requestedSession)
        if (!startAsForeground()) {
          emitError(requestedSession, "Android could not start the walking foreground service.")
          stopTracking(startId)
          return START_NOT_STICKY
        }
        startSensorsAndTransitions()
        return START_STICKY
      }
      ACTION_ACTIVITY_TRANSITION -> {
        if (sessionId == null) restoreSession()
        if (sessionId != null && (requestedSession == null || requestedSession == sessionId)) {
          if (!isForeground) {
            if (!startAsForeground()) return START_NOT_STICKY
            startSensorsAndTransitions()
          }
          handleActivityTransition(
            intent.getIntExtra(EXTRA_ACTIVITY_TYPE, -1),
            intent.getIntExtra(EXTRA_TRANSITION_TYPE, -1),
          )
        }
      }
      ACTION_MANUAL_PAUSE -> {
        manualPaused = intent.getBooleanExtra(EXTRA_MANUAL_PAUSED, false)
        savePreferences()
        emitUpdate()
        applyWalkingStateToAudio()
      }
      ACTION_AUDIO_CONTROLS -> {
        audioControlsActive = intent.getBooleanExtra(EXTRA_AUDIO_CONTROLS_ACTIVE, false)
        if (audioControlsActive) connectAudioController() else releaseAudioController()
      }
      null -> {
        if (sessionId == null) restoreSession()
        if (sessionId != null) {
          if (!startAsForeground()) return START_NOT_STICKY
          startSensorsAndTransitions()
          return START_STICKY
        }
      }
      else -> Unit
    }
    if (sessionId == null) stopSelfResult(startId)
    return if (sessionId == null) START_NOT_STICKY else START_STICKY
  }

  private fun beginSession(newSessionId: String) {
    unregisterSensor()
    removeActivityTransitions()
    cancelPendingStill()
    sessionId = newSessionId
    walkingState = "unknown"
    steps = 0L
    lastRawSteps = null
    manualPaused = false
    savePreferences()
    emitUpdate()
  }

  private fun restoreSession() {
    val preferences = preferences()
    sessionId = preferences.getString(PREF_SESSION_ID, null)
    if (sessionId == null) return
    walkingState = preferences.getString(PREF_STATE, "unknown") ?: "unknown"
    steps = preferences.getLong(PREF_STEPS, 0L)
    lastRawSteps = if (preferences.contains(PREF_LAST_RAW_STEPS)) {
      preferences.getLong(PREF_LAST_RAW_STEPS, 0L)
    } else {
      null
    }
    manualPaused = preferences.getBoolean(PREF_MANUAL_PAUSED, false)
    audioControlsActive = preferences.getBoolean(PREF_AUDIO_CONTROLS_ACTIVE, false)
  }

  private fun startSensorsAndTransitions() {
    val activeSession = sessionId ?: return
    if (stepSensor != null && !sensorRegistered) {
      sensorRegistered = sensorManager?.registerListener(
        this,
        stepSensor,
        SensorManager.SENSOR_DELAY_NORMAL,
      ) == true
      if (!sensorRegistered) {
        emitError(activeSession, "Android could not register the step counter sensor.")
      }
    }

    startActivityTransitions(activeSession)
    holdAwake()
    emitUpdate()
    if (audioControlsActive) connectAudioController()
  }

  private fun startActivityTransitions(activeSession: String) {
    if (transitionsRegistered) return
    if (
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
      ContextCompat.checkSelfPermission(this, Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED
    ) {
      Log.w("StoryWalkWalking", "Activity recognition permission is missing; step-counter fallback remains active.")
      return
    }

    val transitions = listOf(
      transition(DetectedActivity.WALKING, ActivityTransition.ACTIVITY_TRANSITION_ENTER),
      transition(DetectedActivity.WALKING, ActivityTransition.ACTIVITY_TRANSITION_EXIT),
      transition(DetectedActivity.STILL, ActivityTransition.ACTIVITY_TRANSITION_ENTER),
      transition(DetectedActivity.STILL, ActivityTransition.ACTIVITY_TRANSITION_EXIT),
    )
    val request = ActivityTransitionRequest(transitions)
    val pendingIntent = activityTransitionPendingIntent(activeSession)
    ActivityRecognition.getClient(this)
      .requestActivityTransitionUpdates(request, pendingIntent)
      .addOnSuccessListener {
        transitionsRegistered = true
      }
      .addOnFailureListener { error ->
        Log.w("StoryWalkWalking", "Activity transitions are unavailable; step-counter fallback remains active.", error)
      }
  }

  private fun transition(activity: Int, type: Int) =
    ActivityTransition.Builder()
      .setActivityType(activity)
      .setActivityTransition(type)
      .build()

  private fun activityTransitionPendingIntent(activeSession: String): PendingIntent {
    val intent = Intent(this, ActivityTransitionReceiver::class.java)
      .setAction(ACTION_ACTIVITY_TRANSITION)
      .putExtra(EXTRA_SESSION_ID, activeSession)
    return PendingIntent.getBroadcast(
      this,
      activeSession.hashCode(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun removeActivityTransitions() {
    val activeSession = sessionId ?: return
    if (!transitionsRegistered) return
    ActivityRecognition.getClient(this)
      .removeActivityTransitionUpdates(activityTransitionPendingIntent(activeSession))
      .addOnFailureListener { error ->
        Log.w("StoryWalkWalking", "Could not remove activity transition updates.", error)
      }
    transitionsRegistered = false
  }

  private fun handleActivityTransition(activity: Int, transition: Int) {
    when {
      activity == DetectedActivity.WALKING && transition == ActivityTransition.ACTIVITY_TRANSITION_ENTER ->
        markWalking()
      activity == DetectedActivity.WALKING && transition == ActivityTransition.ACTIVITY_TRANSITION_EXIT ->
        scheduleStill()
      activity == DetectedActivity.STILL && transition == ActivityTransition.ACTIVITY_TRANSITION_ENTER ->
        scheduleStill()
    }
  }

  private fun markWalking() {
    cancelPendingStill()
    if (walkingState != "walking") {
      walkingState = "walking"
      savePreferences()
      emitUpdate()
    }
    applyWalkingStateToAudio()
  }

  private fun scheduleStill() {
    cancelPendingStill()
    holdAwake()
    val work = Runnable {
      pendingStill = null
      if (sessionId == null || walkingState == "still") return@Runnable
      walkingState = "still"
      savePreferences()
      emitUpdate()
      applyWalkingStateToAudio()
    }
    pendingStill = work
    handler.postDelayed(work, STOP_WALKING_DELAY_MS)
  }

  private fun cancelPendingStill() {
    pendingStill?.let(handler::removeCallbacks)
    pendingStill = null
  }

  override fun onSensorChanged(event: SensorEvent) {
    val activeSession = sessionId ?: return
    if (event.sensor.type != Sensor.TYPE_STEP_COUNTER || event.values.isEmpty()) return

    val rawSteps = event.values[0].toLong()
    val previousRawSteps = lastRawSteps
    lastRawSteps = rawSteps
    if (previousRawSteps == null) {
      savePreferences()
      return
    }
    if (rawSteps < previousRawSteps) {
      savePreferences()
      return
    }

    val delta = rawSteps - previousRawSteps
    if (delta <= 0) return
    steps += delta
    walkingState = "walking"
    cancelPendingStill()
    scheduleStill()
    savePreferences()
    emitUpdate()
    updateNotification()
    holdAwake()
    applyWalkingStateToAudio()
    Log.d("StoryWalkWalking", "Step counter +$delta (session total $steps) for $activeSession.")
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

  private fun startAsForeground(): Boolean {
    return try {
      createNotificationChannel()
      val notification = buildNotification()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH,
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      isForeground = true
      true
    } catch (error: Exception) {
      Log.e("StoryWalkWalking", "Could not start the walking foreground service.", error)
      false
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "StoryWalk stappenteller", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Toont de loopstatus en het aantal stappen van de actieve StoryWalk-sessie."
        setShowBadge(false)
        enableVibration(false)
        enableLights(false)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      },
    )
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        this,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }
    val statusText = when (walkingState) {
      "walking" -> "Loopt · $steps stappen"
      "still" -> "Staat stil · $steps stappen"
      else -> "Wacht op beweging · $steps stappen"
    }
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle("StoryWalk telt stappen")
      .setContentText(statusText)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setOngoing(true)
      .setSilent(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(contentIntent)
      .build()
  }

  private fun updateNotification() {
    if (!isForeground) return
    getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
  }

  private fun emitUpdate() {
    val activeSession = sessionId ?: return
    sendBroadcast(
      Intent(ACTION_WALKING_UPDATE)
        .setPackage(packageName)
        .putExtra(EXTRA_SESSION_ID, activeSession)
        .putExtra(EXTRA_STATE, walkingState)
        .putExtra(EXTRA_STEPS, steps)
        .putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis())
        .putExtra(EXTRA_MANUAL_PAUSED, manualPaused),
    )
    updateNotification()
  }

  private fun emitError(activeSession: String, message: String) {
    sendBroadcast(
      Intent(ACTION_WALKING_UPDATE)
        .setPackage(packageName)
        .putExtra(EXTRA_SESSION_ID, activeSession)
        .putExtra(EXTRA_STATE, walkingState)
        .putExtra(EXTRA_STEPS, steps)
        .putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis())
        .putExtra(EXTRA_MANUAL_PAUSED, manualPaused)
        .putExtra(EXTRA_ERROR, message),
    )
  }

  private fun connectAudioController(attempt: Int = 0) {
    if (!audioControlsActive || sessionId == null || audioController != null || audioControllerFuture != null) return
    val token = SessionToken(
      this,
      ComponentName(packageName, AUDIO_CONTROLS_SERVICE),
    )
    val future = MediaController.Builder(this, token).buildAsync()
    audioControllerFuture = future
    future.addListener({
      try {
        val controller = future.get()
        if (!audioControlsActive || sessionId == null) {
          MediaController.releaseFuture(future)
          audioControllerFuture = null
          return@addListener
        }
        audioController = controller
        observedPlaying = controller.isPlaying
        controller.addListener(audioListener)
        applyWalkingStateToAudio()
      } catch (error: Exception) {
        audioControllerFuture = null
        if (attempt < 10 && audioControlsActive && sessionId != null) {
          val retry = Runnable { connectAudioController(attempt + 1) }
          audioControllerRetry = retry
          handler.postDelayed(retry, 500L)
        } else {
          Log.w("StoryWalkWalking", "Could not connect walking detection to the audiobook media session.", error)
        }
      }
    }, ContextCompat.getMainExecutor(this))
  }

  private fun applyWalkingStateToAudio() {
    if (!audioControlsActive || manualPaused) return
    when (walkingState) {
      "walking" -> commandPlayback(true)
      "still" -> commandPlayback(false)
    }
  }

  private fun commandPlayback(shouldPlay: Boolean) {
    val controller = audioController ?: return
    if (controller.isPlaying == shouldPlay) return
    expectedPlaying = shouldPlay
    if (shouldPlay) controller.play() else controller.pause()
    handler.postDelayed({
      if (expectedPlaying == shouldPlay) expectedPlaying = null
    }, 2_000L)
  }

  private fun releaseAudioController() {
    audioControllerRetry?.let(handler::removeCallbacks)
    audioControllerRetry = null
    audioController?.removeListener(audioListener)
    audioController = null
    audioControllerFuture?.let { MediaController.releaseFuture(it) }
    audioControllerFuture = null
    observedPlaying = null
    expectedPlaying = null
  }

  private fun savePreferences() {
    preferences().edit()
      .putString(PREF_SESSION_ID, sessionId)
      .putString(PREF_STATE, walkingState)
      .putLong(PREF_STEPS, steps)
      .putBoolean(PREF_MANUAL_PAUSED, manualPaused)
      .putBoolean(PREF_AUDIO_CONTROLS_ACTIVE, audioControlsActive)
      .apply {
        if (lastRawSteps == null) remove(PREF_LAST_RAW_STEPS) else putLong(PREF_LAST_RAW_STEPS, lastRawSteps!!)
      }
      .apply()
  }

  private fun preferences() = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun holdAwake() {
    val lock = wakeLock
      ?: (getSystemService(Context.POWER_SERVICE) as? PowerManager)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "StoryWalk:walking")
        ?.apply { setReferenceCounted(false) }
        ?.also { wakeLock = it }
      ?: return
    lock.acquire(WAKE_AFTER_EVENT_MS)
  }

  private fun releaseWakeLock() {
    wakeLock?.let { if (it.isHeld) it.release() }
  }

  private fun unregisterSensor() {
    if (sensorRegistered) sensorManager?.unregisterListener(this)
    sensorRegistered = false
  }

  private fun stopTracking(startId: Int) {
    unregisterSensor()
    removeActivityTransitions()
    cancelPendingStill()
    releaseAudioController()
    releaseWakeLock()
    isForeground = false
    stopForeground(STOP_FOREGROUND_REMOVE)
    sessionId = null
    walkingState = "unknown"
    steps = 0L
    lastRawSteps = null
    manualPaused = false
    audioControlsActive = false
    savePreferences()
    if (startId >= 0) stopSelfResult(startId) else stopSelf()
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    sessionId?.let { stopTracking(startId = -1) } ?: stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    unregisterSensor()
    removeActivityTransitions()
    cancelPendingStill()
    releaseAudioController()
    releaseWakeLock()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_START = "nl.storywalk.app.START_WALKING_DETECTION"
    const val ACTION_STOP = "nl.storywalk.app.STOP_WALKING_DETECTION"
  }
}

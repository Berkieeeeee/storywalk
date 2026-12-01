package expo.modules.storywalkstepcounter

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val EVENT_NAME = "onStepEvent"
private const val ACTION_STEP_EVENT = "nl.storywalk.app.STEP_EVENT"
private const val EXTRA_SESSION_ID = "sessionId"
private const val EXTRA_SEQUENCE = "sequence"
private const val EXTRA_DELTA = "delta"
private const val EXTRA_ERROR = "error"

class StepCounterModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var receiverContext: Context? = null

  override fun definition() = ModuleDefinition {
    Name("StoryWalkStepCounter")
    Events(EVENT_NAME)

    OnStartObserving {
      val context = appContext.reactContext ?: return@OnStartObserving
      if (receiver != null) return@OnStartObserving

      receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
          val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: return
          val payload = mutableMapOf<String, Any?>("sessionId" to sessionId)
          intent.getStringExtra(EXTRA_ERROR)?.let { payload["error"] = it }
          if (intent.hasExtra(EXTRA_SEQUENCE)) {
            payload["sequence"] = intent.getIntExtra(EXTRA_SEQUENCE, 0)
            payload["delta"] = intent.getLongExtra(EXTRA_DELTA, 0).toDouble()
          }
          sendEvent(EVENT_NAME, payload)
        }
      }

      val filter = IntentFilter(ACTION_STEP_EVENT)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        @Suppress("DEPRECATION")
        context.registerReceiver(receiver, filter)
      }
      receiverContext = context
    }

    OnStopObserving {
      unregisterReceiver()
    }

    AsyncFunction("isBackgroundAvailableAsync") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? android.hardware.SensorManager
        ?: return@AsyncFunction false
      sensorManager.getDefaultSensor(android.hardware.Sensor.TYPE_STEP_COUNTER, true)
        ?: sensorManager.getDefaultSensor(android.hardware.Sensor.TYPE_STEP_COUNTER)
        ?: return@AsyncFunction false
      true
    }

    AsyncFunction("startTracking") { sessionId: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("StoryWalk is not ready.")
      val intent = Intent(context, StepTrackingService::class.java).apply {
        action = StepTrackingService.ACTION_START
        putExtra(EXTRA_SESSION_ID, sessionId)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(intent)
      } else {
        context.startService(intent)
      }
      Unit
    }

    AsyncFunction("stopTracking") { sessionId: String ->
      val context = appContext.reactContext ?: return@AsyncFunction
      val intent = Intent(context, StepTrackingService::class.java).apply {
        action = StepTrackingService.ACTION_STOP
        putExtra(EXTRA_SESSION_ID, sessionId)
      }
      context.startService(intent)
      Unit
    }

    OnDestroy {
      unregisterReceiver()
    }
  }

  private fun unregisterReceiver() {
    val currentReceiver = receiver ?: return
    val context = receiverContext
    if (context != null) {
      try {
        context.unregisterReceiver(currentReceiver)
      } catch (error: IllegalArgumentException) {
        appContext.jsLogger?.warn("StoryWalk step event receiver was already removed: ${error.message}")
      }
    }
    receiver = null
    receiverContext = null
  }
}

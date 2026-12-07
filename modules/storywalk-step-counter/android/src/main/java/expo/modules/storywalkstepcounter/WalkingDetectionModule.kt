package expo.modules.storywalkstepcounter

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

internal const val EVENT_WALKING_UPDATE = "onWalkingUpdate"
internal const val ACTION_WALKING_UPDATE = "nl.storywalk.app.WALKING_UPDATE"
internal const val ACTION_ACTIVITY_TRANSITION = "nl.storywalk.app.ACTIVITY_TRANSITION"
internal const val ACTION_MANUAL_PAUSE = "nl.storywalk.app.MANUAL_PAUSE"
internal const val ACTION_AUDIO_CONTROLS = "nl.storywalk.app.AUDIO_CONTROLS"
internal const val EXTRA_SESSION_ID = "sessionId"
internal const val EXTRA_STATE = "state"
internal const val EXTRA_STEPS = "steps"
internal const val EXTRA_TIMESTAMP = "timestamp"
internal const val EXTRA_ERROR = "error"
internal const val EXTRA_ACTIVITY_TYPE = "activityType"
internal const val EXTRA_TRANSITION_TYPE = "transitionType"
internal const val EXTRA_MANUAL_PAUSED = "manualPaused"
internal const val EXTRA_AUDIO_CONTROLS_ACTIVE = "audioControlsActive"

internal const val PREFS_NAME = "storywalk-walking-detection"
internal const val PREF_SESSION_ID = "sessionId"
internal const val PREF_STATE = "state"
internal const val PREF_STEPS = "steps"
internal const val PREF_LAST_RAW_STEPS = "lastRawSteps"
internal const val PREF_MANUAL_PAUSED = "manualPaused"
internal const val PREF_AUDIO_CONTROLS_ACTIVE = "audioControlsActive"

class WalkingDetectionModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var receiverContext: Context? = null

  override fun definition() = ModuleDefinition {
    Name("StoryWalkWalkingDetection")
    Events(EVENT_WALKING_UPDATE)

    OnStartObserving {
      val context = appContext.reactContext ?: return@OnStartObserving
      if (receiver != null) return@OnStartObserving

      receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
          val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: return
          val payload = mutableMapOf<String, Any?>(
            EXTRA_SESSION_ID to sessionId,
            EXTRA_STATE to (intent.getStringExtra(EXTRA_STATE) ?: "unknown"),
            EXTRA_STEPS to intent.getLongExtra(EXTRA_STEPS, 0),
            EXTRA_TIMESTAMP to intent.getLongExtra(EXTRA_TIMESTAMP, System.currentTimeMillis()),
            EXTRA_MANUAL_PAUSED to intent.getBooleanExtra(EXTRA_MANUAL_PAUSED, false),
          )
          intent.getStringExtra(EXTRA_ERROR)?.let { payload[EXTRA_ERROR] = it }
          sendEvent(EVENT_WALKING_UPDATE, payload)
        }
      }

      val filter = IntentFilter(ACTION_WALKING_UPDATE)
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

    AsyncFunction("isAvailableAsync") {
      val context = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Boolean>()
      val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      val stepCounterAvailable =
        sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER, true) != null ||
          sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
      val activityRecognitionAvailable =
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
      mapOf(
        "stepCounter" to stepCounterAvailable,
        "activityRecognition" to activityRecognitionAvailable,
      )
    }

    AsyncFunction("startTracking") { sessionId: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("StoryWalk is not ready.")
      if (
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED
      ) {
        throw SecurityException("Allow physical activity access to detect walking.")
      }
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
      context.startService(
        Intent(context, StepTrackingService::class.java).apply {
          action = StepTrackingService.ACTION_STOP
          putExtra(EXTRA_SESSION_ID, sessionId)
        },
      )
      Unit
    }

    AsyncFunction("getCurrentState") {
      val context = appContext.reactContext ?: return@AsyncFunction "unknown"
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(PREF_STATE, "unknown") ?: "unknown"
    }

    AsyncFunction("getCurrentSteps") {
      val context = appContext.reactContext ?: return@AsyncFunction 0L
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getLong(PREF_STEPS, 0L)
    }

    AsyncFunction("refreshAsync") {
      val context = appContext.reactContext ?: return@AsyncFunction mapOf(
        "state" to "unknown",
        "steps" to 0L,
        "timestamp" to System.currentTimeMillis(),
      )
      val preferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      mapOf(
        "state" to (preferences.getString(PREF_STATE, "unknown") ?: "unknown"),
        "steps" to preferences.getLong(PREF_STEPS, 0L),
        "timestamp" to System.currentTimeMillis(),
        "manualPaused" to preferences.getBoolean(PREF_MANUAL_PAUSED, false),
      )
    }

    AsyncFunction("setManualPaused") { paused: Boolean ->
      sendServiceCommand(ACTION_MANUAL_PAUSE, EXTRA_MANUAL_PAUSED, paused)
    }

    AsyncFunction("setAudioControlsActive") { active: Boolean ->
      val context = appContext.reactContext ?: return@AsyncFunction
      val preferences = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      if (preferences.getBoolean(PREF_AUDIO_CONTROLS_ACTIVE, false) == active) return@AsyncFunction
      preferences.edit().putBoolean(PREF_AUDIO_CONTROLS_ACTIVE, active).apply()
      context.startService(
        Intent(context, StepTrackingService::class.java).apply {
          action = ACTION_AUDIO_CONTROLS
          putExtra(EXTRA_AUDIO_CONTROLS_ACTIVE, active)
        },
      )
      Unit
    }

    OnDestroy {
      unregisterReceiver()
    }
  }

  private fun sendServiceCommand(action: String, extra: String, value: Boolean) {
    val context = appContext.reactContext ?: return
    context.startService(
      Intent(context, StepTrackingService::class.java).apply {
        this.action = action
        putExtra(extra, value)
      },
    )
  }

  private fun unregisterReceiver() {
    val currentReceiver = receiver ?: return
    val context = receiverContext
    if (context != null) {
      try {
        context.unregisterReceiver(currentReceiver)
      } catch (error: IllegalArgumentException) {
        appContext.jsLogger?.warn("Walking update receiver was already removed: ${error.message}")
      }
    }
    receiver = null
    receiverContext = null
  }
}

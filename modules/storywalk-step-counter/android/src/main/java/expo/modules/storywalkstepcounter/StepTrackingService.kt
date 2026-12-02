package expo.modules.storywalkstepcounter

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat

private const val CHANNEL_ID = "storywalk-step-tracking"
private const val NOTIFICATION_ID = 8702
private const val ACTION_STEP_EVENT = "nl.storywalk.app.STEP_EVENT"
private const val EXTRA_SESSION_ID = "sessionId"
private const val EXTRA_SEQUENCE = "sequence"
private const val EXTRA_DELTA = "delta"
private const val EXTRA_ERROR = "error"

/** Na elke stap blijft de processor zo lang wakker, zodat de app het luisterboek ook met het scherm uit kan hervatten. */
private const val WAKKER_NA_STAP_MS = 60_000L

/** Een sensor die de telefoon niet zelf wekt, meldt alleen stappen als de processor al wakker is. */
private const val WAKKER_ZONDER_WAKEUP_MS = 10 * 60_000L

class StepTrackingService : Service(), SensorEventListener {
  private var sensorManager: SensorManager? = null
  private var stepSensor: Sensor? = null
  private var sessionId: String? = null
  private var lastRawCount: Long? = null
  private var sequence = 0
  private var isRegistered = false
  private var isForeground = false
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onCreate() {
    super.onCreate()
    sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    stepSensor = sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER, true)
      ?: sensorManager?.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val requestedSession = intent?.getStringExtra(EXTRA_SESSION_ID)
    when (intent?.action) {
      ACTION_STOP -> {
        if (requestedSession != null && requestedSession == sessionId) {
          stopTracking(startId)
        } else if (sessionId == null) {
          stopSelfResult(startId)
        }
        return START_NOT_STICKY
      }
      ACTION_START -> {
        if (requestedSession.isNullOrBlank()) {
          emitError(requestedSession.orEmpty(), "De loopsessie heeft geen geldig id.")
          stopSelf(startId)
          return START_NOT_STICKY
        }
        if (stepSensor == null) {
          emitError(requestedSession, "Er is geen stappensensor beschikbaar.")
          stopSelf(startId)
          return START_NOT_STICKY
        }
        if (sessionId != requestedSession) {
          unregisterSensor()
          sessionId = requestedSession
          lastRawCount = null
          sequence = 0
        }
        if (!promoteToForeground()) {
          emitError(requestedSession, "Android kon de stappenteller-melding niet starten.")
          stopSelf(startId)
          return START_NOT_STICKY
        }
        if (!isRegistered) {
          isRegistered = sensorManager?.registerListener(
            this,
            stepSensor,
            SensorManager.SENSOR_DELAY_NORMAL
          ) == true
          if (!isRegistered) {
            emitError(requestedSession, "De Android-stappensensor kon niet worden gestart.")
            stopTracking(startId)
            return START_NOT_STICKY
          }
        }
        houdWakker()
      }
      else -> {
        stopSelf(startId)
      }
    }
    return START_NOT_STICKY
  }

  private fun promoteToForeground(): Boolean {
    return try {
      createNotificationChannel()
      val notification = buildNotification()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      isForeground = true
      true
    } catch (error: Exception) {
      android.util.Log.e("StoryWalkStepCounter", "Could not start the step tracking foreground service.", error)
      false
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "StoryWalk stappenteller", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Toont wanneer StoryWalk stappen op de achtergrond bijhoudt."
        setShowBadge(false)
        enableVibration(false)
        enableLights(false)
      }
    )
  }

  private fun buildNotification(): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        this,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle("StoryWalk telt stappen")
      .setContentText("De luisterloopsessie blijft actief.")
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setOngoing(true)
      .setSilent(true)
      .setContentIntent(contentIntent)
      .build()
  }

  override fun onSensorChanged(event: SensorEvent) {
    val activeSession = sessionId ?: return
    if (event.sensor.type != Sensor.TYPE_STEP_COUNTER || event.values.isEmpty()) return

    val rawCount = event.values[0].toLong()
    val previousCount = lastRawCount
    lastRawCount = rawCount
    if (previousCount == null || rawCount <= previousCount) return

    val delta = rawCount - previousCount
    if (delta <= 0) return
    houdWakker()
    sequence += 1
    sendStepEvent(activeSession, sequence, delta)
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

  private fun sendStepEvent(activeSession: String, eventSequence: Int, delta: Long) {
    sendBroadcast(
      Intent(ACTION_STEP_EVENT)
        .setPackage(packageName)
        .putExtra(EXTRA_SESSION_ID, activeSession)
        .putExtra(EXTRA_SEQUENCE, eventSequence)
        .putExtra(EXTRA_DELTA, delta)
    )
  }

  private fun emitError(activeSession: String, message: String) {
    sendBroadcast(
      Intent(ACTION_STEP_EVENT)
        .setPackage(packageName)
        .putExtra(EXTRA_SESSION_ID, activeSession)
        .putExtra(EXTRA_ERROR, message)
    )
  }

  private fun houdWakker() {
    val lock = wakeLock
      ?: (getSystemService(Context.POWER_SERVICE) as? PowerManager)
        ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "StoryWalk:stappen")
        ?.apply { setReferenceCounted(false) }
        ?.also { wakeLock = it }
      ?: return
    lock.acquire(if (stepSensor?.isWakeUpSensor == true) WAKKER_NA_STAP_MS else WAKKER_ZONDER_WAKEUP_MS)
  }

  private fun laatSlapen() {
    wakeLock?.let { if (it.isHeld) it.release() }
  }

  private fun unregisterSensor() {
    if (isRegistered) sensorManager?.unregisterListener(this)
    isRegistered = false
  }

  private fun stopTracking(startId: Int) {
    unregisterSensor()
    laatSlapen()
    sessionId = null
    lastRawCount = null
    if (isForeground) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      isForeground = false
    }
    stopSelfResult(startId)
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    unregisterSensor()
    laatSlapen()
    if (isForeground) stopForeground(STOP_FOREGROUND_REMOVE)
    isForeground = false
    sessionId = null
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    unregisterSensor()
    laatSlapen()
    if (isForeground) stopForeground(STOP_FOREGROUND_REMOVE)
    isForeground = false
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    const val ACTION_START = "nl.storywalk.app.START_STEP_TRACKING"
    const val ACTION_STOP = "nl.storywalk.app.STOP_STEP_TRACKING"
  }
}

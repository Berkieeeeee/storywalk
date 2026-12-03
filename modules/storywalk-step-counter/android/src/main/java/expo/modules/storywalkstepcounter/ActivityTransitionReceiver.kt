package expo.modules.storywalkstepcounter

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import com.google.android.gms.location.ActivityTransitionResult

class ActivityTransitionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val result = ActivityTransitionResult.extractResult(intent) ?: return
    val sessionId = intent.getStringExtra(EXTRA_SESSION_ID) ?: return
    result.transitionEvents.forEach { event ->
      val serviceIntent = Intent(context, StepTrackingService::class.java).apply {
        action = ACTION_ACTIVITY_TRANSITION
        putExtra(EXTRA_SESSION_ID, sessionId)
        putExtra(EXTRA_ACTIVITY_TYPE, event.activityType)
        putExtra(EXTRA_TRANSITION_TYPE, event.transitionType)
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(serviceIntent)
        } else {
          context.startService(serviceIntent)
        }
      } catch (error: Exception) {
        Log.e("StoryWalkWalking", "Could not deliver a walking transition to the active service.", error)
      }
    }
  }
}

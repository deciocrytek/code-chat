package expo.modules.t3agentnotifications

import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

class AgentBackgroundStopReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    AgentNotifications.pauseBackgroundKeepAlive(context)
  }
}

/**
 * Keeps the app process and its live WebSocket connections active while backgrounded so
 * on-device Android notifications can fire for finished turns, approvals, and errors.
 */
class AgentBackgroundService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      running = false
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }

    val scheme = intent?.getStringExtra(EXTRA_SCHEME) ?: "t3code"
    val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "Code Chat"
    val body = intent?.getStringExtra(EXTRA_BODY)?.takeIf { it.isNotBlank() }
      ?: "Listening for agent updates"

    val stopIntent = PendingIntent.getBroadcast(
      this,
      NOTIFICATION_ID,
      Intent(this, AgentBackgroundStopReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = AgentNotifications.buildBackgroundNotification(
      context = this,
      scheme = scheme,
      title = title,
      body = body,
      stopIntent = stopIntent,
    )

    return try {
      val serviceType = if (Build.VERSION.SDK_INT >= 34) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
      } else {
        0
      }
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, serviceType)
      running = true
      START_NOT_STICKY
    } catch (_: RuntimeException) {
      running = false
      stopSelf()
      START_NOT_STICKY
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    running = false
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  companion object {
    const val NOTIFICATION_ID = 73002
    const val ACTION_STOP = "expo.modules.t3agentnotifications.action.STOP_BACKGROUND"
    const val EXTRA_SCHEME = "scheme"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"

    @Volatile
    var running: Boolean = false
      private set
  }
}

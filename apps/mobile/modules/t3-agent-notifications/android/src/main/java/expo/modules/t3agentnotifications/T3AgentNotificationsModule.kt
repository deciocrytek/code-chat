package expo.modules.t3agentnotifications

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class T3AgentNotificationsModule : Module() {
  private var openingLink = false

  override fun definition() = ModuleDefinition {
    Name("T3AgentNotifications")

    Function("configure") {
        deviceId: String,
        userId: String,
        scheme: String,
        ongoingEnabled: Boolean
      ->
      appContext.reactContext?.let {
        AgentNotifications.configure(it, deviceId, userId, scheme, ongoingEnabled)
      }
    }

    Function("clear") {
      appContext.reactContext?.let { AgentNotifications.clear(it) }
    }

    Function("showShowcaseActivity") { scheme: String, data: Map<String, String> ->
      appContext.reactContext?.let { AgentNotifications.showcase(it, scheme, data) }
    }

    Function("setThreadOnScreen") { path: String? ->
      appContext.reactContext?.let { AgentNotifications.setThreadOnScreen(it, path) }
    }

    OnNewIntent { intent ->
      openingLink = intent.action == Intent.ACTION_VIEW
    }

    OnActivityEntersForeground {
      // A notification tap may resume the previous chat before navigation handles the link.
      if (!openingLink) {
        appContext.reactContext?.let { AgentNotifications.dismissVisibleThreadAlert(it) }
      }
      openingLink = false
    }

    Function("postLocalAlert") {
        scheme: String,
        alertId: String,
        title: String,
        body: String,
        threadPath: String?,
        threadGroup: String?,
        allowWhenOnScreen: Boolean
      ->
      appContext.reactContext?.let {
        AgentNotifications.postLocalAlert(
          it,
          scheme,
          alertId,
          title,
          body,
          threadPath,
          threadGroup,
          allowWhenOnScreen,
        )
      } ?: false
    }

    Function("setBackgroundKeepAlive") {
        enabled: Boolean,
        scheme: String,
        title: String,
        body: String,
        forceResume: Boolean
      ->
      appContext.reactContext?.let {
        AgentNotifications.setBackgroundKeepAlive(it, enabled, scheme, title, body, forceResume)
      } ?: false
    }

    Function("isBackgroundKeepAliveRunning") {
      AgentNotifications.isBackgroundKeepAliveRunning()
    }

    Function("openLiveUpdateSettings") {
      val context = appContext.reactContext
      if (context == null || Build.VERSION.SDK_INT < 36) {
        false
      } else {
        try {
          context.startActivity(
            Intent(Settings.ACTION_APP_NOTIFICATION_PROMOTION_SETTINGS)
              .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
          true
        } catch (_: ActivityNotFoundException) {
          false
        }
      }
    }
  }
}

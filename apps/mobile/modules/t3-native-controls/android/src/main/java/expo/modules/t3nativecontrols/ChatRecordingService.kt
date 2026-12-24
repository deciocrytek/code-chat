package expo.modules.t3nativecontrols

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.File

// A started service owns the microphone independently of the activity and React runtime.
class ChatRecordingService : Service() {
  companion object {
    private const val CHANNEL = "chat-recordings"
    private const val NOTIFICATION = 7412
    private const val STOP = "stop"
    private var active: ChatRecordingService? = null
    var onChange: (() -> Unit)? = null

    private fun pending(context: Context) =
      context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE)

    fun state(context: Context): Map<String, Any>? {
      active?.let { return mapOf("draftKey" to it.draftKey, "startedAt" to it.startedAt) }
      val saved = pending(context)
      val name = saved.getString("name", null) ?: return null
      val file = File(context.filesDir, name)
      return mapOf(
        "draftKey" to checkNotNull(saved.getString("draftKey", null)),
        "uri" to Uri.fromFile(file).toString(),
        "name" to name,
        "sizeBytes" to file.length(),
      )
    }

    fun consume(context: Context, name: String) {
      val saved = pending(context)
      if (saved.getString("name", null) != name) return
      saved.edit().clear().apply()
      File(context.filesDir, name).delete()
      onChange?.invoke()
    }

    fun start(context: Context, draftKey: String, title: String, stop: String) {
      check(state(context) == null)
      ContextCompat.startForegroundService(
        context,
        Intent(context, ChatRecordingService::class.java)
          .putExtra("draftKey", draftKey).putExtra("title", title).putExtra("stop", stop),
      )
    }

    fun stop() {
      active?.finish()
    }
  }

  private lateinit var draftKey: String
  private var startedAt = 0L
  private var startElapsed = 0L
  private var recorder: MediaRecorder? = null
  private val output by lazy { File(filesDir, "chat-recording.m4a") }

  override fun onBind(intent: Intent?) = null

  @Suppress("DEPRECATION", "TooGenericExceptionCaught")
  override fun onStartCommand(intent: Intent, flags: Int, startId: Int): Int {
    if (intent.action == STOP) {
      if (active === this && intent.getLongExtra("startedAt", 0) == startedAt) finish()
      if (active == null) stopSelf()
      return START_NOT_STICKY
    }
    if (state(this) != null) return START_NOT_STICKY
    draftKey = checkNotNull(intent.getStringExtra("draftKey"))
    startedAt = System.currentTimeMillis()
    try {
      showNotification(checkNotNull(intent.getStringExtra("title")), checkNotNull(intent.getStringExtra("stop")))
      val audio = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else MediaRecorder()
      recorder = audio
      audio.setAudioSource(MediaRecorder.AudioSource.MIC)
      audio.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      audio.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      audio.setAudioChannels(1)
      audio.setAudioSamplingRate(44100)
      audio.setAudioEncodingBitRate(64000)
      audio.setOutputFile(output.absolutePath)
      audio.setOnErrorListener { _, _, _ -> if (active === this) finish() }
      audio.prepare()
      audio.start()
      startElapsed = SystemClock.elapsedRealtime()
      active = this
    } catch (_: Exception) {
      releaseRecorder()
    }
    onChange?.invoke()
    return START_NOT_STICKY
  }

  private fun showNotification(title: String, stop: String) {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, title, NotificationManager.IMPORTANCE_LOW))
    }
    val stopIntent = PendingIntent.getService(
      this, NOTIFICATION,
      Intent(this, ChatRecordingService::class.java).setAction(STOP).putExtra("startedAt", startedAt),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(title)
      .setOngoing(true)
      .setUsesChronometer(true)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .addAction(0, stop, stopIntent)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      notification.setContentIntent(PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE))
    }
    startForeground(NOTIFICATION, notification.build())
  }

  private fun finish() {
    val duration = (SystemClock.elapsedRealtime() - startElapsed).coerceAtLeast(1)
    try {
      recorder?.stop()
      val name = "recording-$startedAt-$duration.m4a"
      if (output.length() > 0 && output.renameTo(File(filesDir, name))) {
        // Keep the original until the draft, including its own copy, is safely on disk.
        pending(this).edit().putString("draftKey", draftKey).putString("name", name).apply()
      }
    } catch (_: RuntimeException) {
      // MediaRecorder rejects a stop before the first encoded frame.
    } finally {
      releaseRecorder()
      onChange?.invoke()
    }
  }

  private fun releaseRecorder() {
    active = null
    recorder?.release()
    recorder = null
    output.delete()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    if (active === this) finish()
    super.onDestroy()
  }
}

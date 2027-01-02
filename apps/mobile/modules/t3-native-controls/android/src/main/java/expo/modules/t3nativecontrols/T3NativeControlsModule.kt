package expo.modules.t3nativecontrols

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.text.format.DateFormat
import android.view.HapticFeedbackConstants
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URI
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class T3NativeControlsModule : Module() {
  private val recordingChanged: () -> Unit = { sendEvent("onChatRecordingChanged", emptyMap<String, Any>()) }
  private var filePreviewPromise: Promise? = null
  private val speechLock = Any()
  private var speechEngine: AndroidSpeechEngine? = null
  private val audioFocusLock = Any()
  private var transientFocusHeld = false
  private var transientFocusRequest: AudioFocusRequest? = null
  private val transientFocusListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    when (focusChange) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
        synchronized(audioFocusLock) {
          transientFocusHeld = false
        }
        sendEvent("onTransientAudioFocusLoss", mapOf("focusChange" to focusChange))
      }
    }
  }

  @Suppress("TooGenericExceptionCaught") // Clear the pending promise before rethrowing.
  override fun definition() = ModuleDefinition {
    Name("T3NativeControls")

    Events(
      "onTransientAudioFocusLoss",
      "onSendGhostFinished",
      "onChatRecordingChanged",
      "onSpeechStarted",
      "onSpeechBoundary",
      "onSpeechDone",
      "onSpeechStopped",
      "onSpeechError",
    )

    OnCreate { ChatRecordingService.onChange = recordingChanged }

    AsyncFunction("chatRecordingState") {
      ChatRecordingService.state(checkNotNull(appContext.reactContext))
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startChatRecording") { key: String, title: String, stop: String ->
      ChatRecordingService.start(checkNotNull(appContext.currentActivity), key, title, stop)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopChatRecording") { ChatRecordingService.stop() }.runOnQueue(Queues.MAIN)

    AsyncFunction("consumeChatRecording") { name: String ->
      ChatRecordingService.consume(checkNotNull(appContext.reactContext), name)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("launchSendGhost") { spec: SendGhostSpec ->
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      T3SendGhost.launch(activity, spec) { id -> sendEvent("onSendGhostFinished", mapOf("id" to id)) }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("cancelSendGhost") { id: Int -> T3SendGhost.cancel(id) }.runOnQueue(Queues.MAIN)

    // React Native sets this once, at launch, from the system theme rather than the app's.
    AsyncFunction("setNavigationBarStyle") { light: Boolean ->
      // Below Android 10, React Native paints the navigation bar color itself.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@AsyncFunction
      val window = appContext.currentActivity?.window ?: return@AsyncFunction
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      controller.isAppearanceLightNavigationBars = light
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setJsHandlesBack") { handles: Boolean -> T3BackGate.set(handles) }
      .runOnQueue(Queues.MAIN)

    // The system's own ticks, which follow the phone's touch feedback setting.
    AsyncFunction("performTouchFeedback") { kind: String ->
      val view = appContext.currentActivity?.window?.decorView ?: return@AsyncFunction
      val constant = when {
        kind == "longPress" -> HapticFeedbackConstants.LONG_PRESS
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ->
          HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
        else -> HapticFeedbackConstants.CLOCK_TICK
      }
      view.performHapticFeedback(constant)
    }.runOnQueue(Queues.MAIN)

    Function("is24HourFormat") {
      val context = appContext.reactContext ?: error("The app is not active.")
      DateFormat.is24HourFormat(context)
    }

    AsyncFunction("consumeLaunchIntent", ::consumeLaunchIntent).runOnQueue(Queues.MAIN)

    AsyncFunction("generateDpopKey") { T3DpopKeys.generate() }

    AsyncFunction("dpopKeyMatches") { privateKey: ByteArray, publicKey: ByteArray ->
      T3DpopKeys.matches(privateKey, publicKey)
    }

    AsyncFunction("signDpop") { key: ByteArray, input: ByteArray -> T3DpopKeys.sign(key, input) }

    AsyncFunction("openFile") { uri: String, mimeType: String, promise: Promise ->
      check(filePreviewPromise == null) { "A document viewer is already open." }
      val activity = appContext.currentActivity ?: error("The app is not active.")
      val file = File(URI(uri)).canonicalFile
      require(file.isFile) { "The file is no longer available." }
      val contentUri = FileProvider.getUriForFile(
        activity,
        "${activity.packageName}.FileSystemFileProvider",
        file
      )
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, mimeType)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      filePreviewPromise = promise
      try {
        activity.startActivityForResult(intent, 7343)
      } catch (error: Exception) {
        filePreviewPromise = null
        throw error
      }
    }

    // Off the shared module queue: copying a long video must not hold up other native calls.
    AsyncFunction("saveToMediaLibrary").Coroutine { uri: String, mimeType: String, name: String ->
      val context = appContext.reactContext ?: error("The app is not active.")
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        withContext(Dispatchers.IO) { saveToMediaLibrary(context, Uri.parse(uri), mimeType, name) }
      } else {
        error("Saving to the gallery needs Android 10 or later.")
      }
    }

    OnActivityResult { _, (requestCode) ->
      if (requestCode == 7343) {
        filePreviewPromise?.resolve(null)
        filePreviewPromise = null
      }
    }

    Function("getShowcasePairingUrl") {
      appContext.currentActivity?.intent?.getStringExtra("showcasePairingUrl")
    }

    Function("getShowcaseScene") {
      val storedScene = appContext.reactContext
        ?.filesDir
        ?.resolve("t3-showcase-scene")
        ?.takeIf { it.isFile }
        ?.readText()
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
      storedScene ?: appContext.currentActivity?.intent?.getStringExtra("showcaseScene")
    }

    // The palette is fixed for the whole capture, so it only ever arrives as a
    // launch extra — unlike the scene, which the runner rewrites in place.
    Function("getShowcaseTheme") {
      appContext.currentActivity?.intent?.getStringExtra("showcaseTheme")
    }

    Function("prepareShowcaseCapture") {
      // Android app data is cleared by the host runner before launch.
    }

    Function("markShowcaseReady") { scene: String ->
      appContext.reactContext
        ?.filesDir
        ?.resolve("t3-showcase-ready")
        ?.writeText(scene)
    }

    Function("requestTransientAudioFocus") {
      requestTransientAudioFocus()
    }

    Function("abandonTransientAudioFocus") {
      abandonTransientAudioFocus()
    }

    AsyncFunction("getSpeechVoices") { promise: Promise ->
      val engine = getOrCreateSpeechEngine()
      if (engine == null) {
        promise.resolve(emptyList<Map<String, Any>>())
        return@AsyncFunction
      }
      engine.getVoices { voices ->
        promise.resolve(voices.map { it.toMap() })
      }
    }

    AsyncFunction("speakText") { id: String, text: String, voice: String?, language: String?, rate: Double? ->
      val engine = getOrCreateSpeechEngine()
      if (engine == null) {
        sendEvent(
          "onSpeechError",
          mapOf("id" to id, "message" to "Android text-to-speech is unavailable right now."),
        )
        return@AsyncFunction
      }
      engine.speak(id, text, voice, language, rate?.toFloat())
    }

    AsyncFunction("stopSpeech") {
      synchronized(speechLock) { speechEngine }?.stop()
    }

    OnDestroy {
      if (ChatRecordingService.onChange === recordingChanged) ChatRecordingService.onChange = null
      abandonTransientAudioFocus()
      val engine = synchronized(speechLock) {
        val current = speechEngine
        speechEngine = null
        current
      }
      engine?.shutdown()
    }
  }

  private fun getOrCreateSpeechEngine(): AndroidSpeechEngine? {
    val context = appContext.reactContext ?: return null
    synchronized(speechLock) {
      speechEngine?.let { return it }
      val created = AndroidSpeechEngine(
        context,
        object : AndroidSpeechListener {
          override fun onStarted(id: String) {
            sendEvent("onSpeechStarted", mapOf("id" to id))
          }

          override fun onBoundary(id: String, charIndex: Int, charLength: Int) {
            sendEvent(
              "onSpeechBoundary",
              mapOf("id" to id, "charIndex" to charIndex, "charLength" to charLength),
            )
          }

          override fun onDone(id: String) {
            sendEvent("onSpeechDone", mapOf("id" to id))
          }

          override fun onStopped(id: String, interrupted: Boolean) {
            sendEvent("onSpeechStopped", mapOf("id" to id, "interrupted" to interrupted))
          }

          override fun onError(id: String, message: String) {
            sendEvent("onSpeechError", mapOf("id" to id, "message" to message))
          }
        },
      )
      speechEngine = created
      return created
    }
  }

  private fun requestTransientAudioFocus(): Boolean {
    val context = appContext.reactContext ?: return false
    val audioManager = context.getSystemService(AudioManager::class.java) ?: return false
    synchronized(audioFocusLock) {
      if (transientFocusHeld) return true
      val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val attributes = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
          .setAudioAttributes(attributes)
          .setWillPauseWhenDucked(true)
          .setOnAudioFocusChangeListener(transientFocusListener)
          .build()
        transientFocusRequest = request
        audioManager.requestAudioFocus(request)
      } else {
        @Suppress("DEPRECATION")
        audioManager.requestAudioFocus(
          transientFocusListener,
          AudioManager.STREAM_MUSIC,
          AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        )
      }
      val granted = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
      transientFocusHeld = granted
      if (!granted) {
        transientFocusRequest = null
      }
      return granted
    }
  }

  private fun abandonTransientAudioFocus() {
    val context = appContext.reactContext
    val audioManager = context?.getSystemService(AudioManager::class.java)
    synchronized(audioFocusLock) {
      if (audioManager != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          transientFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        } else if (transientFocusHeld) {
          @Suppress("DEPRECATION")
          audioManager.abandonAudioFocus(transientFocusListener)
        }
      }
      transientFocusRequest = null
      transientFocusHeld = false
    }
  }

  // Clears a consumed cold-start navigation intent so an in-process JS reload
  // (such as an expo-updates background restart) or activity recreation cannot reopen the same thread.
  private fun consumeLaunchIntent(kind: String): Boolean {
    val activity = appContext.currentActivity
    val currentIntent = activity?.intent ?: return false
    val consumable = isConsumableLaunchIntent(
      currentIntent.action,
      currentIntent.dataString,
      kind,
      currentIntent.extras?.containsKey("google.message_id") == true
    )
    if (consumable) {
      activity.intent = Intent(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_LAUNCHER)
        .putExtra(EXTRA_LAUNCH_INTENT_CONSUMED, true)
    }
    return consumable
  }
}

private const val EXTRA_LAUNCH_INTENT_CONSUMED = "com.t3tools.t3code.LAUNCH_INTENT_CONSUMED"

internal fun isConsumableLaunchIntent(
  action: String?,
  dataString: String?,
  kind: String,
  hasNotification: Boolean
): Boolean = when (kind) {
  "url" -> {
    val host = dataString?.let { Uri.parse(it).host }
    dataString != null &&
      host != "expo-development-client" &&
      host != "expo-sharing" &&
      (action == Intent.ACTION_VIEW || action == "android.nfc.action.NDEF_DISCOVERED")
  }
  "shortcut" -> action == "expo.modules.quickactions.SHORTCUT"
  "notification" -> {
    val host = dataString?.let { Uri.parse(it).host }
    hasNotification &&
      host !in setOf("expo-development-client", "expo-sharing") &&
      action !in setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)
  }
  else -> false
}

// Android 10+ lets apps add their own media without a storage permission.
@RequiresApi(Build.VERSION_CODES.Q)
private fun saveToMediaLibrary(context: Context, source: Uri, mimeType: String, name: String) {
  val video = mimeType.startsWith("video/")
  val kind = if (video) "video" else "image"
  val resolver = context.contentResolver
  val values = ContentValues().apply {
    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
    put(
      MediaStore.MediaColumns.RELATIVE_PATH,
      "${if (video) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES}/T3 Code"
    )
    put(MediaStore.MediaColumns.IS_PENDING, 1)
  }
  val collection = if (video) {
    MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
  } else {
    MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
  }
  val target =
    resolver.insert(collection, values)
      ?: error("Could not create the $kind in the gallery.")
  runCatching {
    val input = resolver.openInputStream(source) ?: error("The $kind is no longer available.")
    input.use { from ->
      val output = resolver.openOutputStream(target) ?: error("Could not write the $kind.")
      output.use { from.copyTo(it) }
    }
    resolver.update(
      target,
      ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) },
      null,
      null
    )
  }.onFailure { resolver.delete(target, null, null) }.getOrThrow()
}

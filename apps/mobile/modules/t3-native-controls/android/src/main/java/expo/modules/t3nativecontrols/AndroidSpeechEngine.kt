package expo.modules.t3nativecontrols

import android.content.Context
import android.media.AudioAttributes
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale

internal data class AndroidSpeechVoice(
  val identifier: String,
  val name: String,
  val language: String,
  val quality: String,
) {
  fun toMap(): Map<String, Any> = mapOf(
    "identifier" to identifier,
    "name" to name,
    "language" to language,
    "quality" to quality,
  )
}

internal data class AndroidSpeechRequest(
  val id: String,
  val text: String,
  val voice: String?,
  val language: String?,
  val rate: Float?,
  val retried: Boolean = false,
)

internal interface AndroidSpeechListener {
  fun onStarted(id: String)
  fun onBoundary(id: String, charIndex: Int, charLength: Int)
  fun onDone(id: String)
  fun onStopped(id: String, interrupted: Boolean)
  fun onError(id: String, message: String)
}

/**
 * Application-scoped Android TextToSpeech wrapper.
 *
 * Unlike expo-speech (which shuts down TextToSpeech in OnActivityDestroys while keeping a stale
 * lazy instance), this engine stays alive across Activity recreation and automatically rebinds if
 * Android unbinds or restarts the underlying TTS service.
 */
internal class AndroidSpeechEngine(
  context: Context,
  private val listener: AndroidSpeechListener,
) {
  private enum class State {
    IDLE,
    INITIALIZING,
    READY,
  }

  private val appContext = context.applicationContext
  private val lock = Any()
  private var state = State.IDLE
  private var epoch = 0
  private var engine: TextToSpeech? = null
  private var pendingUtterance: AndroidSpeechRequest? = null
  private val pendingVoiceCallbacks = mutableListOf<(List<AndroidSpeechVoice>) -> Unit>()

  fun getVoices(callback: (List<AndroidSpeechVoice>) -> Unit) {
    val currentEngine: TextToSpeech?
    synchronized(lock) {
      if (state == State.READY && engine != null) {
        currentEngine = engine
      } else {
        pendingVoiceCallbacks.add(callback)
        if (state == State.IDLE) {
          startInitializingLocked()
        }
        return
      }
    }

    val voices = readVoicesSafely(currentEngine)
    if (voices != null) {
      callback(voices)
      return
    }

    // Engine returned null/threw (often because Android unbound the TTS service); rebind once.
    synchronized(lock) {
      if (engine === currentEngine) {
        resetEngineLocked()
      }
      pendingVoiceCallbacks.add(callback)
      if (state == State.IDLE) {
        startInitializingLocked()
      }
    }
  }

  fun speak(id: String, text: String, voice: String?, language: String?, rate: Float?) {
    if (text.length > TextToSpeech.getMaxSpeechInputLength()) {
      listener.onError(id, "This text is too long for Android text-to-speech.")
      return
    }
    val request = AndroidSpeechRequest(
      id = id,
      text = text,
      voice = voice?.takeIf { it.isNotBlank() },
      language = language?.takeIf { it.isNotBlank() },
      rate = rate,
    )
    speakInternal(request)
  }

  fun stop() {
    val currentEngine: TextToSpeech?
    synchronized(lock) {
      pendingUtterance = null
      currentEngine = engine
    }
    runCatching { currentEngine?.stop() }
  }

  fun shutdown() {
    val oldEngine: TextToSpeech?
    val callbacks: List<(List<AndroidSpeechVoice>) -> Unit>
    synchronized(lock) {
      epoch++
      state = State.IDLE
      oldEngine = engine
      engine = null
      pendingUtterance = null
      callbacks = pendingVoiceCallbacks.toList()
      pendingVoiceCallbacks.clear()
    }
    runCatching {
      oldEngine?.stop()
      oldEngine?.shutdown()
    }
    callbacks.forEach { it(emptyList()) }
  }

  private fun speakInternal(request: AndroidSpeechRequest) {
    val currentEngine: TextToSpeech?
    synchronized(lock) {
      if (state == State.READY && engine != null) {
        currentEngine = engine
      } else {
        pendingUtterance = request
        if (state == State.IDLE) {
          startInitializingLocked()
        }
        return
      }
    }

    val spoken = speakOnEngine(currentEngine!!, request)
    if (spoken) return

    if (!request.retried) {
      synchronized(lock) {
        if (engine === currentEngine) {
          resetEngineLocked()
        }
        pendingUtterance = request.copy(retried = true)
        if (state == State.IDLE) {
          startInitializingLocked()
        }
      }
      return
    }

    listener.onError(
      request.id,
      "Android text-to-speech could not start. Check your phone’s text-to-speech settings.",
    )
  }

  private fun startInitializingLocked() {
    val initEpoch = ++epoch
    state = State.INITIALIZING
    var created: TextToSpeech? = null
    try {
      created = TextToSpeech(appContext) { status ->
        onEngineInitialized(initEpoch, status)
      }
      engine = created
    } catch (_: Throwable) {
      state = State.IDLE
      engine = null
      val failedUtterance = pendingUtterance
      pendingUtterance = null
      val callbacks = pendingVoiceCallbacks.toList()
      pendingVoiceCallbacks.clear()
      callbacks.forEach { it(emptyList()) }
      if (failedUtterance != null) {
        listener.onError(
          failedUtterance.id,
          "Android text-to-speech is unavailable on this device.",
        )
      }
    }
  }

  private fun onEngineInitialized(initEpoch: Int, status: Int) {
    val activeEngine: TextToSpeech?
    val utteranceToSpeak: AndroidSpeechRequest?
    val voiceCallbacks: List<(List<AndroidSpeechVoice>) -> Unit>

    synchronized(lock) {
      if (initEpoch != epoch) return
      activeEngine = engine
      if (status != TextToSpeech.SUCCESS || activeEngine == null) {
        resetEngineLocked()
        utteranceToSpeak = pendingUtterance
        pendingUtterance = null
        voiceCallbacks = pendingVoiceCallbacks.toList()
        pendingVoiceCallbacks.clear()
        // Release lock before invoking callbacks below.
        if (utteranceToSpeak == null && voiceCallbacks.isEmpty()) return
      } else {
        state = State.READY
        configureEngine(activeEngine, initEpoch)
        utteranceToSpeak = pendingUtterance
        pendingUtterance = null
        voiceCallbacks = pendingVoiceCallbacks.toList()
        pendingVoiceCallbacks.clear()
      }
    }

    if (status != TextToSpeech.SUCCESS || activeEngine == null) {
      voiceCallbacks.forEach { it(emptyList()) }
      if (utteranceToSpeak != null) {
        listener.onError(
          utteranceToSpeak.id,
          "Android text-to-speech could not initialize. Check your phone’s text-to-speech engine.",
        )
      }
      return
    }

    if (voiceCallbacks.isNotEmpty()) {
      val voices = readVoicesSafely(activeEngine).orEmpty()
      voiceCallbacks.forEach { it(voices) }
    }

    if (utteranceToSpeak != null) {
      val spoken = speakOnEngine(activeEngine, utteranceToSpeak)
      if (!spoken) {
        listener.onError(
          utteranceToSpeak.id,
          "Android text-to-speech could not speak this response.",
        )
      }
    }
  }

  private fun configureEngine(tts: TextToSpeech, engineEpoch: Int) {
    runCatching {
      tts.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build(),
      )
    }
    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      private fun isCurrent(): Boolean = synchronized(lock) { engineEpoch == epoch }

      override fun onStart(utteranceId: String) {
        if (isCurrent()) listener.onStarted(utteranceId)
      }

      override fun onRangeStart(utteranceId: String, start: Int, end: Int, frame: Int) {
        if (isCurrent()) listener.onBoundary(utteranceId, start, (end - start).coerceAtLeast(0))
      }

      override fun onDone(utteranceId: String) {
        if (isCurrent()) listener.onDone(utteranceId)
      }

      override fun onStop(utteranceId: String, interrupted: Boolean) {
        if (isCurrent()) listener.onStopped(utteranceId, interrupted)
      }

      @Deprecated("Deprecated in Java")
      override fun onError(utteranceId: String) {
        if (isCurrent()) {
          listener.onError(utteranceId, "Android text-to-speech could not read this response.")
        }
      }

      override fun onError(utteranceId: String, errorCode: Int) {
        if (isCurrent()) {
          listener.onError(utteranceId, speechErrorMessage(errorCode))
        }
      }
    })
  }

  private fun speakOnEngine(tts: TextToSpeech, request: AndroidSpeechRequest): Boolean {
    return try {
      request.rate?.let { tts.setSpeechRate(it.coerceIn(0.25f, 4.0f)) }

      val requestedLocale = resolveSpeechLocale(request.language)
      val availability = tts.isLanguageAvailable(requestedLocale)
      val locale = if (
        availability != TextToSpeech.LANG_MISSING_DATA &&
        availability != TextToSpeech.LANG_NOT_SUPPORTED
      ) {
        requestedLocale
      } else {
        Locale.getDefault()
      }
      tts.setLanguage(locale)

      request.voice?.let { voiceName ->
        runCatching { tts.voices }
          .getOrNull()
          ?.firstOrNull { it.name == voiceName }
          ?.let { tts.voice = it }
      }

      val params = Bundle()
      tts.speak(request.text, TextToSpeech.QUEUE_FLUSH, params, request.id) == TextToSpeech.SUCCESS
    } catch (_: Throwable) {
      false
    }
  }

  private fun readVoicesSafely(tts: TextToSpeech?): List<AndroidSpeechVoice>? {
    if (tts == null) return null
    val nativeVoices = runCatching { tts.voices }.getOrNull() ?: return null
    return nativeVoices.map { voice ->
      AndroidSpeechVoice(
        identifier = voice.name,
        name = voice.name,
        language = voice.locale.toLanguageTag(),
        quality = if (voice.quality > Voice.QUALITY_NORMAL) "Enhanced" else "Default",
      )
    }
  }

  private fun resetEngineLocked() {
    val stale = engine
    epoch++
    engine = null
    state = State.IDLE
    runCatching {
      stale?.stop()
      stale?.shutdown()
    }
  }
}

internal fun resolveSpeechLocale(language: String?): Locale {
  if (language.isNullOrBlank() || language.equals("auto", ignoreCase = true)) {
    return Locale.getDefault()
  }
  val parsed = Locale.forLanguageTag(language.trim().replace('_', '-'))
  return if (parsed.language.isNullOrBlank() || parsed.language == "und") {
    Locale.getDefault()
  } else {
    parsed
  }
}

internal fun speechErrorMessage(errorCode: Int): String = when (errorCode) {
  TextToSpeech.ERROR_NETWORK, TextToSpeech.ERROR_NETWORK_TIMEOUT ->
    "Selected voice needs a network connection. Try a local or default voice in Settings → Voice."
  TextToSpeech.ERROR_NOT_INSTALLED_YET ->
    "Voice data is still downloading on this device. Try again in a moment or choose Default."
  TextToSpeech.ERROR_SERVICE ->
    "Android text-to-speech service failed. Check your phone’s text-to-speech settings."
  else ->
    "Android text-to-speech could not read this response."
}

package expo.modules.t3nativecontrols

import android.speech.tts.TextToSpeech
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidSpeechEngineTest {
  @Test
  fun resolvesBcp47LanguageTagsAndFallsBackForAutoOrInvalidValues() {
    val fallback = Locale.getDefault()
    assertEquals(fallback, resolveSpeechLocale(null))
    assertEquals(fallback, resolveSpeechLocale(""))
    assertEquals(fallback, resolveSpeechLocale("auto"))
    assertEquals("en", resolveSpeechLocale("en-US").language)
    assertEquals("US", resolveSpeechLocale("en-US").country)
    assertEquals("pt", resolveSpeechLocale("pt_BR").language)
    assertEquals("BR", resolveSpeechLocale("pt_BR").country)
  }

  @Test
  fun mapsAndroidTtsErrorCodesToActionableMessages() {
    assertTrue(speechErrorMessage(TextToSpeech.ERROR_NETWORK).contains("network"))
    assertTrue(speechErrorMessage(TextToSpeech.ERROR_NOT_INSTALLED_YET).contains("downloading"))
    assertTrue(speechErrorMessage(TextToSpeech.ERROR_SERVICE).contains("settings"))
    assertTrue(speechErrorMessage(TextToSpeech.ERROR).isNotBlank())
  }
}

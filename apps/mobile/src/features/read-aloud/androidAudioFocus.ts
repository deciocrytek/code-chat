import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

interface AndroidTransientAudioFocusNative {
  requestTransientAudioFocus?(): boolean;
  abandonTransientAudioFocus?(): void;
  addListener?(
    eventName: "onTransientAudioFocusLoss",
    listener: (event: { readonly focusChange?: number }) => void,
  ): { remove(): void };
}

function getNative(): AndroidTransientAudioFocusNative | null {
  if (Platform.OS !== "android") return null;
  try {
    return (
      requireOptionalNativeModule<AndroidTransientAudioFocusNative>("T3NativeControls") ?? null
    );
  } catch {
    return null;
  }
}

/**
 * Requests Android AUDIOFOCUS_GAIN_TRANSIENT before system TextToSpeech speaks so
 * background video and music players pause cleanly instead of playing underneath.
 */
export function requestAndroidTransientAudioFocus(): boolean {
  return getNative()?.requestTransientAudioFocus?.() === true;
}

/**
 * Abandons Android transient audio focus once speech pauses, stops, or finishes so
 * background video and music players automatically resume.
 */
export function abandonAndroidTransientAudioFocus(): void {
  getNative()?.abandonTransientAudioFocus?.();
}

export function subscribeAndroidTransientAudioFocusLoss(listener: () => void): () => void {
  const native = getNative();
  if (typeof native?.addListener !== "function") {
    return () => {};
  }
  const subscription = native.addListener("onTransientAudioFocusLoss", () => {
    listener();
  });
  return () => {
    subscription.remove();
  };
}

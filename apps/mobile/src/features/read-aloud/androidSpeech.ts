import { requireOptionalNativeModule } from "expo";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

interface AndroidSpeechNative {
  getSpeechVoices?(): Promise<Speech.Voice[]>;
  speakText?(
    id: string,
    text: string,
    voice: string | null,
    language: string | null,
    rate: number | null,
  ): Promise<void>;
  stopSpeech?(): Promise<void>;
  addListener?(
    eventName:
      | "onSpeechStarted"
      | "onSpeechBoundary"
      | "onSpeechDone"
      | "onSpeechStopped"
      | "onSpeechError",
    listener: (event: Record<string, unknown>) => void,
  ): { remove(): void };
}

interface AndroidSpeechCallbacks {
  readonly onBoundary?: (event: { charIndex: number; charLength?: number }) => void;
  readonly onDone?: () => void;
  readonly onStopped?: () => void;
  readonly onError?: (error: Error) => void;
}

const callbacks = new Map<string, AndroidSpeechCallbacks>();
let nextUtteranceId = 1;
let subscriptions: Array<{ remove(): void }> = [];
let subscribedNative: AndroidSpeechNative | null = null;

function getNative(): AndroidSpeechNative | null {
  if (Platform.OS !== "android") return null;
  try {
    const native = requireOptionalNativeModule<AndroidSpeechNative>("T3NativeControls") ?? null;
    if (
      native &&
      typeof native.getSpeechVoices === "function" &&
      typeof native.speakText === "function" &&
      typeof native.stopSpeech === "function" &&
      typeof native.addListener === "function"
    ) {
      return native;
    }
    return null;
  } catch {
    return null;
  }
}

function clearSubscriptionsIfIdle() {
  if (callbacks.size > 0) return;
  for (const subscription of subscriptions) subscription.remove();
  subscriptions = [];
  subscribedNative = null;
}

function ensureSubscriptions(native: AndroidSpeechNative) {
  if (subscribedNative === native && subscriptions.length > 0) return;
  for (const subscription of subscriptions) subscription.remove();
  subscriptions = [];
  subscribedNative = native;

  const take = (id: unknown) => {
    if (typeof id !== "string") return undefined;
    const entry = callbacks.get(id);
    callbacks.delete(id);
    clearSubscriptionsIfIdle();
    return entry;
  };

  subscriptions = [
    native.addListener!("onSpeechBoundary", (event) => {
      if (typeof event.id !== "string" || typeof event.charIndex !== "number") return;
      callbacks.get(event.id)?.onBoundary?.({
        charIndex: event.charIndex,
        ...(typeof event.charLength === "number" ? { charLength: event.charLength } : {}),
      });
    }),
    native.addListener!("onSpeechDone", (event) => {
      take(event.id)?.onDone?.();
    }),
    native.addListener!("onSpeechStopped", (event) => {
      take(event.id)?.onStopped?.();
    }),
    native.addListener!("onSpeechError", (event) => {
      const message =
        typeof event.message === "string" && event.message.trim()
          ? event.message.trim()
          : "Could not read this response.";
      take(event.id)?.onError?.(new Error(message));
    }),
  ];
}

export function hasAndroidSpeechEngine(): boolean {
  return getNative() !== null;
}

export function getSystemVoices(): Promise<Speech.Voice[]> {
  const native = getNative();
  if (native) return native.getSpeechVoices!();
  return Speech.getAvailableVoicesAsync();
}

export function speakSystemText(
  text: string,
  options: {
    readonly voice?: string;
    readonly language?: string;
    readonly rate?: number;
    readonly useApplicationAudioSession?: boolean;
    readonly onBoundary?: (event: { charIndex: number }) => void;
    readonly onDone?: () => void;
    readonly onStopped?: () => void;
    readonly onError?: (error: Error) => void;
  },
): void {
  const native = getNative();
  if (!native) {
    Speech.speak(text, options);
    return;
  }

  const id = `android-tts-${nextUtteranceId++}`;
  callbacks.set(id, {
    ...(options.onBoundary ? { onBoundary: options.onBoundary } : {}),
    ...(options.onDone ? { onDone: options.onDone } : {}),
    ...(options.onStopped ? { onStopped: options.onStopped } : {}),
    ...(options.onError ? { onError: options.onError } : {}),
  });
  ensureSubscriptions(native);

  void native.speakText!(
    id,
    text,
    options.voice ?? null,
    options.language ?? null,
    options.rate ?? null,
  ).catch((error: unknown) => {
    const entry = callbacks.get(id);
    callbacks.delete(id);
    clearSubscriptionsIfIdle();
    const message =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : "Could not read this response.";
    entry?.onError?.(new Error(message));
  });
}

export function stopSystemSpeech(): Promise<void> {
  const native = getNative();
  if (!native) return Speech.stop();
  callbacks.clear();
  clearSubscriptionsIfIdle();
  return native.stopSpeech!();
}

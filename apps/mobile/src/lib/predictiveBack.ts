import { useEffect, useSyncExternalStore } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Android previews a back swipe only when it already knows JavaScript won't handle it. Whatever
 * takes Back for itself (an open search, a selection) is counted here while it is active.
 */
let interceptors = 0;
let keyboardShown = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function holdBackForJs(): () => void {
  interceptors += 1;
  notify();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    interceptors -= 1;
    notify();
  };
}

/** Sends Back to JavaScript while `active`; pair it with a `hardwareBackPress` listener. */
export function useHoldBackForJs(active: boolean) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers with the native back dispatcher while active
  useEffect(() => (active ? holdBackForJs() : undefined), [active]);
}

if (Platform.OS === "android") {
  const setKeyboardShown = (shown: boolean) => {
    if (keyboardShown === shown) return;
    keyboardShown = shown;
    notify();
  };
  // Back closes the keyboard before it leaves the screen.
  Keyboard.addListener("keyboardDidShow", () => setKeyboardShown(true));
  Keyboard.addListener("keyboardDidHide", () => setKeyboardShown(false));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useBackHeldForJs(): boolean {
  return useSyncExternalStore(subscribe, () => interceptors > 0 || keyboardShown);
}

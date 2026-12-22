import { requireNativeModule } from "expo";

const native = requireNativeModule<{ performTouchFeedback(kind: string): Promise<void> }>(
  "T3NativeControls",
);

/**
 * The phone's own light tick for a gesture that just took hold. Everything else stays silent:
 * expo-haptics is replaced on Android because its motor patterns feel mushy.
 */
export function touchFeedback(kind: "longPress" | "threshold"): void {
  void native.performTouchFeedback(kind);
}

import { Platform } from "react-native";
import {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

export const ANDROID_PRESS_SPRING = {
  damping: 18,
  stiffness: 520,
  mass: 0.65,
  reduceMotion: ReduceMotion.System,
} as const;

export const ANDROID_PULSE_SPRING = {
  damping: 14,
  stiffness: 580,
  mass: 0.6,
  reduceMotion: ReduceMotion.System,
} as const;

export function useAndroidPressMotion(scaleTo = 0.93) {
  const android = Platform.OS === "android";
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const onPressIn = () => {
    if (!android) return;
    scale.set(withSpring(scaleTo, ANDROID_PRESS_SPRING));
  };

  const onPressOut = () => {
    if (!android) return;
    scale.set(withSpring(1, ANDROID_PRESS_SPRING));
  };

  const pulse = () => {
    if (!android) return;
    scale.set(
      withSequence(
        ReduceMotion.System,
        withTiming(scaleTo, { duration: 55, reduceMotion: ReduceMotion.System }),
        withSpring(1.02, ANDROID_PULSE_SPRING),
        withSpring(1, ANDROID_PRESS_SPRING),
      ),
    );
  };

  return {
    android,
    onPressIn,
    onPressOut,
    pulse,
    animatedStyle: android ? animatedStyle : undefined,
  };
}

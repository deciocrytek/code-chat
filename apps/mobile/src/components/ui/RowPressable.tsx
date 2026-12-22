import type { ComponentProps, ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";

import { cn } from "../../lib/cn";
import { useHoverGesture } from "../../lib/useHoverGesture";
import { useAndroidPressMotion } from "./androidPressMotion";

export function RowPressable({
  children,
  className,
  interactionClassName = "bg-row-hover",
  interactionOpacity = 1,
  onPressIn,
  onPressOut,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, "children"> & {
  readonly children: ReactNode;
  readonly interactionClassName?: string;
  readonly interactionOpacity?: number;
}) {
  const { hovered, hoverGesture } = useHoverGesture(props.disabled ?? false);
  const pressMotion = useAndroidPressMotion(0.98);
  return (
    <GestureDetector gesture={hoverGesture}>
      <Pressable
        unstable_pressDelay={Platform.OS === "android" ? 220 : undefined}
        {...props}
        onPressIn={(event) => {
          pressMotion.onPressIn();
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          pressMotion.onPressOut();
          onPressOut?.(event);
        }}
        onPress={
          onPress
            ? (event) => {
                pressMotion.pulse();
                onPress(event);
              }
            : undefined
        }
        className={cn("relative overflow-hidden", className)}
      >
        {() => (
          <>
            <View
              pointerEvents="none"
              className={cn("absolute inset-0", interactionClassName)}
              style={{ opacity: props.disabled || !hovered ? 0 : interactionOpacity }}
            />
            <Animated.View style={pressMotion.animatedStyle}>{children}</Animated.View>
          </>
        )}
      </Pressable>
    </GestureDetector>
  );
}

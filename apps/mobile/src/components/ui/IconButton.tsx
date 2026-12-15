import type { IconButtonProps } from "./IconButton.types";
import { cn } from "../../lib/cn";
import { Platform, Pressable } from "react-native";
import Animated from "react-native-reanimated";

import { useAndroidPressMotion } from "./androidPressMotion";
import { SymbolView } from "./AppSymbol";

const VARIANT_CLASS_NAMES = {
  standard: ["", "accent-foreground"],
  primary: ["rounded-full bg-primary", "accent-primary-foreground"],
  danger: ["rounded-full bg-danger", "accent-danger-foreground"],
  tonal: ["rounded-full bg-secondary", "accent-secondary-foreground"],
} as const;

export function IconButton(props: IconButtonProps) {
  const variant = props.variant ?? "standard";
  const [containerClassName, iconTintClassName] = VARIANT_CLASS_NAMES[variant];
  const pressMotion = useAndroidPressMotion(0.84);
  return (
    <Pressable
      onPress={() => {
        pressMotion.pulse();
        props.onPress?.();
      }}
      onPressIn={pressMotion.onPressIn}
      onPressOut={pressMotion.onPressOut}
      disabled={props.disabled}
      android_ripple={
        Platform.OS === "android"
          ? { borderless: variant === "standard", foreground: variant !== "standard", radius: 22 }
          : undefined
      }
      accessibilityLabel={props.accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(props.disabled), selected: props.selected }}
      className={cn(
        "size-12 items-center justify-center overflow-hidden",
        props.disabled && variant !== "standard"
          ? "rounded-full bg-subtle-strong"
          : containerClassName,
      )}
    >
      <Animated.View style={pressMotion.animatedStyle}>
        <SymbolView
          name={props.icon}
          size={Math.round(24 * (props.iconScale ?? 1))}
          tintColorClassName={
            props.disabled
              ? "accent-icon-subtle"
              : variant === "standard"
                ? (props.tintColorClassName ?? iconTintClassName)
                : iconTintClassName
          }
        />
      </Animated.View>
    </Pressable>
  );
}

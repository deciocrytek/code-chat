import type { ComponentProps, ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";

import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";
import { cn } from "../../lib/cn";
import { useAndroidPressMotion } from "./androidPressMotion";
import { AppText } from "./AppText";
import { SymbolView } from "./AppSymbol";
import { useAndroidControlSizing } from "./useAndroidControlSizing";

export function NavigationRow({
  title,
  titleClassName,
  subtitle,
  subtitleNumberOfLines,
  subtitleEllipsizeMode,
  leading,
  trailing,
  className,
  ...props
}: Omit<ComponentProps<typeof Pressable>, "children"> & {
  readonly title: string;
  readonly titleClassName?: string;
  readonly subtitle?: string | null;
  readonly subtitleNumberOfLines?: ComponentProps<typeof AppText>["numberOfLines"];
  readonly subtitleEllipsizeMode?: ComponentProps<typeof AppText>["ellipsizeMode"];
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
}) {
  const { themeVariables } = useAppearancePreferences();
  const { smallIconSize } = useAndroidControlSizing();
  const pressMotion = useAndroidPressMotion(0.98);
  const { onPressIn, onPressOut, onPress, ...restProps } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle].filter(Boolean).join(", ")}
      android_ripple={{ color: themeVariables["--color-subtle-strong"] }}
      {...restProps}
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
      className={cn("overflow-hidden bg-card", props.disabled && "opacity-45", className)}
    >
      <Animated.View
        className={cn("flex-row items-center gap-4 px-4 py-3", subtitle ? "min-h-18" : "min-h-14")}
        style={pressMotion.animatedStyle}
      >
        {leading ? <View className="size-6 items-center justify-center">{leading}</View> : null}
        <View className="min-w-0 flex-1 gap-1">
          <AppText className={cn("text-base text-foreground", titleClassName)} numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              className="text-sm text-foreground-muted"
              ellipsizeMode={subtitleEllipsizeMode}
              numberOfLines={subtitleNumberOfLines ?? 2}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {trailing !== undefined ? (
          trailing
        ) : !props.disabled ? (
          <SymbolView
            name="chevron.right"
            size={smallIconSize}
            tintColorClassName="accent-chevron"
          />
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Keyboard, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FormSheet } from "react-native-screens";
import { useResolveClassNames } from "uniwind";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";

const TALL_DETENT = 0.86;

/**
 * A native sheet for the composer's pickers. `onClose` asks it to slide away; `onClosed` runs once
 * it has, also after a drag or Back, and is when the owner may unmount it.
 */
export function ComposerSheet(props: {
  readonly isOpen: boolean;
  readonly title: string;
  readonly intro?: string | undefined;
  /** A fixed tall sheet, so a list that filters as you type doesn't resize it. */
  readonly tall?: boolean | undefined;
  readonly onClose: () => void;
  readonly onClosed: () => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const containerStyle = useResolveClassNames("bg-card-alt");
  return (
    <FormSheet
      isOpen={props.isOpen}
      detents={props.tall ? [TALL_DETENT] : "fitToContents"}
      prefersGrabberVisible={false}
      preferredCornerRadius={26}
      nativeContainerStyle={containerStyle}
      onDismiss={props.onClosed}
      onNativeDismiss={props.onClosed}
    >
      <View
        collapsable={false}
        className={props.tall ? "absolute inset-0 bg-card-alt" : "bg-card-alt"}
        // A fitted sheet already ends above the navigation bar.
        style={props.tall ? { paddingBottom: insets.bottom } : { maxHeight: window.height * 0.8 }}
      >
        <View className="items-center pt-2.5 pb-1">
          <View className="h-1 w-9 rounded-full bg-border" />
        </View>
        <View className="flex-row items-center justify-between px-5 pt-1.5 pb-2">
          <Text className="flex-1 font-t3-semibold text-[19px] text-foreground">{props.title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Close`}
            onPress={() => {
              Keyboard.dismiss();
              props.onClose();
            }}
            className="size-9 items-center justify-center rounded-full bg-subtle active:opacity-70"
          >
            <SymbolView name="xmark" size={16} tintColorClassName="accent-icon-muted" />
          </Pressable>
        </View>
        {props.intro ? (
          <Text className="px-5 pb-2.5 text-[13px] leading-[18px] text-foreground-muted">
            {props.intro}
          </Text>
        ) : null}
        {props.children}
      </View>
    </FormSheet>
  );
}

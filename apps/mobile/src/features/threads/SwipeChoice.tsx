import * as Haptics from "expo-haptics";
import { useState } from "react";
import { View } from "react-native";
import {
  GestureDetector,
  useCompetingGestures,
  useLongPressGesture,
  usePanGesture,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, { FadeIn, runOnJS, useSharedValue } from "react-native-reanimated";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";

const SWIPE_THRESHOLD = 24;
const MAX_DOTS = 9;
const labelFade = FadeIn.withInitialValues({ opacity: 0.6 }).duration(120);

export function SwipeChoice(props: {
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly icon?: "folder" | "bubble.left";
  readonly count: number;
  readonly index: number;
  readonly disabled?: boolean;
  readonly labelAt: (index: number) => string;
  readonly onSelect: (index: number) => void;
  readonly onOpen: () => void;
}) {
  const { index, count, onSelect, onOpen } = props;
  const { themeAppearance, themeVariables: colors } = useAppearancePreferences();
  const dark = themeAppearance === "dark";
  const project = props.icon === "folder";
  const color = project
    ? colors["--color-thread-selected-foreground"]
    : dark
      ? "#d3d3d9"
      : "#52525b";
  const backgroundColor = project
    ? colors["--color-thread-selected"]
    : dark
      ? "#29292d"
      : "#f6f6f7";
  const canSwipe = !props.disabled && count > 0 && (count > 1 || index < 0);
  const previous = (Math.max(index, 0) + count - 1) % Math.max(1, count);
  const next = (index + 1) % Math.max(1, count);
  const startX = useSharedValue(0);
  const dragTarget = useSharedValue<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const displayedIndex = preview ?? index;
  const label = preview === null ? props.label : props.labelAt(preview);
  const targetAt = (absoluteX: number) => {
    "worklet";
    const distance = absoluteX - startX.value;
    return Math.abs(distance) < SWIPE_THRESHOLD ? null : distance < 0 ? next : previous;
  };
  const select = (target: number | null) => {
    setPreview(null);
    if (!canSwipe || target === null) return;
    void Haptics.selectionAsync();
    onSelect(target);
  };
  const swipe = usePanGesture({
    enabled: canSwipe,
    maxPointers: 1,
    activeOffsetX: [-10, 10],
    failOffsetY: [-12, 12],
    // Android resets translationX when the pan activates, after the initial drag.
    onBegin: ({ absoluteX }) => {
      startX.set(absoluteX);
    },
    onUpdate: ({ absoluteX }) => {
      const target = targetAt(absoluteX);
      if (target !== dragTarget.value) {
        dragTarget.set(target);
        runOnJS(setPreview)(target);
      }
    },
    onDeactivate: ({ absoluteX, canceled }) => {
      dragTarget.set(null);
      runOnJS(select)(canceled ? null : targetAt(absoluteX));
    },
  });
  const hold = useLongPressGesture({
    enabled: !props.disabled,
    onActivate: () => {
      runOnJS(onOpen)();
    },
  });
  const tap = useTapGesture({
    enabled: !props.disabled,
    maxDistance: 10,
    onActivate: () => {
      runOnJS(onOpen)();
    },
  });
  const gesture = useCompetingGestures(swipe, hold, tap);
  const dotCount = Math.min(count, MAX_DOTS);
  const firstDot = Math.max(
    0,
    Math.min(displayedIndex - Math.floor(dotCount / 2), count - dotCount),
  );
  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        accessible
        accessibilityRole={canSwipe ? "adjustable" : "button"}
        accessibilityLabel={props.accessibilityLabel}
        accessibilityValue={{ text: props.label }}
        accessibilityState={{ disabled: !!props.disabled }}
        accessibilityActions={
          canSwipe
            ? [{ name: "increment" }, { name: "decrement" }, { name: "activate" }]
            : [{ name: "activate" }]
        }
        onAccessibilityAction={({ nativeEvent }) => {
          if (props.disabled) return;
          if (nativeEvent.actionName === "activate") onOpen();
          if (nativeEvent.actionName === "increment") select(next);
          if (nativeEvent.actionName === "decrement") select(previous);
        }}
        className="h-[44px] min-w-0 shrink justify-center overflow-hidden rounded-[14px] px-[10px]"
        style={{ backgroundColor, width: props.icon ? 122 : 108 }}
      >
        <View className="flex-row items-center gap-[3px]">
          {props.icon ? (
            <SymbolView name={props.icon} size={15} tintColor={color} type="monochrome" />
          ) : null}
          <Animated.View key={label} entering={labelFade} className="min-w-0 flex-1">
            <Text
              className="text-center font-t3-medium text-[13px] leading-[18px]"
              style={{ color }}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Animated.View>
          <SymbolView name="chevron.down" size={13} tintColor={color} type="monochrome" />
        </View>
        {dotCount > 0 ? (
          <View className="mt-[5px] flex-row justify-center gap-[4px]">
            {Array.from({ length: dotCount }, (_, i) => (
              <View
                key={firstDot + i}
                className="size-[3px] rounded-full"
                style={{
                  backgroundColor: color,
                  opacity: firstDot + i === displayedIndex ? 0.68 : 0.18,
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

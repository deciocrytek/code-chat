import { use, useCallback, useRef, useState, type ComponentProps } from "react";
import {
  Pressable,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollComposeButton } from "../../components/ScrollComposeButton.android";
import { useAndroidPressMotion } from "../../components/ui/androidPressMotion";
import {
  androidHomeFabPosition,
  type AndroidHomeFabLayout as SharedAndroidHomeFabLayout,
} from "./AndroidHomeFab.shared";
import { useGT } from "gt-react-native";
import { SymbolView } from "../../components/ui/AppSymbol";
import { useWorkspaceConnectionState } from "../../state/workspace";
import { FabScrollContext, FabSuppressionContext, FabTopContext } from "./FabScrollContext";
import { updateFabScroll } from "./fab-scroll";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import {
  WorkspaceTabsContext,
  useWorkspaceTabControls,
} from "../layout/workspace/WorkspaceTabsContext";
import {
  FLOATING_TABS,
  floatingTabsBarWidth,
  floatingTabsComposePosition,
  floatingTabsMetrics,
} from "../layout/workspace/floating-workspace-tabs";
import { useEnabledNavigationTabs } from "../layout/workspace/navigation-tabs";
import { useSoftKeyboardShowing } from "../keyboard/useSoftKeyboardShowing";
import {
  useAppearancePreferences,
  useAndroidFloatingTabs,
} from "../settings/appearance/AppearancePreferencesProvider";

export function AndroidHomeFabLayout(props: ComponentProps<typeof SharedAndroidHomeFabLayout>) {
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const insets = useSafeAreaInsets();
  const { appearance } = useAppearancePreferences();
  const { fontScale } = useWindowDimensions();
  const [layoutWidth, setLayoutWidth] = useState<number | null>(null);
  const { hasConnections } = useWorkspaceConnectionState();
  const launcher = !floatingTabsEnabled;
  const [expanded, setExpanded] = useState(true);
  const { scale, fabSize } = useAndroidControlSizing();
  const enabledTabs = useEnabledNavigationTabs();
  const floatingWidth = props.paneWidth ?? layoutWidth;
  const barWidth =
    floatingWidth === null ? undefined : floatingTabsBarWidth(floatingWidth, insets.left);
  const size = floatingTabsEnabled
    ? floatingTabsMetrics(enabledTabs.length + 1, scale, fabSize, barWidth).height
    : fabSize;
  const workspace = useWorkspaceTabControls();
  const keyboardVisible = useSoftKeyboardShowing();
  const scrollState = useRef({ anchor: 0, expanded: true });
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (launcher || floatingTabsEnabled || props.disabled) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const next = updateFabScroll(
      scrollState.current,
      contentOffset.y,
      contentSize.height - layoutMeasurement.height,
    );
    if (next.expanded !== scrollState.current.expanded) setExpanded(next.expanded);
    scrollState.current = next;
  };

  const parentAcquireSuppression = use(FabSuppressionContext);
  const [suppressedCount, setSuppressedCount] = useState(0);
  const acquireSuppression = useCallback(() => {
    let released = false;
    setSuppressedCount((count) => count + 1);
    return () => {
      if (released) return;
      released = true;
      setSuppressedCount((count) => Math.max(0, count - 1));
    };
  }, []);
  const suppressionContext = props.disabled ? parentAcquireSuppression : acquireSuppression;

  const active = !props.disabled;
  const fabActive =
    active && suppressedCount === 0 && (!props.sidebar || floatingTabsEnabled) && hasConnections;
  const showFab = fabActive && !keyboardVisible && floatingWidth !== null;
  const fabPosition = androidHomeFabPosition(insets.bottom, props.sidebar);
  const bottomClearance = floatingTabsEnabled
    ? insets.bottom + FLOATING_TABS.bottom + FLOATING_TABS.edge + size
    : Math.max(workspace?.bottomClearance ?? 0, fabPosition.bottom + size + 16);
  const context =
    active && (floatingTabsEnabled || fabActive) && workspace
      ? { ...workspace, bottomClearance }
      : workspace;
  // Floating navigation already reports its row, FAB included, through bottomClearance.
  const fabTop = fabActive && !floatingTabsEnabled ? fabPosition.bottom + size : undefined;
  const contentInsets =
    active && props.reserveSafeAreaBottom
      ? floatingTabsEnabled
        ? { ...insets, bottom: bottomClearance }
        : fabActive
          ? { ...insets, bottom: Math.max(insets.bottom, fabPosition.bottom + size) }
          : insets
      : insets;

  // Remount only the FAB when its font or pane changes to clear the cached expanded width.
  // Floating navigation shares this row; Material split views put New thread in the rail.
  return (
    <View className="flex-1" onLayout={(event) => setLayoutWidth(event.nativeEvent.layout.width)}>
      <WorkspaceTabsContext value={context}>
        <FabScrollContext value={onScroll}>
          <FabTopContext value={fabTop}>
            <FabSuppressionContext value={suppressionContext}>
              <SafeAreaInsetsContext value={contentInsets}>{props.children}</SafeAreaInsetsContext>
            </FabSuppressionContext>
          </FabTopContext>
        </FabScrollContext>
      </WorkspaceTabsContext>
      {showFab && launcher ? (
        <CompactComposeButton bottom={fabPosition.bottom} onPress={props.onStartNewTask} />
      ) : showFab ? (
        <ScrollComposeButton
          key={`${appearance.baseFontSize}:${fontScale}:${floatingWidth}`}
          size={size}
          expanded={floatingTabsEnabled ? false : expanded}
          onPress={props.onStartNewTask}
          className="absolute"
          style={
            floatingTabsEnabled
              ? floatingTabsComposePosition(insets.bottom, size, props.paneWidth)
              : fabPosition
          }
        />
      ) : null}
    </View>
  );
}

function CompactComposeButton(props: { bottom: number; onPress: () => void }) {
  const gt = useGT();
  const { themeAppearance } = useAppearancePreferences();
  const pressMotion = useAndroidPressMotion(0.9);
  const dark = themeAppearance === "dark";
  return (
    <Animated.View
      className="absolute right-4 rounded-full"
      style={[
        {
          bottom: Math.max(12, props.bottom),
          backgroundColor: dark ? "#1c1c1e" : "#171717",
          borderColor: dark ? "rgba(255, 255, 255, 0.14)" : "transparent",
          borderWidth: dark ? 1 : 0,
          elevation: 6,
        },
        pressMotion.animatedStyle,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`New thread`}
        onPressIn={pressMotion.onPressIn}
        onPressOut={pressMotion.onPressOut}
        onPress={() => {
          pressMotion.pulse();
          props.onPress();
        }}
        android_ripple={{ foreground: true }}
        className="size-[54px] items-center justify-center overflow-hidden rounded-full"
      >
        <SymbolView name="square.and.pencil" size={22} tintColor="#ffffff" />
      </Pressable>
    </Animated.View>
  );
}

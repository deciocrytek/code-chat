import {
  NAVIGATION_TAB_LABELS,
  selectedNavigationTab,
  visibleNavigationTabs,
} from "./navigation-tab-order";
import { requireNativeView } from "expo";
import { msg, useGT, useMessages } from "gt-react-native";
import { CommonActions, useNavigation } from "@react-navigation/native";
import {
  Keyboard,
  processColor,
  useWindowDimensions,
  View,
  type NativeSyntheticEvent,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";
import { useToolbarLayout } from "../../../components/ui/useToolbarLayout";
import { rootNavigationRef } from "../../../lib/rootNavigation";
import { useWorkspaceConnectionState } from "../../../state/workspace";
import { androidWorkspaceNavigationColors } from "./android-workspace-navigation-colors";
import {
  androidWorkspaceTabNavigationState,
  type AndroidWorkspaceNavigationTab,
} from "./android-workspace-tabs";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { useSoftKeyboardShowing } from "../../keyboard/useSoftKeyboardShowing";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { useAndroidWorkspaceRoot } from "./AndroidWorkspaceTabsProvider";
import { useNavigationTabOrder, useHiddenNavigationTabs } from "./navigation-tabs";
import { useWorkspaceTabControls, useWorkspaceTabsSelector } from "./WorkspaceTabsContext";
import {
  capsuleTabBarHeight,
  FLOATING_TABS,
  floatingTabsBarWidth,
  floatingTabsMetrics,
} from "./floating-workspace-tabs";

// Matches RAIL_WIDTH in the native rail.
export const ANDROID_WORKSPACE_RAIL_WIDTH = 72;

interface NativeNavigationProps extends ViewProps {
  readonly rail: boolean;
  readonly floating: boolean;
  readonly switchesPanes: boolean;
  readonly tabs: readonly string[];
  readonly tabTitles: Readonly<Record<string, string>>;
  readonly expandedTabTitles: Readonly<Record<string, string>>;
  readonly newThreadTitle: string;
  readonly selectedTab: AndroidWorkspaceNavigationTab;
  readonly dark: boolean;
  readonly textScale: number;
  readonly newEnabled: boolean;
  readonly safeAreaTop: number;
  readonly safeAreaBottom: number;
  readonly headerHeight: number;
  readonly containerColor: number;
  readonly borderColor: number;
  readonly selectedColor: number;
  readonly indicatorColor: number;
  readonly unselectedColor: number;
  readonly actionColor: number;
  readonly actionContentColor: number;
  readonly onTabSelected: (
    event: NativeSyntheticEvent<{ readonly tab: AndroidWorkspaceNavigationTab }>,
  ) => void;
  readonly onNewThread: () => void;
  readonly onOverlayChange: (event: NativeSyntheticEvent<{ readonly overlay: boolean }>) => void;
}

const TAB_TITLES = {
  ...NAVIGATION_TAB_LABELS,
  threads: msg({ context: "navigation tab, list of chat threads" })`Chats`,
  settings: msg("Settings"),
};

const NativeNavigation = requireNativeView<NativeNavigationProps>("T3WorkspaceNavigation");

function nativeColor(value: string) {
  const color = processColor(value);
  return typeof color === "number" ? color : 0;
}

export function AndroidWorkspaceNavigation(props: {
  readonly onNewThread: () => void;
  readonly rail?: boolean;
  readonly floating?: boolean;
  readonly fillWidth?: boolean;
  readonly paneWidth?: number;
  readonly onSelect?: () => void;
  /** The rail needs the whole workspace while it widens over the list. */
  readonly onOverlayChange?: (overlay: boolean) => void;
  /** Stay mounted while the keyboard is up and let it cover the bar, so nothing reflows. */
  readonly underKeyboard?: boolean;
  /** The bar sits over the `WorkspaceTabPanes` it selects, so a tap can show a pane natively. */
  readonly switchesPanes?: boolean;
}) {
  const workspace = useWorkspaceTabControls()!;
  const selected = useWorkspaceTabsSelector((state) => state.selectedTab)!;
  const gt = useGT();
  const m = useMessages();
  const order = useNavigationTabOrder();
  const hidden = useHiddenNavigationTabs();
  const root = useAndroidWorkspaceRoot();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const toolbar = useToolbarLayout();
  const connectionState = useWorkspaceConnectionState();
  const keyboardVisible = useSoftKeyboardShowing();
  const { layout } = useAdaptiveWorkspaceLayout();
  const { themeAppearance, themeVariables: colors } = useAppearancePreferences();
  const { scale, fabSize } = useAndroidControlSizing();
  const window = useWindowDimensions();
  const rail = Boolean(props.rail);
  const floating = !rail && Boolean(props.floating);
  const tabs = [...visibleNavigationTabs(order, hidden, rail ? 5 : 4), "settings" as const];
  const navColors = androidWorkspaceNavigationColors(colors, rail, floating);
  const selectedTab = selectedNavigationTab(
    order,
    selected,
    root?.settingsOpen ?? false,
    hidden,
    rail ? 5 : 4,
  );
  // FloatingWorkspaceTabs starts the bar at the left inset, so a cutout narrows the room.
  const barWidth = floatingTabsBarWidth(props.paneWidth ?? window.width, insets.left);
  const metrics = floatingTabsMetrics(tabs.length, scale, fabSize, barWidth, props.fillWidth);
  if (!rail && keyboardVisible && !props.underKeyboard) return null;

  return (
    <NativeNavigation
      rail={rail}
      floating={floating}
      switchesPanes={props.switchesPanes === true}
      tabs={tabs}
      tabTitles={Object.fromEntries(tabs.map((tab) => [tab, m(TAB_TITLES[tab])]))}
      expandedTabTitles={{ pullRequests: gt`Pull requests` }}
      newThreadTitle={gt`New thread`}
      selectedTab={selectedTab}
      dark={themeAppearance === "dark"}
      textScale={scale}
      newEnabled={connectionState.hasConnections}
      safeAreaTop={toolbar.paddingTop}
      safeAreaBottom={insets.bottom}
      headerHeight={toolbar.height}
      containerColor={nativeColor(navColors.containerColor)}
      borderColor={0}
      selectedColor={nativeColor(navColors.selectedColor)}
      indicatorColor={nativeColor(navColors.indicatorColor)}
      unselectedColor={nativeColor(navColors.unselectedColor)}
      actionColor={nativeColor(colors["--color-primary"])}
      actionContentColor={nativeColor(colors["--color-primary-foreground"])}
      onTabSelected={(event) => {
        Keyboard.dismiss();
        const tab = event.nativeEvent.tab;
        if (tab !== "settings") workspace.dispatch({ type: "select", tab });
        // Reset the root stack even when a nested settings navigator has focus.
        // The provider renders inside the root stack's layout, so the container's root state is
        // that stack's current state.
        const rootState = rootNavigationRef.getRootState();
        // Between list tabs over Home alone the reset changes nothing, but its new state object
        // still re-renders every screen that reads focus.
        const alreadyHome =
          tab !== "settings" &&
          rootState?.routes.length === 1 &&
          rootState.routes[0]?.name === "Home";
        if (root && rootState && !alreadyHome) {
          navigation.dispatch({
            ...CommonActions.reset(
              androidWorkspaceTabNavigationState(rootState, tab, layout.usesSplitView),
            ),
            target: root.key,
          });
        }
        props.onSelect?.();
      }}
      onNewThread={() => {
        Keyboard.dismiss();
        props.onNewThread();
      }}
      onOverlayChange={(event) => props.onOverlayChange?.(event.nativeEvent.overlay)}
      style={
        // The rail draws its own surface and pads the system bars; while open it spans the
        // workspace, so the rest of it must stay transparent.
        rail
          ? { flex: 1 }
          : floating
            ? {
                width: metrics.pill + 2 * FLOATING_TABS.shadow,
                height: metrics.height + 2 * FLOATING_TABS.shadow,
              }
            : {
                width: "100%",
                height: capsuleTabBarHeight(insets.bottom),
                backgroundColor: colors["--color-screen"],
              }
      }
    />
  );
}

export function FloatingWorkspaceTabs(props: {
  readonly fillWidth?: boolean;
  readonly onNewThread: () => void;
  readonly paneWidth?: number;
  readonly onSelect?: () => void;
  readonly switchesPanes?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: Math.max(insets.left, FLOATING_TABS.edge) - FLOATING_TABS.shadow,
        right: 0,
        bottom: insets.bottom + FLOATING_TABS.bottom - FLOATING_TABS.shadow,
        alignItems: "flex-start",
      }}
    >
      <AndroidWorkspaceNavigation {...props} floating />
    </View>
  );
}

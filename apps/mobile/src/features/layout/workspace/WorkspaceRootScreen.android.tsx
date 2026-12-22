import { useGT } from "gt-react-native";
import { AndroidHomeFabLayout } from "../../home/AndroidHomeFab";
import { useAndroidFloatingTabs } from "../../settings/appearance/AppearancePreferencesProvider";
import { WorkspaceNoTabs } from "./WorkspaceNoTabs";
import { useEnabledNavigationTabs } from "./navigation-tabs";
import { NAVIGATION_TAB_ORDER } from "./navigation-tab-order";
import { WorkspaceExtraTab } from "./WorkspaceExtraTab";
import {
  NavigationContext,
  NavigationRouteContext,
  useNavigationState,
} from "@react-navigation/native";
import { SettingsTabFocusedContext } from "../../../native/v5-workspace-context";
import { use, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { AppText } from "../../../components/ui/AppText";
import { useToolbarLayout } from "../../../components/ui/useToolbarLayout";
import { AppBar } from "../../../components/ui/AppBar";
import { WorkspaceEmptyDetail } from "../WorkspaceEmptyDetail";
import { ScreenContent } from "../../../components/ui/ScreenContent";
import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";
import { HomeRouteScreen } from "../../home/HomeRouteScreen";
import { PullRequestsScreen } from "../../pull-requests/PullRequestsScreen";
import { ListSearchToolbar } from "./ListSearchToolbar.android";
import { IssuesScreen } from "../../issues/IssuesScreen";
import { useAdaptiveWorkspaceLayout } from "../AdaptiveWorkspaceLayout";
import { WorkspaceSettledContentWidthContext } from "../workspace-content-width";
import { AndroidWorkspaceNavigation, FloatingWorkspaceTabs } from "./AndroidWorkspaceNavigation";
import { capsuleTabBarHeight, FLOATING_TABS } from "./floating-workspace-tabs";
import { AndroidTabBarInsetContext } from "./android-tab-bar-inset";
import { useAndroidWorkspaceRoot } from "./AndroidWorkspaceTabsProvider";
import { SettingsListScreen } from "../../settings/SettingsRouteScreen";
import { WorkspaceSettingsRouteContext } from "../workspace-presentation-context";
import {
  WorkspaceTabsContext,
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "./WorkspaceTabsContext";
import { WorkspaceTabPanes } from "./WorkspaceTabPanes";
import { WorkspaceAppBarScope } from "../../../components/ui/WorkspaceAppBar.android";
import { usePaneRole } from "../../../components/ui/Pane";
import { AndroidWorkspaceSidebar } from "./AndroidWorkspaceSidebar.android";
import { workspaceUsesColumns, type WorkspaceTab } from "./workspace-tabs-state";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { useHardwareBack } from "../../../lib/backHandler";

type Pane = WorkspaceTab | "settings";

const PANES: readonly Pane[] = [...NAVIGATION_TAB_ORDER, "settings"];
const SETTINGS_LIST_ROUTE = { key: "settings-tab", name: "Settings" };

export function WorkspaceRootScreen() {
  return usePaneRole() === "sidebar" ? <AndroidWorkspaceSidebar /> : <WorkspaceRoot />;
}

function WorkspaceRoot() {
  const gt = useGT();
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const { layout, startNewTask, workspacePageWidth } = useAdaptiveWorkspaceLayout();
  const controls = useWorkspaceTabControls()!;
  const tab = useWorkspaceTabsSelector((state) => state.selectedTab)!;
  const searchResting = useWorkspaceTabsSelector(
    (state) => state.tabs[state.selectedTab].searchMode === "resting",
  );
  const enabled = useEnabledNavigationTabs();
  const settingsOpen = useAndroidWorkspaceRoot()?.settingsOpen === true && !layout.usesSplitView;
  const pane: Pane = settingsOpen ? "settings" : tab;
  const insets = useSafeAreaInsets();
  const { fabClearance, fabSize } = useAndroidControlSizing();
  const dockedBottomBar = !layout.usesSplitView && !floatingTabsEnabled;
  const dockedBottomInset = dockedBottomBar ? capsuleTabBarHeight(insets.bottom) : 0;
  const paneInsets = useMemo(
    () => (dockedBottomBar ? { ...insets, bottom: 0 } : insets),
    [dockedBottomBar, insets],
  );
  // Keep context references stable across tab switches so hidden panes do not re-render.
  const paneContext = useMemo(() => {
    const bottomClearance = layout.usesSplitView
      ? controls.bottomClearance
      : floatingTabsEnabled
        ? insets.bottom + FLOATING_TABS.bottom + FLOATING_TABS.edge + fabSize
        : fabClearance + 16;
    return { ...controls, bottomClearance };
  }, [controls, layout.usesSplitView, floatingTabsEnabled, insets.bottom, fabClearance, fabSize]);
  const selectTab = useSelectWorkspaceTab();
  // Tabs are panes of Home, not routes, so Back has nothing to pop and would leave the app.
  // An open search keeps Back for itself.
  useHardwareBack(
    tab !== "threads" && enabled.includes("threads") && searchResting === true,
    () => {
      selectTab("threads");
      return true;
    },
  );

  const renderPane = (tab: Pane, headerOnly: boolean) =>
    tab === "settings" ? (
      <WorkspaceSettingsPane />
    ) : tab === "threads" && headerOnly ? (
      <WorkspaceTabPlaceholder tab={tab} />
    ) : tab === "threads" ? (
      <HomeRouteScreen />
    ) : tab === "usage" || tab === "workflows" ? (
      <WorkspacePageFrame width={workspacePageWidth ?? null}>
        <WorkspaceExtraTab tab={tab} />
      </WorkspacePageFrame>
    ) : layout.usesSplitView ? (
      <>
        <NativeStackScreenOptions options={{ headerShown: false }} />
        <AppBar
          embedded
          title={
            tab === "issues"
              ? gt({ context: "screen title, list of issues" })`Issues`
              : gt`Pull requests`
          }
        />
        <WorkspaceEmptyDetail tab={tab} />
      </>
    ) : tab === "issues" ? (
      <IssuesScreen
        headerOnly={headerOnly}
        renderFrame={(filters, list) => (
          <>
            <ListSearchToolbar tab="issues" filters={filters} />
            <ScreenContent>{list}</ScreenContent>
          </>
        )}
      />
    ) : (
      <PullRequestsScreen
        headerOnly={headerOnly}
        renderFrame={(filters, list) => (
          <>
            <ListSearchToolbar tab="pullRequests" filters={filters} />
            <ScreenContent>{list}</ScreenContent>
          </>
        )}
      />
    );

  return (
    <WorkspaceTabsContext value={paneContext}>
      <View className={layout.usesSplitView ? "flex-1 bg-screen" : "flex-1 bg-header"}>
        {!layout.usesSplitView ? (
          <NativeStackScreenOptions options={{ headerShown: false }} />
        ) : null}
        {enabled.length === 0 && !settingsOpen ? (
          <SafeAreaInsetsContext value={paneInsets}>
            {layout.usesSplitView ? <View className="flex-1 bg-screen" /> : <WorkspaceNoTabs />}
          </SafeAreaInsetsContext>
        ) : (
          <WorkspaceAppBarScope enabled={!layout.usesSplitView} perPane>
            <SafeAreaInsetsContext value={paneInsets}>
              <AndroidTabBarInsetContext value={dockedBottomInset}>
                <WorkspaceTabPanes
                  tabs={PANES}
                  selected={pane}
                  prewarm={
                    layout.usesSplitView
                      ? undefined
                      : {
                          tabs: ["settings", ...enabled],
                          renderPlaceholder: (tab) => <WorkspaceTabPlaceholder tab={tab} />,
                        }
                  }
                  renderTab={(tab, headerOnly) => (
                    <WorkspaceTabsContext value={paneContext}>
                      <AndroidHomeFabLayout
                        disabled={layout.usesSplitView || (dockedBottomBar && tab === "threads")}
                        chatLauncher={tab === "threads"}
                        reserveSafeAreaBottom={tab === "settings" || !workspaceUsesColumns(tab)}
                        onStartNewTask={startNewTask}
                      >
                        {renderPane(tab, headerOnly)}
                      </AndroidHomeFabLayout>
                    </WorkspaceTabsContext>
                  )}
                />
              </AndroidTabBarInsetContext>
            </SafeAreaInsetsContext>
          </WorkspaceAppBarScope>
        )}
        {layout.usesSplitView ? null : floatingTabsEnabled ? (
          <FloatingWorkspaceTabs fillWidth switchesPanes onNewThread={startNewTask} />
        ) : (
          <AndroidWorkspaceNavigation onNewThread={startNewTask} underKeyboard switchesPanes />
        )}
      </View>
    </WorkspaceTabsContext>
  );
}

// A tap can precede the very first idle callback. Give the native bar a destination in the
// initial commit, without mounting Compose controls or starting any queries on the launch path.
function WorkspaceTabPlaceholder({ tab }: { readonly tab: Pane }) {
  const gt = useGT();
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  const title =
    tab === "threads"
      ? "T3 Code"
      : tab === "settings"
        ? gt`Settings`
        : tab === "usage"
          ? gt({ context: "screen title" })`Usage`
          : tab === "issues"
            ? gt({ context: "screen title, list of issues" })`Issues`
            : gt`Pull requests`;
  return (
    <>
      <View className="bg-header" style={{ paddingTop, paddingBottom }}>
        <View className="justify-center" style={{ height, paddingStart: 16 }}>
          <AppText textRole="title" numberOfLines={1} className="text-header-foreground">
            {title}
          </AppText>
        </View>
      </View>
      <ScreenContent>
        <View className="flex-1 bg-screen" />
      </ScreenContent>
    </>
  );
}

/** The Settings list as a tab. It acts as the Settings route, which has no page of its own here. */
function WorkspaceSettingsPane() {
  const home = use(NavigationContext);
  const settings = use(WorkspaceSettingsRouteContext);
  const focused = useNavigationState((state) => state.routes[state.index]?.name === "Settings");
  return (
    <NavigationContext value={settings?.navigation ?? home}>
      <NavigationRouteContext value={settings?.route ?? SETTINGS_LIST_ROUTE}>
        <SettingsTabFocusedContext value={focused}>
          <SettingsListScreen sidebar={false} selected={null} />
        </SettingsTabFocusedContext>
      </NavigationRouteContext>
    </NavigationContext>
  );
}

// Hidden, the page sits in the narrower pane beside the list; laying it out at the width it opens
// at keeps measured bars and breakpoints from catching up a frame after it appears.
function WorkspacePageFrame(props: {
  readonly width: number | null;
  readonly children: ReactNode;
}) {
  if (props.width === null) return props.children;
  return (
    <WorkspaceSettledContentWidthContext value={props.width}>
      <View style={{ flex: 1, width: props.width }}>{props.children}</View>
    </WorkspaceSettledContentWidthContext>
  );
}

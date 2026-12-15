import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { useSoftKeyboardShowing } from "../keyboard/useSoftKeyboardShowing";
import { useAdaptiveWorkspaceLayout } from "../layout/AdaptiveWorkspaceLayout";
import { AndroidWorkspaceNavigation } from "../layout/workspace/AndroidWorkspaceNavigation";
import { useWorkspaceTabControls } from "../layout/workspace/WorkspaceTabsContext";
import { useAndroidFloatingTabs } from "../settings/appearance/AppearancePreferencesProvider";

/**
 * Keeps the ChatGPT-style bottom tab switcher docked below the chat composer on Android,
 * automatically hiding when the soft keyboard opens so the composer sits flush above it.
 */
export function AndroidThreadTabFrame(props: { readonly children: ReactNode }) {
  const workspace = useWorkspaceTabControls();
  const { layout, startNewTask } = useAdaptiveWorkspaceLayout();
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const keyboardVisible = useSoftKeyboardShowing();
  const insets = useSafeAreaInsets();
  const showBottomTabs = Boolean(workspace) && !layout.usesSplitView && !floatingTabsEnabled;
  const contentInsets = useMemo(
    () => (showBottomTabs && !keyboardVisible ? { ...insets, bottom: 0 } : insets),
    [showBottomTabs, keyboardVisible, insets],
  );

  if (!showBottomTabs) return props.children;

  return (
    <View className="flex-1 bg-screen">
      <SafeAreaInsetsContext value={contentInsets}>
        <View className="flex-1">{props.children}</View>
      </SafeAreaInsetsContext>
      <AndroidWorkspaceNavigation onNewThread={startNewTask} />
    </View>
  );
}

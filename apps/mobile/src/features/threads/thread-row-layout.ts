import { useAtomValue } from "@effect/atom-react";
import {
  MOBILE_DEFAULT_STORED_LAYOUT,
  resolveSidebarRowLayout,
  withoutSidebarRowItem,
} from "@t3tools/client-runtime/thread-row-layout";
import { DEFAULT_THREAD_SWIPES } from "@t3tools/client-runtime/state/thread-list";
import { AsyncResult } from "effect/reactivity";
import { Platform } from "react-native";
import { useMemo } from "react";

import { mobilePreferencesAtom } from "../../state/preferences";

const EMPTY_LAYOUT = {};
export const inboxLayout = withoutSidebarRowItem(
  resolveSidebarRowLayout({}, MOBILE_DEFAULT_STORED_LAYOUT),
  "terminals",
);

/** The thread list card layout saved on this device, resolved against mobile's defaults. */
export function useThreadRowLayout() {
  const stored = useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? (preferences.value.threadRowLayout ?? EMPTY_LAYOUT)
      : EMPTY_LAYOUT,
  );
  // The thread list does not track terminals, so the item never takes a line here.
  return useMemo(
    () =>
      Platform.OS === "android" && Object.keys(stored).length === 0
        ? inboxLayout
        : withoutSidebarRowItem(
            resolveSidebarRowLayout(stored, MOBILE_DEFAULT_STORED_LAYOUT),
            "terminals",
          ),
    [stored],
  );
}

export function useThreadSwipes() {
  return useAtomValue(mobilePreferencesAtom, (preferences) =>
    AsyncResult.isSuccess(preferences)
      ? (preferences.value.threadSwipes ?? DEFAULT_THREAD_SWIPES)
      : DEFAULT_THREAD_SWIPES,
  );
}

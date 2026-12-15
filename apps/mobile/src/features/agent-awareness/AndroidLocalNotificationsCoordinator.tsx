import { useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { useGT } from "gt-react-native";
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";

import { environmentCatalog } from "../../connection/catalog";
import { mobilePreferencesAtom } from "../../state/preferences";
import { environmentThreadShells } from "../../state/threads";
import {
  postAndroidLocalAlert,
  setAndroidBackgroundKeepAlive,
  supportsAndroidLocalNotifications,
} from "./androidNotifications";
import {
  countWorkingThreads,
  createLocalAndroidNotificationTracker,
  detectLocalAndroidNotificationTransitions,
  type LocalAndroidNotificationStrings,
} from "./localAndroidNotifications";
import { notificationPermissionStatusAtom } from "./notificationPermissions";

/**
 * Watches live thread state on Android and posts on-device notifications when an agent
 * finishes replying, requests approval/input, proposes a plan, or hits an error.
 * Also manages a subtle Android foreground service so WebSocket connections stay alive
 * while switching apps or turning off the screen.
 */
export function AndroidLocalNotificationsCoordinator() {
  if (Platform.OS !== "android" || !supportsAndroidLocalNotifications()) {
    return null;
  }
  return <AndroidLocalNotificationsCoordinatorActive />;
}

function AndroidLocalNotificationsCoordinatorActive() {
  const gt = useGT();
  const shells = useAtomValue(environmentThreadShells.liveNavigationThreadShellsAtom);
  const hasEnvironments = useAtomValue(
    environmentCatalog.catalogValueAtom,
    (catalog) => catalog.entries.size > 0,
  );
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const permissionStatus = useAtomValue(notificationPermissionStatusAtom);
  const trackerRef = useRef(createLocalAndroidNotificationTracker());
  const lastKeepAliveRef = useRef<{
    readonly enabled: boolean;
    readonly body: string;
  } | null>(null);

  const preferencesReady = AsyncResult.isSuccess(preferencesResult);
  const localNotificationsEnabled =
    preferencesReady && preferencesResult.value.androidLocalNotificationsEnabled !== false;
  const onlyWhenNeeded =
    preferencesReady && preferencesResult.value.notificationsOnlyWhenNeeded === true;
  const backgroundConnectionEnabled =
    preferencesReady && preferencesResult.value.androidBackgroundConnectionEnabled !== false;
  const permissionGranted = permissionStatus === "enabled";

  const untitledThread = gt`Code Chat`;
  const needsApproval = gt`Waiting for your approval`;
  const needsInput = gt`Has a question for you`;
  const planReady = gt`Plan ready for your review`;
  const runFailed = gt`Agent hit an error`;
  const finishedReplying = gt`Finished replying`;

  const workingCount = countWorkingThreads(shells);
  const keepAliveActive =
    permissionGranted &&
    localNotificationsEnabled &&
    backgroundConnectionEnabled &&
    hasEnvironments;
  const keepAliveBody =
    workingCount === 1
      ? gt`1 agent working`
      : workingCount > 1
        ? gt`${{ count: workingCount }} agents working`
        : gt`Listening for agent updates`;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- detects live thread transitions and posts native Android notifications
  useEffect(() => {
    const strings: LocalAndroidNotificationStrings = {
      untitledThread,
      needsApproval,
      needsInput,
      planReady,
      runFailed,
      finishedReplying,
    };
    const alerts = detectLocalAndroidNotificationTransitions({
      tracker: trackerRef.current,
      shells,
      onlyWhenNeeded,
      nowMs: Date.now(),
      strings,
    });
    if (!permissionGranted || !localNotificationsEnabled || alerts.length === 0) {
      return;
    }
    for (const alert of alerts) {
      postAndroidLocalAlert({
        alertId: alert.alertId,
        title: alert.title,
        body: alert.body,
        threadPath: alert.threadPath,
        threadGroup: alert.threadGroup,
      });
    }
  }, [
    shells,
    onlyWhenNeeded,
    permissionGranted,
    localNotificationsEnabled,
    untitledThread,
    needsApproval,
    needsInput,
    planReady,
    runFailed,
    finishedReplying,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts, updates, or stops the native Android foreground keep-alive service
  useEffect(() => {
    if (!preferencesReady) return;
    const prev = lastKeepAliveRef.current;
    if (
      prev &&
      prev.enabled === keepAliveActive &&
      (!keepAliveActive || prev.body === keepAliveBody)
    ) {
      return;
    }
    lastKeepAliveRef.current = { enabled: keepAliveActive, body: keepAliveBody };
    setAndroidBackgroundKeepAlive({
      enabled: keepAliveActive,
      title: untitledThread,
      body: keepAliveBody,
    });
  }, [preferencesReady, keepAliveActive, keepAliveBody, untitledThread]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ensures foreground keep-alive starts when returning to foreground if it wasn't running yet
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && keepAliveActive) {
        setAndroidBackgroundKeepAlive({
          enabled: true,
          title: untitledThread,
          body: keepAliveBody,
        });
      }
    });
    return () => subscription.remove();
  }, [keepAliveActive, keepAliveBody, untitledThread]);

  return null;
}

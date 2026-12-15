import Constants from "expo-constants";
import { requireOptionalNativeModule } from "expo";
import { Linking, Platform } from "react-native";

interface AndroidAgentNotifications {
  configure(deviceId: string, userId: string, scheme: string, ongoingEnabled: boolean): void;
  clear(): void;
  setThreadOnScreen?(path: string | null): void;
  openLiveUpdateSettings?(): boolean;
  showShowcaseActivity?(scheme: string, data: Record<string, string>): void;
  postLocalAlert?(
    scheme: string,
    alertId: string,
    title: string,
    body: string,
    threadPath: string | null,
    threadGroup: string | null,
    allowWhenOnScreen: boolean,
  ): boolean;
  setBackgroundKeepAlive?(
    enabled: boolean,
    scheme: string,
    title: string,
    body: string,
    forceResume: boolean,
  ): boolean;
  isBackgroundKeepAliveRunning?(): boolean;
}

const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<AndroidAgentNotifications>("T3AgentNotifications")
    : null;

export function supportsAndroidAgentNotifications(): boolean {
  return typeof native?.configure === "function" && typeof native?.clear === "function";
}

function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  return (Array.isArray(scheme) ? scheme[0] : scheme) ?? "t3code";
}

export function configureAndroidAgentNotifications(
  deviceId: string,
  userId: string,
  ongoingEnabled: boolean,
): void {
  native?.configure?.(deviceId, userId, appScheme(), ongoingEnabled);
}

export function showAndroidShowcaseAgentActivity(data: Record<string, string>): boolean {
  if (!native?.showShowcaseActivity) return false;
  native.showShowcaseActivity(appScheme(), data);
  return true;
}

export function clearAndroidAgentNotifications(): void {
  native?.clear?.();
}

export function supportsAndroidLocalNotifications(): boolean {
  return Platform.OS === "android" && typeof native?.postLocalAlert === "function";
}

export function postAndroidLocalAlert(input: {
  readonly alertId: string;
  readonly title: string;
  readonly body: string;
  readonly threadPath?: string | null;
  readonly threadGroup?: string | null;
  readonly allowWhenOnScreen?: boolean;
}): boolean {
  if (typeof native?.postLocalAlert !== "function") return false;
  return native.postLocalAlert(
    appScheme(),
    input.alertId,
    input.title,
    input.body,
    input.threadPath ?? null,
    input.threadGroup ?? null,
    input.allowWhenOnScreen ?? false,
  );
}

export function setAndroidBackgroundKeepAlive(input: {
  readonly enabled: boolean;
  readonly title: string;
  readonly body: string;
  readonly forceResume?: boolean;
}): boolean {
  if (typeof native?.setBackgroundKeepAlive !== "function") return false;
  return native.setBackgroundKeepAlive(
    input.enabled,
    appScheme(),
    input.title,
    input.body,
    input.forceResume ?? false,
  );
}

export function isAndroidBackgroundKeepAliveRunning(): boolean {
  return native?.isBackgroundKeepAliveRunning?.() === true;
}

export function setAndroidThreadOnScreen(path: string | null): void {
  native?.setThreadOnScreen?.(path);
}

export function supportsAndroidLiveUpdateSettings(): boolean {
  return Platform.OS === "android" && Number(Platform.Version) >= 36;
}

export async function openAndroidLiveUpdateSettings(): Promise<void> {
  if (!native?.openLiveUpdateSettings?.()) {
    await Linking.openSettings();
  }
}

import { useAtomValue } from "@effect/atom-react";
import { DEFAULT_READ_ALOUD_SETTINGS } from "@t3tools/contracts";
import { Platform } from "react-native";
import { AsyncResult } from "effect/reactivity";
import { mobilePreferencesAtom } from "../../state/preferences";

const androidDefaults = { ...DEFAULT_READ_ALOUD_SETTINGS, provider: "system" } as const;

/** The saved read-aloud settings, or the defaults until preferences load. */
export function useReadAloudSettings() {
  const preferences = useAtomValue(mobilePreferencesAtom);
  return AsyncResult.isSuccess(preferences)
    ? (preferences.value.readAloud ??
        (Platform.OS === "android" ? androidDefaults : DEFAULT_READ_ALOUD_SETTINGS))
    : DEFAULT_READ_ALOUD_SETTINGS;
}

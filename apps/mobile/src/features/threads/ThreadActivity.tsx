import { toServerClock } from "@t3tools/client-runtime/clock";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { useVisibleSecondClock } from "./use-visible-second-clock";

export function elapsed(since: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000)) || 0;
  const minutes = Math.floor(seconds / 60);
  const prefix =
    minutes < 60
      ? String(minutes)
      : Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
  return prefix + ":" + String(seconds % 60).padStart(2, "0");
}

export function ActivityStep({
  since,
  createdAt,
  kind,
  children,
}: {
  since: string;
  createdAt: string;
  kind: "thought" | "update" | "tool";
  children: ReactNode;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const tool = kind === "tool";
  return (
    <View className="flex-row items-start gap-2 pb-3 pl-0.5 pr-1">
      <View pointerEvents="none" className="absolute bottom-0 left-4 top-7 w-px bg-border" />
      {tool ? null : (
        <View className="h-6 w-7 items-center justify-center">
          <SymbolView
            name={kind === "thought" ? "brain" : "text.bubble"}
            size={17}
            tintColorClassName={
              kind === "thought"
                ? themeAppearance === "dark"
                  ? "accent-violet-400"
                  : "accent-violet-600"
                : "accent-icon-muted"
            }
          />
        </View>
      )}
      <View className="min-w-0 flex-1">{children}</View>
      <Text className="text-xs leading-6 tabular-nums text-foreground-muted">
        {elapsed(since, Date.parse(createdAt))}
      </Text>
    </View>
  );
}

function LiveTime({ environmentId, since }: { environmentId: EnvironmentId; since: string }) {
  const { themeAppearance } = useAppearancePreferences();
  const now = toServerClock(environmentId, useVisibleSecondClock(true));
  return (
    <Text
      className={
        themeAppearance === "dark"
          ? "text-xs tabular-nums text-violet-400"
          : "text-xs tabular-nums text-violet-700"
      }
    >
      {elapsed(since, now)}
    </Text>
  );
}

export function ActivityStatus({
  environmentId,
  since,
  label,
  needsInput,
  failed,
}: {
  environmentId: EnvironmentId;
  since: string | undefined;
  label: string;
  needsInput: boolean;
  failed: boolean;
}) {
  const gt = useGT();
  const warning = failed || needsInput;
  const dark = useAppearancePreferences().themeAppearance === "dark";
  return (
    <View className="min-h-9 min-w-0 flex-1 flex-row items-center gap-2 pb-2 pl-0.5 pr-1">
      <View className="w-7 items-center">
        <SymbolView
          name={warning ? "exclamationmark.circle" : since ? "ellipsis" : "checkmark.circle"}
          size={18}
          tintColorClassName={
            warning
              ? "accent-warning-foreground"
              : since
                ? dark
                  ? "accent-violet-400"
                  : "accent-violet-600"
                : "accent-adaptive-emerald-600-400"
          }
        />
      </View>
      <Text
        className={
          since && !warning
            ? dark
              ? "flex-1 font-t3-medium text-[15px] text-violet-400"
              : "flex-1 font-t3-medium text-[15px] text-violet-700"
            : "flex-1 font-t3-medium text-sm text-foreground-muted"
        }
      >
        {needsInput ? gt`Needs input` : since ? gt`Thinking` : label}
      </Text>
      {since ? <LiveTime environmentId={environmentId} since={since} /> : null}
    </View>
  );
}

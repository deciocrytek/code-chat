import { toServerClock } from "@t3tools/client-runtime/clock";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react-native";
import { View } from "react-native";
import { Path, Svg } from "react-native-svg";
import { AppBar } from "../../components/ui/AppBar";
import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { useDeadlinePassed } from "../../lib/clock";
import { elapsed } from "./ThreadActivity";
import type { ThreadAppBarProps, ThreadHeaderActivity } from "./ThreadAppBar";
import { useVisibleSecondClock } from "./use-visible-second-clock";

const completionDurationMs = 3000;
const tones = {
  violet: ["#6534c4", "#c5a6ff"],
  blue: ["#195ebf", "#9fc5ff"],
  amber: ["#925300", "#ffcb80"],
  red: ["#b3261e", "#ffb4ab"],
  green: ["#12794f", "#7edbb3"],
};

interface Status {
  label: string;
  icon: AppSymbolName;
  tone?: keyof typeof tones;
  since?: string | null;
  end?: number;
}

function useRunStatus(
  activity: ThreadHeaderActivity | undefined,
  environmentId: EnvironmentId,
): Status | null {
  const gt = useGT();
  const m = useMessages();
  const run = activity?.run;
  const end = run?.status === "completed" && run.completedAt ? Date.parse(run.completedAt) : NaN;
  // Anchor to the server event so returning to a thread never restarts the confirmation.
  const expired = useDeadlinePassed(
    Number.isFinite(end) ? end + completionDurationMs - toServerClock(environmentId, 0) : null,
  );
  if (!activity) return { label: gt`Ready`, icon: "circle" };
  if (activity.connectionLabel)
    return {
      label: activity.connectionLabel,
      icon: activity.connected ? "arrow.clockwise" : "wifi.slash",
    };
  if (!activity.connected) return null;
  if (activity.approval)
    return { label: gt`Approval`, icon: "exclamationmark.shield", tone: "amber" };
  if (activity.input) return { label: gt`Needs input`, icon: "questionmark.bubble", tone: "amber" };
  const since = activity.startedAt ?? run?.startedAt ?? run?.requestedAt;
  if (activity.compacting)
    return { label: gt`Compacting`, icon: "arrow.clockwise", tone: "violet", since };
  if (run?.providerStartingLabelMsg)
    return { label: m(run.providerStartingLabelMsg), icon: "clock", tone: "violet" };
  if (run?.status === "preparing" || run?.status === "starting")
    return { label: gt`Starting…`, icon: "clock", tone: "violet" };
  if (run?.status === "queued") return { label: gt`Queued`, icon: "clock" };
  if (run?.status === "waiting") return { label: gt`Waiting`, icon: "clock" };
  if (run?.status === "running" || (!run && activity.startedAt)) {
    if (run?.turnEnded) return { label: gt`Finishing…`, icon: "clock", tone: "violet" };
    const item = activity.lastItem;
    if (item?.status === "running" && item.runId === run?.runId) {
      if (item.type === "file_change")
        return { label: gt`Editing`, icon: "pencil", tone: "blue", since };
      if (
        item.type === "command_execution" &&
        /(?:^|[;&|])\s*(?:(?:npm|pnpm|yarn|bun|vp|cargo|go|dotnet)\s+(?:run\s+)?test|(?:npx\s+)?(?:vitest|jest|pytest)|(?:\.\/)?gradlew\s+(?::[\w-]+:)?test\w*)\b/i.test(
          item.input,
        )
      ) {
        return { label: gt`Testing`, icon: "flask", tone: "blue", since };
      }
    }
    return { label: gt`Thinking`, icon: "waveform", tone: "violet", since };
  }
  if (run?.status === "failed")
    return { label: gt`Failed`, icon: "exclamationmark.circle", tone: "red" };
  if (run?.status === "cancelled" || run?.status === "interrupted")
    return { label: gt`Stopped`, icon: "stop.fill" };
  if (activity.plan) return { label: gt`Plan ready`, icon: "checklist", tone: "violet" };
  if (Number.isFinite(end) && !expired)
    return {
      label: gt`Complete`,
      icon: "checkmark.circle",
      tone: "green",
      since: run?.startedAt ?? run?.requestedAt,
      end,
    };
  return null;
}

function RunTime({
  environmentId,
  since,
  end,
  color,
}: {
  environmentId: EnvironmentId;
  since: string;
  end?: number;
  color: string;
}) {
  const now = useVisibleSecondClock(end === undefined);
  return (
    <AppText className="text-[13px] leading-[17px] tabular-nums" style={{ color }}>
      {elapsed(since, end ?? toServerClock(environmentId, now))}
    </AppText>
  );
}

export function ThreadAppBar({ activity, environmentId, projectTitle, ...bar }: ThreadAppBarProps) {
  const { colors, colorScheme } = useControlTheme();
  const status = useRunStatus(activity, environmentId);
  const palette = status?.tone && tones[status.tone];
  const dark = colorScheme === "dark";
  const color = palette?.[dark ? 1 : 0] ?? colors["--color-foreground-muted"];
  const backgroundColor = colors["--color-thread-canvas"];
  const subtitle = status ? [projectTitle, status.label].filter(Boolean).join(" · ") : bar.subtitle;
  return (
    <AppBar
      {...bar}
      subtitle={subtitle}
      titleAvatar={
        bar.titleAvatar ? (
          <View
            className="items-center justify-center"
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              backgroundColor,
              borderWidth: 2,
              borderColor: status ? color : "transparent",
            }}
          >
            {bar.titleAvatar}
            {!status && activity?.connected ? (
              <View
                style={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  width: 12,
                  height: 12,
                  borderRadius: 6,
                  borderWidth: 2,
                  borderColor: backgroundColor,
                  backgroundColor: dark ? "#49d6a1" : "#009963",
                }}
              />
            ) : null}
          </View>
        ) : null
      }
      titleContent={
        <>
          <AppText
            numberOfLines={1}
            className="text-[18px] leading-[24px] font-t3-semibold text-header-foreground"
          >
            {bar.title}
          </AppText>
          {status ? (
            <View className="min-w-0 flex-row items-center gap-1">
              {projectTitle ? (
                <>
                  <AppText
                    numberOfLines={1}
                    className="shrink text-[13px] leading-[17px] text-foreground-muted"
                  >
                    {projectTitle}
                  </AppText>
                  <AppText className="text-[13px] leading-[17px] text-foreground-muted">·</AppText>
                </>
              ) : null}
              {status.icon === "waveform" ? (
                <Svg width={16} height={16} viewBox="0 0 24 24">
                  <Path
                    d="M2 10v4m4-8v12m4-16v20m4-14v8m4-11v14m4-9v4"
                    stroke={color}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                </Svg>
              ) : (
                <SymbolView name={status.icon} size={16} tintColor={color} />
              )}
              <AppText
                numberOfLines={1}
                className="shrink text-[13px] leading-[17px] font-t3-medium"
                style={{ color, maxWidth: "60%" }}
              >
                {status.label}
              </AppText>
              {status.since ? (
                <RunTime
                  environmentId={environmentId}
                  since={status.since}
                  end={status.end}
                  color={color}
                />
              ) : null}
            </View>
          ) : (
            <AppText numberOfLines={1} className="text-[13px] leading-[17px] text-foreground-muted">
              {subtitle}
            </AppText>
          )}
        </>
      }
    />
  );
}

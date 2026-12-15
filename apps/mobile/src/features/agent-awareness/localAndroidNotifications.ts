import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

export interface LocalAndroidAlert {
  readonly alertId: string;
  readonly kind: "approval" | "user_input" | "plan" | "failed" | "completed";
  readonly title: string;
  readonly body: string;
  readonly threadPath: string;
  readonly threadGroup: string;
}

export interface LocalAndroidNotificationStrings {
  readonly untitledThread: string;
  readonly needsApproval: string;
  readonly needsInput: string;
  readonly planReady: string;
  readonly runFailed: string;
  readonly finishedReplying: string;
}

export const DEFAULT_LOCAL_ANDROID_NOTIFICATION_STRINGS: LocalAndroidNotificationStrings = {
  untitledThread: "Code Chat",
  needsApproval: "Waiting for your approval",
  needsInput: "Has a question for you",
  planReady: "Plan ready for your review",
  runFailed: "Agent hit an error",
  finishedReplying: "Finished replying",
};

interface TrackedThreadSnapshot {
  readonly status: OrchestrationV2ThreadShell["status"];
  readonly activeRunId: string | null;
  readonly activityRunStatus: OrchestrationV2ThreadShell["activityRunStatus"] | null;
  readonly latestRunId: string | null;
  readonly completedAtMs: number | null;
  readonly pendingRequestId: string | null;
  readonly pendingRequestKind: string | null;
  readonly hasActionableProposedPlan: boolean;
}

export interface LocalAndroidNotificationTracker {
  readonly seededEnvironments: Set<string>;
  readonly snapshots: Map<string, TrackedThreadSnapshot>;
  readonly seenAlertIds: Set<string>;
}

export type LocalNotificationShellInput = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "title" | "archivedAt" | "deletedAt" | "source"
>;

const RECENT_NEW_THREAD_WINDOW_MS = 30_000;
const MAX_SEEN_ALERTS = 256;

export function createLocalAndroidNotificationTracker(): LocalAndroidNotificationTracker {
  return {
    seededEnvironments: new Set(),
    snapshots: new Map(),
    seenAlertIds: new Set(),
  };
}

function isActiveStatus(status: OrchestrationV2ThreadShell["status"]): boolean {
  return (
    status === "preparing" ||
    status === "queued" ||
    status === "starting" ||
    status === "running" ||
    status === "waiting"
  );
}

function isSnapshotWorking(
  snap: Pick<TrackedThreadSnapshot, "status" | "activeRunId" | "activityRunStatus">,
): boolean {
  return (
    snap.activeRunId !== null ||
    isActiveStatus(snap.status) ||
    (snap.activityRunStatus ?? null) !== null
  );
}

export function isThreadCurrentlyWorking(shell: LocalNotificationShellInput): boolean {
  return isSnapshotWorking({
    status: shell.source.status,
    activeRunId: shell.source.activeRunId,
    activityRunStatus: shell.source.activityRunStatus ?? null,
  });
}

function dateTimeToMillis(value: DateTime.Utc | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return DateTime.toEpochMillis(value);
}

function encodeThreadPath(environmentId: string, threadId: string): string {
  return `/threads/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}`;
}

function cleanPreviewText(text: string | null | undefined, maxLength = 140): string | null {
  if (typeof text !== "string") return null;
  const normalized = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.length === 0) return null;
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function snapshotOf(source: OrchestrationV2ThreadShell): TrackedThreadSnapshot {
  return {
    status: source.status,
    activeRunId: source.activeRunId,
    activityRunStatus: source.activityRunStatus ?? null,
    latestRunId: source.latestRunId,
    completedAtMs: dateTimeToMillis(source.latestRunCompletedAt),
    pendingRequestId: source.pendingRuntimeRequest?.id ?? null,
    pendingRequestKind: source.pendingRuntimeRequest?.kind ?? null,
    hasActionableProposedPlan: source.hasActionableProposedPlan,
  };
}

function recordAlertId(seen: Set<string>, alertId: string): boolean {
  if (seen.has(alertId)) return false;
  seen.add(alertId);
  if (seen.size > MAX_SEEN_ALERTS) {
    const oldest = seen.values().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  return true;
}

/**
 * Compares the latest live thread shells against the tracker's previous snapshot and returns
 * any new Android local alerts to display.
 *
 * The first non-empty batch observed per environment seeds baseline state without firing alerts
 * so launching or reconnecting never causes an alert storm for historical threads.
 */
export function detectLocalAndroidNotificationTransitions(input: {
  readonly tracker: LocalAndroidNotificationTracker;
  readonly shells: ReadonlyArray<LocalNotificationShellInput>;
  readonly onlyWhenNeeded: boolean;
  readonly nowMs: number;
  readonly strings?: LocalAndroidNotificationStrings;
}): ReadonlyArray<LocalAndroidAlert> {
  const { tracker, shells, onlyWhenNeeded, nowMs } = input;
  const strings = input.strings ?? DEFAULT_LOCAL_ANDROID_NOTIFICATION_STRINGS;
  const alerts: LocalAndroidAlert[] = [];
  const environmentsSeenThisPass = new Set<string>();
  const environmentsNewlySeeding = new Set<string>();

  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    environmentsSeenThisPass.add(shell.environmentId);
    if (!tracker.seededEnvironments.has(shell.environmentId)) {
      environmentsNewlySeeding.add(shell.environmentId);
    }
  }

  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    const { source } = shell;
    const threadGroup = `${shell.environmentId}:${shell.id}`;
    const prev = tracker.snapshots.get(threadGroup);
    const next = snapshotOf(source);
    tracker.snapshots.set(threadGroup, next);

    if (environmentsNewlySeeding.has(shell.environmentId)) {
      continue;
    }

    const title = shell.title.trim() || strings.untitledThread;
    const threadPath = encodeThreadPath(shell.environmentId, shell.id);

    // 1. Pending approval or user input request (always alerts).
    if (
      next.pendingRequestId !== null &&
      next.pendingRequestKind !== "auth_refresh" &&
      next.pendingRequestId !== prev?.pendingRequestId
    ) {
      const isUserInput = next.pendingRequestKind === "user_input";
      const alertId = `req:${threadGroup}:${next.pendingRequestId}`;
      if (recordAlertId(tracker.seenAlertIds, alertId)) {
        alerts.push({
          alertId,
          kind: isUserInput ? "user_input" : "approval",
          title,
          body: isUserInput ? strings.needsInput : strings.needsApproval,
          threadPath,
          threadGroup,
        });
      }
      continue;
    }

    // 2. Actionable proposed plan awaiting user review (always alerts).
    if (next.hasActionableProposedPlan && prev !== undefined && !prev.hasActionableProposedPlan) {
      const planKey = next.latestRunId ?? String(dateTimeToMillis(source.updatedAt) ?? nowMs);
      const alertId = `plan:${threadGroup}:${planKey}`;
      if (recordAlertId(tracker.seenAlertIds, alertId)) {
        alerts.push({
          alertId,
          kind: "plan",
          title,
          body: strings.planReady,
          threadPath,
          threadGroup,
        });
      }
      continue;
    }

    // 3. Failed run (always alerts unless user explicitly stopped it).
    const failedRunKey = next.latestRunId ?? String(next.completedAtMs ?? "latest");
    const newlyFailed =
      next.status === "failed" &&
      source.latestRunStopRequested !== true &&
      (prev !== undefined
        ? prev.status !== "failed" ||
          (next.latestRunId !== null && next.latestRunId !== prev.latestRunId)
        : next.completedAtMs !== null && nowMs - next.completedAtMs <= RECENT_NEW_THREAD_WINDOW_MS);
    if (newlyFailed) {
      const alertId = `fail:${threadGroup}:${failedRunKey}`;
      if (recordAlertId(tracker.seenAlertIds, alertId)) {
        alerts.push({
          alertId,
          kind: "failed",
          title,
          body: cleanPreviewText(source.lastError) ?? strings.runFailed,
          threadPath,
          threadGroup,
        });
      }
      continue;
    }

    // 4. Completed reply (skipped when "Only when a thread needs you" is enabled).
    if (onlyWhenNeeded) continue;
    if (
      next.status !== "completed" ||
      isSnapshotWorking(next) ||
      source.latestRunQuiet === true ||
      source.latestRunBackgroundWake === true ||
      source.latestRunStopRequested === true
    ) {
      continue;
    }

    const newlyCompleted =
      prev !== undefined
        ? isSnapshotWorking(prev) ||
          prev.status !== "completed" ||
          (next.latestRunId !== null && next.latestRunId !== prev.latestRunId) ||
          (next.completedAtMs !== null && next.completedAtMs !== prev.completedAtMs)
        : next.completedAtMs !== null && nowMs - next.completedAtMs <= RECENT_NEW_THREAD_WINDOW_MS;

    if (newlyCompleted) {
      const completionKey = next.latestRunId ?? String(next.completedAtMs ?? "latest");
      const alertId = `done:${threadGroup}:${completionKey}`;
      if (recordAlertId(tracker.seenAlertIds, alertId)) {
        const replyPreview =
          source.latestVisibleMessage?.role === "assistant"
            ? cleanPreviewText(source.latestVisibleMessage.text)
            : null;
        alerts.push({
          alertId,
          kind: "completed",
          title,
          body: replyPreview ?? strings.finishedReplying,
          threadPath,
          threadGroup,
        });
      }
    }
  }

  for (const environmentId of environmentsSeenThisPass) {
    tracker.seededEnvironments.add(environmentId);
  }

  return alerts;
}

export function countWorkingThreads(shells: ReadonlyArray<LocalNotificationShellInput>): number {
  let count = 0;
  for (const shell of shells) {
    if (shell.archivedAt !== null || shell.deletedAt !== null) continue;
    if (isThreadCurrentlyWorking(shell)) count += 1;
  }
  return count;
}

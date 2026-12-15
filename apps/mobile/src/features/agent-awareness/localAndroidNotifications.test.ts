import type {
  EnvironmentId,
  MessageId,
  OrchestrationV2ThreadShell,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  countWorkingThreads,
  createLocalAndroidNotificationTracker,
  detectLocalAndroidNotificationTransitions,
  type LocalNotificationShellInput,
} from "./localAndroidNotifications";

function makeShell(
  overrides: {
    readonly environmentId?: string;
    readonly id?: string;
    readonly title?: string;
    readonly archivedAt?: string | null;
    readonly deletedAt?: string | null;
    readonly source?: Partial<OrchestrationV2ThreadShell>;
  } = {},
): LocalNotificationShellInput {
  const now = DateTime.makeUnsafe("2026-12-15T00:00:00.000Z");
  const id = (overrides.id ?? "thread-1") as ThreadId;
  const title = overrides.title ?? "Fix Android notifications";
  const source = {
    id,
    title,
    status: "idle",
    activeRunId: null,
    activityRunStatus: null,
    latestRunId: null,
    latestRunCompletedAt: null,
    latestRunStopRequested: false,
    latestRunBackgroundWake: false,
    latestRunQuiet: false,
    lastError: null,
    pendingRuntimeRequest: null,
    latestVisibleMessage: null,
    hasActionableProposedPlan: false,
    archivedAt: null,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides.source,
  } as unknown as OrchestrationV2ThreadShell;

  return {
    environmentId: (overrides.environmentId ?? "env-1") as EnvironmentId,
    id,
    title,
    archivedAt: overrides.archivedAt ?? null,
    deletedAt: overrides.deletedAt ?? null,
    source,
  };
}

describe("detectLocalAndroidNotificationTransitions", () => {
  const nowMs = DateTime.toEpochMillis(DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"));

  it("seeds initial environment snapshot without alerting for already-completed threads", () => {
    const tracker = createLocalAndroidNotificationTracker();
    const initial = [
      makeShell({
        id: "thread-old",
        source: {
          status: "completed",
          latestRunId: "run-1" as RunId,
          latestRunCompletedAt: DateTime.makeUnsafe("2026-12-15T00:00:55.000Z"),
        },
      }),
    ];

    const alerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: initial,
      onlyWhenNeeded: false,
      nowMs,
    });

    expect(alerts).toEqual([]);
  });

  it("alerts with assistant reply preview when a working thread completes", () => {
    const tracker = createLocalAndroidNotificationTracker();
    detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "running",
            activeRunId: "run-2" as RunId,
            activityRunStatus: "running",
            latestRunId: "run-2" as RunId,
          },
        }),
      ],
      onlyWhenNeeded: false,
      nowMs,
    });

    const alerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "completed",
            activeRunId: null,
            activityRunStatus: null,
            latestRunId: "run-2" as RunId,
            latestRunCompletedAt: DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"),
            latestVisibleMessage: {
              id: "msg-1" as MessageId,
              role: "assistant",
              text: "**Done!** Built `Code-Chat-2.6.9-arm64.apk` and verified notifications.",
              updatedAt: DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"),
            },
          },
        }),
      ],
      onlyWhenNeeded: false,
      nowMs,
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      kind: "completed",
      title: "Fix Android notifications",
      body: "Done! Built Code-Chat-2.6.9-arm64.apk and verified notifications.",
      threadPath: "/threads/env-1/thread-1",
      threadGroup: "env-1:thread-1",
    });

    // Replaying the same completed snapshot does not double-alert.
    const duplicate = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "completed",
            activeRunId: null,
            activityRunStatus: null,
            latestRunId: "run-2" as RunId,
            latestRunCompletedAt: DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"),
          },
        }),
      ],
      onlyWhenNeeded: false,
      nowMs,
    });
    expect(duplicate).toEqual([]);
  });

  it("suppresses finished turn alerts when onlyWhenNeeded is true, but still alerts approvals and failures", () => {
    const tracker = createLocalAndroidNotificationTracker();
    detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "running",
            activeRunId: "run-3" as RunId,
            latestRunId: "run-3" as RunId,
          },
        }),
      ],
      onlyWhenNeeded: true,
      nowMs,
    });

    // Completion is muted when onlyWhenNeeded is enabled.
    const completedAlerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "completed",
            activeRunId: null,
            latestRunId: "run-3" as RunId,
          },
        }),
      ],
      onlyWhenNeeded: true,
      nowMs,
    });
    expect(completedAlerts).toEqual([]);

    // Pending approval still alerts.
    const approvalAlerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "waiting",
            activeRunId: "run-4" as RunId,
            latestRunId: "run-4" as RunId,
            pendingRuntimeRequest: {
              id: "req-1" as RuntimeRequestId,
              kind: "command",
              createdAt: DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"),
            },
          },
        }),
      ],
      onlyWhenNeeded: true,
      nowMs,
    });
    expect(approvalAlerts).toHaveLength(1);
    expect(approvalAlerts[0]?.kind).toBe("approval");

    // Failure still alerts.
    const failAlerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "failed",
            activeRunId: null,
            latestRunId: "run-4" as RunId,
            lastError: "Provider rate limit exceeded",
            pendingRuntimeRequest: null,
          },
        }),
      ],
      onlyWhenNeeded: true,
      nowMs,
    });
    expect(failAlerts).toHaveLength(1);
    expect(failAlerts[0]).toMatchObject({
      kind: "failed",
      body: "Provider rate limit exceeded",
    });
  });

  it("alerts on user_input questions and skips quiet or user-stopped runs", () => {
    const tracker = createLocalAndroidNotificationTracker();
    detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "running",
            activeRunId: "run-5" as RunId,
            latestRunId: "run-5" as RunId,
          },
        }),
      ],
      onlyWhenNeeded: false,
      nowMs,
    });

    const inputAlerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "waiting",
            activeRunId: "run-5" as RunId,
            latestRunId: "run-5" as RunId,
            pendingRuntimeRequest: {
              id: "req-q1" as RuntimeRequestId,
              kind: "user_input",
              createdAt: DateTime.makeUnsafe("2026-12-15T00:01:00.000Z"),
            },
          },
        }),
      ],
      onlyWhenNeeded: true,
      nowMs,
    });
    expect(inputAlerts[0]?.kind).toBe("user_input");

    // User-stopped run stays quiet.
    const stoppedAlerts = detectLocalAndroidNotificationTransitions({
      tracker,
      shells: [
        makeShell({
          source: {
            status: "completed",
            activeRunId: null,
            latestRunId: "run-5" as RunId,
            latestRunStopRequested: true,
            pendingRuntimeRequest: null,
          },
        }),
      ],
      onlyWhenNeeded: false,
      nowMs,
    });
    expect(stoppedAlerts).toEqual([]);
  });

  it("counts active working threads accurately", () => {
    const shells = [
      makeShell({ id: "t1", source: { status: "running" } }),
      makeShell({ id: "t2", source: { status: "completed" } }),
      makeShell({
        id: "t3",
        archivedAt: "2026-12-15T00:00:00.000Z",
        source: { status: "running" },
      }),
    ];
    expect(countWorkingThreads(shells)).toBe(1);
  });
});

import {
  sortHomeProjectScopes,
  type HomeProjectScope,
} from "@t3tools/client-runtime/state/home-project-scopes";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { PendingNewTask } from "../../state/pending-new-tasks-model";

export function projectPickerScopes(
  scopes: readonly HomeProjectScope[],
  threads: readonly EnvironmentThreadShell[],
  pendingTasks: readonly PendingNewTask[] = [],
) {
  const android = process.env.EXPO_OS === "android";
  const sorted = sortHomeProjectScopes({
    scopes,
    threads,
    pendingTasks: android ? pendingTasks : [],
    projectSortOrder: android ? "last_used" : "updated_at",
  });
  return android ? sorted.filter((scope) => !scope.archived) : pickableProjectGroups(sorted);
}

export {
  buildHomeProjectScopes,
  findHomeProjectScope,
  homeProjectIconFallbacksByKey,
  resolveHomeProjectFilterScope,
  type HomeProjectScope,
  type HomeProjectSortOrder,
} from "@t3tools/client-runtime/state/home-project-scopes";

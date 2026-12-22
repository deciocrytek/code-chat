import { useAtomValue } from "@effect/atom-react";
import type { SidebarProjectGroupingMode } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { useMobileProjectGroupingSettings } from "../../state/project-grouping";
import { environmentProjects } from "../../state/projects";
import { environmentThreadShells } from "../../state/threads";
import { buildHomeProjectScopes, projectPickerScopes } from "./homeThreadList";

type Project = { readonly id: string; readonly environmentId: string };
const projectKey = (environmentId: string, projectId: string) => `${environmentId}\0${projectId}`;

function sameProjectOrder(
  previous: ReadonlyMap<string, number>,
  next: ReadonlyMap<string, number>,
) {
  if (previous.size !== next.size) return false;
  for (const [key, rank] of previous) {
    if (next.get(key) !== rank) return false;
  }
  return true;
}

// Thread shells change on every agent tick, but the project order rarely does.
const sidebarProjectOrderFamily = Atom.family((mode: SidebarProjectGroupingMode) =>
  Atom.make((get) => {
    const scopes = buildHomeProjectScopes({
      projects: get(environmentProjects.projectsAtom),
      environmentId: null,
      projectGroupingMode: mode,
    });
    const order = new Map<string, number>();
    projectPickerScopes(scopes, get(environmentThreadShells.threadShellsAtom)).forEach(
      (scope, index) => {
        for (const ref of scope.projectRefs) {
          order.set(projectKey(ref.environmentId, ref.projectId), index);
        }
      },
    );
    return order;
  }).pipe(Atom.withEquality(sameProjectOrder)),
);

export function useProjectRank() {
  const { sidebarProjectGroupingMode } = useMobileProjectGroupingSettings();
  const order = useAtomValue(sidebarProjectOrderFamily(sidebarProjectGroupingMode));
  return (project: Project) =>
    order.get(projectKey(project.environmentId, project.id)) ?? order.size;
}

export function useProjectsInSidebarOrder<T extends Project>(projects: readonly T[]) {
  const rank = useProjectRank();
  return [...projects].sort((left, right) => rank(left) - rank(right));
}

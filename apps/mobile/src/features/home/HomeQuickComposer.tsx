import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import type { HomeProjectScope } from "./homeThreadList";
import type { OpenThread } from "./HostPressurePill";

export interface HomeQuickComposerProps {
  readonly visible: boolean;
  readonly selectedEnvironmentId: EnvironmentId | null;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly projectScopes: ReadonlyArray<HomeProjectScope>;
  readonly onOpenThread: OpenThread;
  readonly onHeightChange?: (height: number) => void;
}

export function HomeQuickComposer(_props: HomeQuickComposerProps) {
  return null;
}

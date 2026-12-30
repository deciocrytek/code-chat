import type { ThreadRunSummary } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, OrchestrationV2TurnItem } from "@t3tools/contracts";
import { AppBar } from "../../components/ui/AppBar";
import type { AppBarProps } from "../../components/ui/AppBar.types";

export interface ThreadHeaderActivity {
  readonly connected: boolean;
  readonly connectionLabel: string | null;
  readonly run: ThreadRunSummary | null;
  readonly startedAt: string | null;
  readonly lastItem: OrchestrationV2TurnItem | undefined;
  readonly approval: boolean;
  readonly input: boolean;
  readonly plan: boolean;
  readonly compacting: boolean;
}

export interface ThreadAppBarProps extends AppBarProps {
  readonly environmentId: EnvironmentId;
  readonly projectTitle?: string;
  readonly activity?: ThreadHeaderActivity;
}

export const ThreadAppBar: (props: ThreadAppBarProps) => ReturnType<typeof AppBar> = AppBar;

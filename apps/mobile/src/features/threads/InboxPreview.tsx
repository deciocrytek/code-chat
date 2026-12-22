import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { T } from "gt-react-native";
import { useEffect } from "react";
import { Platform } from "react-native";
import { AppText } from "../../components/ui/AppText";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { useComposerDraft } from "../../state/use-composer-drafts";

// Only open conversations receive message bodies. Keep a short preview in memory
// so showing the inbox never opens a subscription for each thread.
const previewAtom = Atom.family((_key: string) =>
  Atom.make<{ runId: string | null; text: string } | null>(null).pipe(Atom.setIdleTTL(900_000)),
);

function excerpt(text: string) {
  return text.slice(0, 160).replace(/\s+/g, " ").trim();
}

export function useInboxPreview(
  thread: EnvironmentThreadShell | null,
  detail: OrchestrationV2ThreadProjection | null,
) {
  const key =
    Platform.OS === "android" && thread ? scopedThreadKey(thread.environmentId, thread.id) : "";
  const setPreview = useAtomSet(previewAtom(key));
  const last = detail?.messages.at(-1);
  const text =
    key &&
    last &&
    last.threadId === thread?.id &&
    !last.streaming &&
    !last.notification &&
    !last.workflowScript &&
    last.role !== "system"
      ? excerpt(last.text)
      : "";
  const runId = last?.runId ?? null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publish completed messages to the inbox cache while the detail subscription is mounted
  useEffect(() => {
    if (text) setPreview({ runId, text });
  }, [text, runId, setPreview]);
}

export function InboxPreview({
  thread,
  fallback,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly fallback: string;
}) {
  const key = scopedThreadKey(thread.environmentId, thread.id);
  const draft = excerpt(useComposerDraft(key).text);
  const preview = useAtomValue(previewAtom(key));
  if (draft)
    return (
      <AppText className="text-primary">
        <T>Draft</T> · {draft}
      </AppText>
    );
  return preview && preview.runId === (thread.latestRun?.runId ?? null) ? preview.text : fallback;
}

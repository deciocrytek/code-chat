import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "@react-navigation/native";
import type {
  ThreadFeedEntry,
  ThreadFeedLatestRun,
} from "@t3tools/client-runtime/work-log/thread-feed";
import { listeningThread, stopListening } from "./conversationListening";
import { useGT } from "gt-react-native";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { appAtomRegistry } from "../../state/atom-registry";
import { alertReadAloudError } from "./ReadAloudButton";
import { readAloudController } from "./playback";
import { useReadAloudSettings } from "./useReadAloudSettings";

export function ConversationReader(props: {
  threadKey: string;
  run: ThreadFeedLatestRun | null;
  feed: readonly ThreadFeedEntry[];
  blocked: boolean;
  draft: boolean;
}) {
  const active = useAtomValue(listeningThread);
  const focused = useIsFocused();
  const settings = useReadAloudSettings();
  const { threadKey, draft } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- A new conversation must not inherit permission to speak.
  useEffect(() => {
    if (focused && active && (active !== threadKey || settings.provider === "off")) stopListening();
  }, [focused, active, threadKey, settings.provider]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Closing the chat releases its listening session, except during draft handoff.
  useEffect(
    () => () => {
      if (!draft && appAtomRegistry.get(listeningThread) === threadKey) stopListening();
    },
    [draft, threadKey],
  );
  if (active !== threadKey || settings.provider === "off") return null;
  return <ActiveReader {...props} blocked={props.blocked || !focused} />;
}

function ActiveReader(props: {
  threadKey: string;
  run: ThreadFeedLatestRun | null;
  feed: readonly ThreadFeedEntry[];
  blocked: boolean;
}) {
  const gt = useGT();
  const settings = useReadAloudSettings();
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  const { run, threadKey, blocked } = props;
  const lastRead = useRef<string | null>(null);
  const entry =
    run?.status === "completed" && run.completedAt
      ? props.feed.findLast(
          (item) =>
            item.type === "message" &&
            item.message.role === "assistant" &&
            item.message.runId === run.runId,
        )
      : undefined;
  const reply = entry?.type === "message" && !entry.message.streaming ? entry.message : null;
  const id = reply ? `${threadKey}:${reply.id}` : null;
  const text = reply?.text;
  const failureTitle = gt`Could not read aloud`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Feed completion drives speech, independently of virtualized row mounts.
  useEffect(() => {
    if (blocked || !id || !text?.trim() || lastRead.current === id) return;
    if (state.id === id && state.status !== "error") {
      lastRead.current = id;
      return;
    }
    if (state.status !== "idle" && state.status !== "error") return;
    lastRead.current = id;
    void readAloudController.start(id, text, settings).then(() => {
      alertReadAloudError(id, failureTitle);
    });
  }, [blocked, id, text, state, settings, failureTitle]);

  return null;
}

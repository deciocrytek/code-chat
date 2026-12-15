import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { makeMutable, measure, type AnimatedRef } from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

// Android send motion, shared-element style: the composer text launches immediately as a
// wide colored pill directly over the editor, then smoothly glides upward and narrows into
// the real bubble—tracking its live position across both existing chats and brand-new threads.

export type GhostRect = { x: number; y: number; width: number; height: number };

type BubbleRef = AnimatedRef<any>;

export type SendGhost = {
  readonly id: number;
  readonly environmentId: string;
  readonly threadKey: string;
  readonly isDraft: boolean;
  readonly text: string;
  readonly launchedAt: number;
  readonly claimedBy: string | null;
  readonly target: BubbleRef | null;
};

const enabled = Platform.OS === "android";
// A ghost nobody claims (send rejected, attachment-only turn) gives up after this.
const CLAIM_WINDOW_MS = 4_000;

/** Composer text rect in window coordinates, measured on the UI thread at launch. */
export const ghostFrom = makeMutable<GhostRect | null>(null);
/** 0 → 1 over the flight. The real bubble reveals cleanly right as the ghost arrives. */
export const ghostProgress = makeMutable(0);
export const GHOST_HANDOFF_START = 0.94;

let current: SendGhost | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: SendGhost | null) {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSendGhost(): SendGhost | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

function normalize(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

export function launchSendGhost(input: {
  readonly environmentId: string;
  readonly threadKey: string;
  readonly isDraft: boolean;
  readonly text: string;
  readonly editor: AnimatedRef<any>;
}): number | null {
  if (!enabled || normalize(input.text).length === 0) return null;
  const id = nextId++;
  ghostProgress.set(0);
  ghostFrom.set(null);
  const { editor } = input;
  scheduleOnUI(() => {
    "worklet";
    const frame = measure(editor);
    ghostFrom.set(
      frame && frame.width > 0
        ? { x: frame.pageX, y: frame.pageY, width: frame.width, height: frame.height }
        : null,
    );
  });
  emit({
    id,
    environmentId: input.environmentId,
    threadKey: input.threadKey,
    isDraft: input.isDraft,
    text: input.text,
    launchedAt: Date.now(),
    claimedBy: null,
    target: null,
  });
  return id;
}

export function cancelSendGhost(id: number | null) {
  if (id !== null && current?.id === id) emit(null);
}

export function finishSendGhost(id: number) {
  if (current?.id === id) emit(null);
}

/** True when this fresh user bubble is the destination of the in-flight ghost. */
export function ghostTargets(
  ghost: SendGhost | null,
  environmentId: string,
  threadKey: string,
  messageId: string,
  text: string,
): boolean {
  if (!ghost) return false;
  if (ghost.claimedBy !== null) return ghost.claimedBy === messageId;
  const sameDestination = ghost.isDraft
    ? ghost.environmentId === environmentId
    : ghost.threadKey === threadKey;
  if (!sameDestination) return false;
  return (
    Date.now() - ghost.launchedAt < CLAIM_WINDOW_MS && normalize(ghost.text) === normalize(text)
  );
}

export function claimSendGhost(
  environmentId: string,
  threadKey: string,
  messageId: string,
  text: string,
  target: BubbleRef,
) {
  const ghost = current;
  if (!ghost || ghost.claimedBy !== null) return;
  if (!ghostTargets(ghost, environmentId, threadKey, messageId, text)) return;
  emit({ ...ghost, claimedBy: messageId, target });
}

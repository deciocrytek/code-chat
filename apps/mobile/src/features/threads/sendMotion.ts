import { requireOptionalNativeModule } from "expo";
import { Platform, processColor } from "react-native";

// Android send motion: the composer text lifts off as a pill and glides into the new user bubble.
// The flight is drawn and animated natively (T3SendGhost.kt); React only tags the destination
// bubble with a nativeID. Nothing here is React state, so a send re-renders no feed rows.

type SendGhost = {
  readonly id: number;
  readonly environmentId: string;
  readonly threadKey: string;
  readonly isDraft: boolean;
  readonly text: string;
  readonly launchedAt: number;
  claimedBy: string | null;
};

export type SendGhostStyle = {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontFamily: string | undefined;
  readonly bubbleStartColor: string;
  readonly bubbleColor: string;
  readonly composerTextColor: string;
  readonly bubbleTextColor: string;
};

interface SendGhostNative {
  launchSendGhost(spec: Record<string, unknown>): Promise<boolean>;
  cancelSendGhost(id: number): Promise<void>;
  addListener(
    eventName: "onSendGhostFinished",
    listener: (event: { readonly id: number }) => void,
  ): { remove(): void };
}

// A ghost nobody claims (send rejected, attachment-only turn) gives up after this.
const CLAIM_WINDOW_MS = 4_000;

let native: SendGhostNative | null | undefined;
let current: SendGhost | null = null;
let nextId = 1;

function getNative(): SendGhostNative | null {
  if (native !== undefined) return native;
  native = null;
  if (Platform.OS !== "android") return native;
  try {
    const module = requireOptionalNativeModule<Partial<SendGhostNative>>("T3NativeControls");
    if (typeof module?.launchSendGhost === "function") {
      native = module as SendGhostNative;
      native.addListener("onSendGhostFinished", ({ id }) => {
        if (current?.id === id) current = null;
      });
    }
  } catch {
    native = null;
  }
  return native;
}

function normalize(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function color(value: string): number {
  const processed = processColor(value);
  return typeof processed === "number" ? processed : 0;
}

export function sendGhostEditorNativeId(draftKey: string) {
  return `t3-send-ghost-editor:${draftKey}`;
}

function targetNativeId(id: number) {
  return `t3-send-ghost-target:${id}`;
}

export function launchSendGhost(input: {
  readonly environmentId: string;
  readonly threadKey: string;
  readonly isDraft: boolean;
  readonly text: string;
  readonly editorNativeId: string;
  readonly style: SendGhostStyle;
}): number | null {
  const module = getNative();
  if (!module || normalize(input.text).length === 0) return null;
  const id = nextId++;
  current = {
    id,
    environmentId: input.environmentId,
    threadKey: input.threadKey,
    isDraft: input.isDraft,
    text: input.text,
    launchedAt: Date.now(),
    claimedBy: null,
  };
  const { style } = input;
  module
    .launchSendGhost({
      id,
      editorNativeId: input.editorNativeId,
      targetNativeId: targetNativeId(id),
      text: input.text,
      isDraft: input.isDraft,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      fontFamily: style.fontFamily,
      bubbleStartColor: color(style.bubbleStartColor),
      bubbleColor: color(style.bubbleColor),
      composerTextColor: color(style.composerTextColor),
      bubbleTextColor: color(style.bubbleTextColor),
    })
    .then(
      (started) => {
        if (!started && current?.id === id) current = null;
      },
      () => {
        if (current?.id === id) current = null;
      },
    );
  return id;
}

export function cancelSendGhost(id: number | null) {
  if (id === null || current?.id !== id) return;
  current = null;
  void getNative()?.cancelSendGhost(id);
}

/**
 * The nativeID that makes this user bubble the in-flight ghost's destination, if it is one.
 * Read at render, not subscribed: only a bubble that mounts during a flight can be its target.
 */
export function sendGhostTargetNativeId(
  eligible: boolean,
  environmentId: string,
  threadKey: string,
  messageId: string,
  text: string,
): string | undefined {
  const ghost = current;
  if (!ghost) return undefined;
  if (ghost.claimedBy !== null) {
    return ghost.claimedBy === messageId ? targetNativeId(ghost.id) : undefined;
  }
  if (!eligible) return undefined;
  const sameDestination = ghost.isDraft
    ? ghost.environmentId === environmentId
    : ghost.threadKey === threadKey;
  if (!sameDestination || Date.now() - ghost.launchedAt >= CLAIM_WINDOW_MS) return undefined;
  if (normalize(ghost.text) !== normalize(text)) return undefined;
  return targetNativeId(ghost.id);
}

/** Pins the flight to the first bubble that matched, so a twin bubble cannot also claim it. */
export function claimSendGhost(nativeId: string, messageId: string) {
  if (current && current.claimedBy === null && targetNativeId(current.id) === nativeId) {
    current.claimedBy = messageId;
  }
}

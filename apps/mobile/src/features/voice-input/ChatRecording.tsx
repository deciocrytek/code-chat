import { useAtomValue } from "@effect/atom-react";
import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { requireOptionalNativeModule } from "expo";
import { getMessages, msg, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { createComposerFileAttachment } from "../../lib/composerImages";
import { appAtomRegistry } from "../../state/atom-registry";
import {
  appendComposerDraftAttachments,
  flushComposerDrafts,
  getComposerDraftSnapshot,
  waitForComposerDraftsLoaded,
} from "../../state/use-composer-drafts";
import { createVoiceRecordingPermission } from "./voiceRecordingPermission";

type Finished = { draftKey: string; name: string; uri: string; sizeBytes: number };
type Recording = { draftKey: string; startedAt: number };
interface Recorder {
  chatRecordingState(): Promise<Recording | Finished | null>;
  startChatRecording(key: string, title: string, stop: string): Promise<void>;
  stopChatRecording(): Promise<void>;
  consumeChatRecording(name: string): Promise<void>;
  addListener(event: "onChatRecordingChanged", listener: () => void): { remove(): void };
}

const native =
  Platform.OS === "android" ? requireOptionalNativeModule<Recorder>("T3NativeControls") : null;
const session = Atom.make<Recording | Finished | { draftKey: string; starting: true } | null>(
  null,
).pipe(Atom.keepAlive);
let importing = false;

async function attach(file: Finished) {
  if (!native || importing) return;
  importing = true;
  try {
    await waitForComposerDraftsLoaded();
    const { draftKey, name } = file;
    if (!getComposerDraftSnapshot(draftKey).attachments.some((item) => item.name === name)) {
      const attachment = await createComposerFileAttachment({
        ...file,
        mimeType: "audio/mp4",
        maxBytes: PROVIDER_SEND_TURN_MAX_FILE_BYTES,
      });
      if (appendComposerDraftAttachments(draftKey, [attachment])) {
        const m = await getMessages();
        throw new Error(
          m(
            msg`You can attach up to ${{ max: PROVIDER_SEND_TURN_MAX_ATTACHMENTS }} attachments per message.`,
          ),
        );
      }
    }
    await flushComposerDrafts();
    await native.consumeChatRecording(name);
  } catch (error) {
    const m = await getMessages();
    Dialog.alert(
      m(msg("Could not attach file")),
      error instanceof Error ? error.message : undefined,
      [
        {
          text: m(msg("Discard")),
          style: "destructive",
          onPress: () => void native.consumeChatRecording(file.name),
        },
        {
          text: m(msg("Share")),
          onPress: () =>
            void import("expo-sharing").then(({ shareAsync }) =>
              shareAsync(file.uri, { mimeType: "audio/mp4" }),
            ),
        },
        { text: m(msg("Retry")), onPress: () => void attach(file) },
      ],
    );
  } finally {
    importing = false;
  }
}

// A notification can stop the service even after Android has destroyed the original window.
export function useChatRecordingEvents() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- restore the native recorder and collect files stopped outside the app
  useEffect(() => {
    if (!native?.chatRecordingState) return;
    const refresh = async (changed: boolean) => {
      const next = await native.chatRecordingState();
      const previous = appAtomRegistry.get(session);
      if (!changed && previous && "starting" in previous && !next) return;
      appAtomRegistry.set(session, next);
      if (next && "uri" in next && AppState.currentState === "active") void attach(next);
      if (changed && !next && previous && !("uri" in previous)) {
        const m = await getMessages();
        Dialog.alert(
          m(
            "startedAt" in previous
              ? msg("Could not finish voice recording.")
              : msg("Could not start voice recording."),
          ),
        );
      }
    };
    const listener = native.addListener("onChatRecordingChanged", () => void refresh(true));
    const resume = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh(false);
    });
    void refresh(false);
    return () => {
      listener.remove();
      resume.remove();
    };
  }, []);
}

export function useChatRecordingBusy(key: string) {
  return useAtomValue(session)?.draftKey === key;
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- only the active recorder's clock ticks
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <AppText className="text-sm font-t3-medium tabular-nums text-danger-foreground">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </AppText>
  );
}

async function startRecording(recorder: Recorder, draftKey: string, gt: ReturnType<typeof useGT>) {
  appAtomRegistry.set(session, { draftKey, starting: true });
  const permission = createVoiceRecordingPermission(() => {});
  try {
    const result = await permission.requestPermission();
    if (!result.granted) {
      appAtomRegistry.set(session, null);
      Dialog.alert(gt`Allow microphone access`, undefined, [
        { text: gt`Cancel`, style: "cancel" },
        { text: gt`Open Settings`, onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    await recorder.startChatRecording(draftKey, gt`Recording`, gt`Stop`);
  } catch {
    appAtomRegistry.set(session, null);
    Dialog.alert(gt`Could not start voice recording.`);
  } finally {
    permission.dispose();
  }
}

export function ChatRecordingButton(props: {
  draftKey: string;
  disabled: boolean;
  supportsFiles: boolean;
  existingCount: number;
}) {
  const gt = useGT();
  const current = useAtomValue(session);
  if (!native || (current && current.draftKey !== props.draftKey)) return null;
  const recording = current && "startedAt" in current;
  const starting = current && "starting" in current;
  const press = async () => {
    if (appAtomRegistry.get(session) !== current) return;
    if (current && "uri" in current) return attach(current);
    if (recording) return native.stopChatRecording();
    if (!props.supportsFiles) {
      Dialog.alert(gt`Could not attach file`, gt`This server does not support file attachments.`);
      return;
    }
    if (props.existingCount >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS) {
      Dialog.alert(
        gt`You can attach up to ${{ max: PROVIDER_SEND_TURN_MAX_ATTACHMENTS }} attachments per message.`,
      );
      return;
    }
    return startRecording(native, props.draftKey, gt);
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        recording ? gt`Stop recording` : current && "uri" in current ? gt`Retry` : gt`Record audio`
      }
      disabled={!!starting || (!current && props.disabled)}
      onPress={() => void press()}
      className="h-[44px] min-w-[44px] flex-row items-center justify-center gap-2 rounded-full active:opacity-65"
    >
      {recording ? <Elapsed startedAt={current.startedAt} /> : null}
      {starting ? (
        <AppActivityIndicator size="small" />
      ) : (
        <SymbolView
          name={recording ? "stop.fill" : current ? "arrow.clockwise" : "mic"}
          size={22}
          tintColorClassName={recording ? "accent-danger-foreground" : "accent-foreground"}
          type="monochrome"
        />
      )}
    </Pressable>
  );
}

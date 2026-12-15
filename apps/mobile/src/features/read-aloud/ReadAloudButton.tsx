import { useEffect, useSyncExternalStore } from "react";
import { useGT } from "gt-react-native";
import { Platform, Pressable } from "react-native";
import Animated from "react-native-reanimated";
import { useAndroidPressMotion } from "../../components/ui/androidPressMotion";
import { SymbolView } from "../../components/ui/AppSymbol";
import * as Dialog from "../../components/ui/Dialog";
import { readAloudButtonAction, type ReadAloudHighlight } from "@t3tools/client-runtime/read-aloud";
import { readAloudController, warmReadAloud } from "./playback";
import { stopListening, useConversationListening } from "./conversationListening";
import { useReadAloudSettings } from "./useReadAloudSettings";

/**
 * The block and word being read in message `id` (the button's id), as markdown ranges of the
 * text that message renders plus text cues, or null while another message or none is read.
 */
export function useReadAloudHighlight(id: string): ReadAloudHighlight | null {
  return useSyncExternalStore(readAloudController.subscribeHighlight, () => {
    const highlight = readAloudController.getHighlight();
    return highlight?.id === id ? highlight : null;
  });
}

/** Shows `title` and the error when reading message `id` failed. */
export function alertReadAloudError(id: string, title: string) {
  const result = readAloudController.getSnapshot();
  if (result.id === id && result.status === "error") Dialog.alert(title, result.error);
}

export function ReadAloudButton({
  id,
  text,
  buttonSize,
  iconSize,
}: {
  id: string;
  text: string;
  buttonSize: number;
  iconSize: number;
}) {
  const settings = useReadAloudSettings();
  // Other answers should not re-render when this player starts, pauses, or finishes.
  const action = useSyncExternalStore(readAloudController.subscribe, () =>
    readAloudButtonAction(readAloudController.getSnapshot(), id),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loading the environment's local model while replies are on screen hides its startup from the first click.
  useEffect(() => warmReadAloud(settings), [settings]);
  const gt = useGT();
  const pressMotion = useAndroidPressMotion(0.84);
  if (settings.provider === "off") return null;
  const reading = action !== "read";
  const label =
    action === "cancel"
      ? gt`Cancel speech generation`
      : action === "stop"
        ? gt`Stop reading`
        : action === "resume"
          ? gt`Resume reading`
          : gt`Read aloud`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: reading }}
      android_ripple={
        Platform.OS === "android"
          ? { borderless: true, radius: Math.round(buttonSize / 2) }
          : undefined
      }
      className="items-center justify-center"
      style={{ width: buttonSize, height: buttonSize }}
      onPressIn={pressMotion.onPressIn}
      onPressOut={pressMotion.onPressOut}
      onPress={async () => {
        pressMotion.pulse();
        if (Platform.OS === "android" && (action === "stop" || action === "cancel")) {
          stopListening();
          return;
        }
        await readAloudController.toggle(id, text, settings);
        alertReadAloudError(id, gt`Could not read aloud`);
      }}
    >
      {/* The same speaker as web; the player above the composer shows what is being read. */}
      <Animated.View style={pressMotion.animatedStyle}>
        <SymbolView
          name={
            Platform.OS !== "android" || !reading
              ? "speaker.wave.2"
              : action === "resume"
                ? "play.fill"
                : "stop.fill"
          }
          size={iconSize}
          tintColorClassName={reading ? "accent-foreground" : "accent-foreground-secondary"}
        />
      </Animated.View>
    </Pressable>
  );
}

// Auto-read belongs to the newest answer. Earlier speakers always play just their own reply.
export function ListenForRepliesButton(props: {
  threadKey: string;
  buttonSize: number;
  iconSize: number;
}) {
  const gt = useGT();
  const listening = useConversationListening(props.threadKey);
  const pressMotion = useAndroidPressMotion(0.84);
  if (!listening) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        listening.active ? gt`Stop reading` : gt`Read the latest answer and new replies aloud`
      }
      accessibilityHint={listening.active ? gt`Reading new replies aloud` : undefined}
      accessibilityState={{ selected: listening.active }}
      android_ripple={
        Platform.OS === "android"
          ? { borderless: true, radius: Math.round(props.buttonSize / 2) }
          : undefined
      }
      className={
        listening.active
          ? "items-center justify-center rounded-full bg-foreground"
          : "items-center justify-center rounded-full"
      }
      style={{ width: props.buttonSize, height: props.buttonSize }}
      onPressIn={pressMotion.onPressIn}
      onPressOut={pressMotion.onPressOut}
      onPress={() => {
        pressMotion.pulse();
        listening.toggle();
      }}
    >
      <Animated.View style={pressMotion.animatedStyle}>
        <SymbolView
          name="headphones"
          size={props.iconSize}
          tintColorClassName={listening.active ? "accent-screen" : "accent-foreground-secondary"}
        />
      </Animated.View>
    </Pressable>
  );
}

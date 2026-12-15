import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { appAtomRegistry } from "../../state/atom-registry";
import { readAloudController } from "./playback";
import { useReadAloudSettings } from "./useReadAloudSettings";

// The draft and saved thread have separate screens but share the same environment and thread id.
export const listeningThread = Atom.make<string | null>(null).pipe(Atom.keepAlive);

export function stopListening() {
  appAtomRegistry.set(listeningThread, null);
  readAloudController.stop();
}

export function useConversationListening(threadKey: string) {
  const active = useAtomValue(listeningThread);
  const settings = useReadAloudSettings();
  if (settings.provider === "off") return null;
  return {
    active: active === threadKey,
    toggle: () => {
      if (active === threadKey) stopListening();
      else appAtomRegistry.set(listeningThread, threadKey);
    },
  };
}

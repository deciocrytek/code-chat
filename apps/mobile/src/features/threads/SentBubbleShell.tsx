import { useLayoutEffect, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { claimSendGhost, sendGhostTargetNativeId } from "./sendMotion";

/**
 * The user bubble. When it mounts as the in-flight send ghost's destination it carries the
 * nativeID the native flight looks for; the flight hides it and reveals it as the ghost lands.
 */
export function SentBubbleShell(props: {
  readonly eligible: boolean;
  readonly environmentId: string;
  readonly threadKey: string;
  readonly messageId: string;
  readonly text: string;
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly children?: ReactNode;
}) {
  const { messageId } = props;
  const ghostNativeId = sendGhostTargetNativeId(
    props.eligible,
    props.environmentId,
    props.threadKey,
    messageId,
    props.text,
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Pins the native send flight to this bubble once it has mounted.
  useLayoutEffect(() => {
    if (ghostNativeId) claimSendGhost(ghostNativeId, messageId);
  }, [ghostNativeId, messageId]);

  return (
    <View nativeID={ghostNativeId} className={props.className} style={props.style}>
      {props.children}
    </View>
  );
}

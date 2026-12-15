import { useEffect, useLayoutEffect, type ReactNode } from "react";
import {
  Platform,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  measure,
  ReduceMotion,
  runOnJS,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnUI } from "react-native-worklets";
import { resolveNativeMarkdownTypography } from "../../lib/appearancePreferences";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import {
  claimSendGhost,
  finishSendGhost,
  GHOST_HANDOFF_START,
  ghostFrom,
  ghostProgress,
  ghostTargets,
  useSendGhost,
  type SendGhost,
} from "./sendMotion";

// Matches the user bubble: px-3.5 / pt-2.5 pb-2.5, rounded-[23px], 85% column width.
const PAD_X = 14;
const PAD_Y = 10;
const RADIUS = 23;
const CHAT_FLIGHT_MS = 300;
const DRAFT_FLIGHT_MS = 360;
// The feed's right edge for user bubbles, and how far above the composer a reply bubble lands.
const FEED_RIGHT_INSET = 18;
const ESTIMATED_RISE = 88;
// Balanced ease-out: smooth visible motion right out of the composer with silky zero-bounce landing.
const ease = Easing.bezierFn(0.22, 0.72, 0.24, 1);

function lerp(a: number, b: number, t: number) {
  "worklet";
  return a + (b - a) * t;
}

export function SendGhostOverlay() {
  const ghost = useSendGhost();
  if (Platform.OS !== "android" || !ghost) return null;
  return <GhostFlight key={ghost.id} ghost={ghost} />;
}

function finishSoon(id: number) {
  // Keep the ghost one frame past handoff so the swap into the real bubble never flickers.
  setTimeout(() => finishSendGhost(id), 24);
}

function GhostFlight({ ghost }: { ghost: SendGhost }) {
  const insets = useSafeAreaInsets();
  const { appearance, fontFamilies, themeVariables: theme } = useAppearancePreferences();
  const typography = resolveNativeMarkdownTypography(appearance.baseFontSize);
  const fontSize = typography.fontSize;
  const lineHeight = Math.round(fontSize * 1.56);
  const bubbleColor = theme["--color-user-bubble"];
  const bubbleStart = themeColorWithAlpha(bubbleColor, 0.94);
  const bubbleText = theme["--color-user-bubble-foreground"];
  const composerText = theme["--color-foreground"];
  const { width: windowWidth } = useWindowDimensions();
  const maxTextWidth = Math.max(80, Math.round(windowWidth * 0.85 - 2 * PAD_X - 16));
  const draftLandingY = insets.top + 78;

  const container = useAnimatedRef<Animated.View>();
  const containerOrigin = useSharedValue({ x: 0, y: 0, width: windowWidth });
  const textSize = useSharedValue({ width: 0, height: 0 });
  const lastEnd = useSharedValue<{ x: number; y: number; w: number; h: number } | null>(null);
  const target = ghost.target;
  const id = ghost.id;
  const isDraft = ghost.isDraft;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Kick off the UI-thread Reanimated flight timing when this ghost mounts.
  useEffect(() => {
    ghostProgress.set(
      withTiming(
        1,
        {
          duration: isDraft ? DRAFT_FLIGHT_MS : CHAT_FLIGHT_MS,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.System,
        },
        (finished) => {
          "worklet";
          if (finished) runOnJS(finishSoon)(id);
        },
      ),
    );
  }, [id, isDraft]);

  const flight = useAnimatedStyle(() => {
    const from = ghostFrom.get();
    const text = textSize.get();
    if (!from || text.width === 0) return { opacity: 0 };
    const t = ghostProgress.get();
    const p = ease(t);
    const origin = containerOrigin.get();
    const ox = origin.x;
    const oy = origin.y;
    const hostW = origin.width > 0 ? origin.width : windowWidth;

    const compactW = text.width + 2 * PAD_X;
    const compactH = text.height + 2 * PAD_Y;
    const startX = from.x - PAD_X - ox;
    const startY = from.y + (from.height - text.height) / 2 - PAD_Y - oy;

    // Fallback target until the real optimistic bubble mounts and claims this flight.
    let endW = compactW;
    let endH = compactH;
    let endX = hostW - FEED_RIGHT_INSET - compactW;
    let endY = isDraft ? draftLandingY - oy : startY - ESTIMATED_RISE;
    const frame = target ? measure(target) : null;
    if (frame && frame.width > 0) {
      endX = frame.pageX - ox;
      endY = frame.pageY - oy;
      endW = frame.width;
      endH = frame.height;
      lastEnd.set({ x: endX, y: endY, w: endW, h: endH });
    } else {
      const last = lastEnd.get();
      if (last) {
        endX = last.x;
        endY = last.y;
        endW = last.w;
        endH = last.h;
      }
    }

    // Start as a wide colored pill stretching from the typed text's exact left edge to the
    // right edge of the destination bubble, then contract smoothly from the left as it rises.
    const startW = Math.max(compactW, endX + endW - startX);
    const currentX = lerp(startX, endX, p);
    const currentY = lerp(startY, endY, p);
    const currentW = lerp(startW, endW, p);
    const currentH = lerp(compactH, endH, p);

    return {
      opacity: t >= 0.99 ? 0 : 1,
      width: currentW,
      height: currentH,
      backgroundColor: interpolateColor(p, [0, 0.16], [bubbleStart, bubbleColor]),
      transform: [{ translateX: currentX }, { translateY: currentY }],
    };
  });

  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(ease(ghostProgress.get()), [0, 0.25], [composerText, bubbleText]),
  }));

  return (
    <Animated.View
      ref={container}
      pointerEvents="none"
      onLayout={() => {
        scheduleOnUI(() => {
          "worklet";
          const frame = measure(container);
          if (frame && frame.width > 0) {
            containerOrigin.set({ x: frame.pageX, y: frame.pageY, width: frame.width });
          }
        });
      }}
      style={[StyleSheet.absoluteFill, { zIndex: 999, elevation: 24 }]}
    >
      <Animated.View
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            borderRadius: RADIUS,
            borderCurve: "continuous",
            overflow: "hidden",
          },
          flight,
        ]}
      >
        <Animated.Text
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            textSize.set({ width, height });
          }}
          style={[
            {
              position: "absolute",
              left: PAD_X,
              top: PAD_Y,
              maxWidth: maxTextWidth,
              fontSize,
              lineHeight,
              fontFamily: fontFamilies.regular,
            },
            textStyle,
          ]}
        >
          {ghost.text.trim()}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The user bubble. While it is the in-flight ghost's destination it stays invisible (but laid
 * out, so the ghost can measure it) and appears cleanly underneath right as the ghost arrives.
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
  const ref = useAnimatedRef<Animated.View>();
  const ghost = useSendGhost();
  // Once claimed, stay the target until the flight finishes.
  const targeted =
    (ghost !== null && ghost.claimedBy === props.messageId) ||
    (props.eligible &&
      ghostTargets(ghost, props.environmentId, props.threadKey, props.messageId, props.text));
  const unclaimed = targeted && ghost?.claimedBy === null;
  const { environmentId, threadKey, messageId, text } = props;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Register this native bubble host ref with the UI-thread ghost tracker on mount.
  useLayoutEffect(() => {
    if (unclaimed) claimSendGhost(environmentId, threadKey, messageId, text, ref);
  }, [unclaimed, environmentId, threadKey, messageId, text, ref]);

  const visibility = useAnimatedStyle(
    () => ({ opacity: targeted && ghostProgress.get() < GHOST_HANDOFF_START ? 0 : 1 }),
    [targeted],
  );

  return (
    <Animated.View ref={ref} className={props.className} style={[props.style, visibility]}>
      {props.children}
    </Animated.View>
  );
}

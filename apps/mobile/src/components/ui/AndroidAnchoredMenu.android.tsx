import type { MenuAction, MenuComponentProps } from "@react-native-menu/menu";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { use, useCallback, useEffect, useRef, useState } from "react";
import type {
  AccessibilityProps,
  PressableProps,
  StyleProp,
  ViewInstance,
  ViewStyle,
} from "react-native";
import { Modal, Pressable, ScrollView, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { KeyboardController, useKeyboardState } from "react-native-keyboard-controller";

import { useHardwareBack } from "../../lib/backHandler";
import {
  deriveMenuHorizontalPlacement,
  deriveMenuVerticalPlacement,
} from "../../lib/menu-placement";
import { WindowHingeContext } from "../../native/window-hinge-context";
import { ANDROID_PRESS_SPRING, useAndroidPressMotion } from "./androidPressMotion";
import { AppText } from "./AppText";
import { SymbolView, isAppSymbolName } from "./AppSymbol.android";
import { OverlayPortal } from "./OverlayPortal";
import { useAndroidControlSizing } from "./useAndroidControlSizing";

const SCREEN_MARGIN = 12;
const ANCHOR_GAP = 6;
const MENU_OPEN_SPRING = {
  damping: 22,
  stiffness: 460,
  mass: 0.72,
  reduceMotion: ReduceMotion.System,
} as const;
const MENU_CLOSE_MS = 120;
const ROW_CLICK_PULSE_MS = 95;

// Freeze both snapshots at opening so keyboard and screen reflows cannot flip menu direction.
type AnchorSnapshot = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly keyboardWasVisible: boolean;
};

type OverlayFrame = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type AndroidAnchoredMenuProps = {
  readonly actions: readonly MenuAction[];
  readonly title?: string;
  readonly onPressAction?: MenuComponentProps["onPressAction"];
  readonly accessibilityLabel?: AccessibilityProps["accessibilityLabel"];
  readonly accessibilityHint?: AccessibilityProps["accessibilityHint"];
  readonly accessibilityState?: AccessibilityProps["accessibilityState"];
  readonly hitSlop?: PressableProps["hitSlop"];
  readonly className?: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode | ((open: () => void) => ReactNode);
};

type TriggerAccessibilityProps = {
  readonly accessible?: boolean;
  readonly accessibilityRole?: AccessibilityProps["accessibilityRole"];
  readonly accessibilityLabel?: AccessibilityProps["accessibilityLabel"];
  readonly accessibilityHint?: AccessibilityProps["accessibilityHint"];
  readonly accessibilityState?: AccessibilityProps["accessibilityState"];
  readonly importantForAccessibility?: AccessibilityProps["importantForAccessibility"];
  readonly hitSlop?: PressableProps["hitSlop"];
  readonly disabled?: boolean;
  readonly children?: ReactNode;
};

function stripTriggerAccessibility(node: ReactNode, depth = 0): ReactNode {
  if (depth >= 3) return node;
  if (Array.isArray(node)) {
    let changed = false;
    const next = node.map((child) => {
      const stripped = stripTriggerAccessibility(child, depth);
      if (stripped !== child) changed = true;
      return stripped;
    });
    return changed ? next : node;
  }
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<TriggerAccessibilityProps>;
  const { accessibilityRole, accessibilityLabel, accessibilityHint, accessibilityState } =
    element.props;
  if (
    accessibilityRole !== undefined ||
    accessibilityLabel !== undefined ||
    accessibilityHint !== undefined ||
    accessibilityState !== undefined
  ) {
    return cloneElement(element, {
      accessible: false,
      accessibilityRole: undefined,
      accessibilityLabel: undefined,
      accessibilityHint: undefined,
      accessibilityState: undefined,
      importantForAccessibility: "no-hide-descendants",
    });
  }
  if (element.props.children !== undefined) {
    const nextChild = stripTriggerAccessibility(element.props.children, depth + 1);
    if (nextChild !== element.props.children) {
      return cloneElement(element, undefined, nextChild);
    }
  }
  return node;
}

function extractTriggerAccessibility(
  node: ReactNode,
  depth = 0,
  acc: {
    accessibilityLabel?: AccessibilityProps["accessibilityLabel"];
    accessibilityHint?: AccessibilityProps["accessibilityHint"];
    accessibilityState?: AccessibilityProps["accessibilityState"];
    hitSlop?: PressableProps["hitSlop"];
  } = {},
): TriggerAccessibilityProps {
  if (depth >= 3) return acc;
  if (Array.isArray(node)) {
    for (const child of node) {
      extractTriggerAccessibility(child, depth, acc);
    }
    return acc;
  }
  if (!isValidElement(node)) return acc;
  const element = node as ReactElement<TriggerAccessibilityProps>;
  const { accessibilityLabel, accessibilityHint, accessibilityState, hitSlop, disabled } =
    element.props;
  if (acc.accessibilityLabel === undefined && accessibilityLabel !== undefined) {
    acc.accessibilityLabel = accessibilityLabel;
  }
  if (acc.accessibilityHint === undefined && accessibilityHint !== undefined) {
    acc.accessibilityHint = accessibilityHint;
  }
  if (acc.accessibilityState === undefined) {
    const nextState = accessibilityState ?? (disabled !== undefined ? { disabled } : undefined);
    if (nextState !== undefined) acc.accessibilityState = nextState;
  }
  if (acc.hitSlop === undefined && hitSlop !== undefined) {
    acc.hitSlop = hitSlop;
  }
  if (
    acc.accessibilityLabel !== undefined &&
    acc.accessibilityHint !== undefined &&
    acc.accessibilityState !== undefined &&
    acc.hitSlop !== undefined
  ) {
    return acc;
  }
  if (element.props.children !== undefined) {
    extractTriggerAccessibility(element.props.children, depth + 1, acc);
  }
  return acc;
}

export function AndroidAnchoredMenu(props: AndroidAnchoredMenuProps) {
  const [anchor, setAnchor] = useState<AnchorSnapshot | null>(null);
  // State, not a ref: `open` reaches render-prop children, and the compiler
  // bails out of the whole component when a ref might be read during render.
  const [anchorNode, setAnchorNode] = useState<ViewInstance | null>(null);
  const triggerMotion = useAndroidPressMotion(0.93);
  const open = () => {
    anchorNode?.measureInWindow((x, y, width, height) => {
      if (width && height) {
        setAnchor({ x, y, width, height, keyboardWasVisible: KeyboardController.isVisible() });
      }
    });
  };
  const triggerAccessibility =
    typeof props.children === "function" ? {} : extractTriggerAccessibility(props.children);
  const triggerLabel =
    props.accessibilityLabel ?? triggerAccessibility.accessibilityLabel ?? props.title;
  const triggerHint = props.accessibilityHint ?? triggerAccessibility.accessibilityHint;
  const triggerState = props.accessibilityState ?? triggerAccessibility.accessibilityState;
  const triggerHitSlop = props.hitSlop ?? triggerAccessibility.hitSlop;

  return (
    <>
      {typeof props.children === "function" ? (
        <View
          ref={setAnchorNode}
          collapsable={false}
          className={props.className}
          style={props.style}
        >
          {props.children(open)}
        </View>
      ) : (
        <Pressable
          ref={setAnchorNode}
          accessibilityRole="button"
          accessibilityLabel={triggerLabel}
          accessibilityHint={triggerHint}
          accessibilityState={{ ...triggerState, expanded: anchor !== null }}
          disabled={triggerState?.disabled}
          android_ripple={{ foreground: true }}
          hitSlop={triggerHitSlop}
          className={props.className}
          collapsable={false}
          style={props.style}
          onPressIn={triggerMotion.onPressIn}
          onPressOut={triggerMotion.onPressOut}
          onPress={() => {
            triggerMotion.pulse();
            open();
          }}
        >
          <Animated.View
            style={triggerMotion.animatedStyle}
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            {stripTriggerAccessibility(props.children)}
          </Animated.View>
        </Pressable>
      )}
      {anchor ? (
        <OpenMenu
          anchor={anchor}
          actions={props.actions}
          title={props.title}
          onPressAction={props.onPressAction}
          close={() => setAnchor(null)}
        />
      ) : null}
    </>
  );
}

// Only the visible menu needs keyboard events, back handling, placement or a submenu stack.
function OpenMenu(
  props: Pick<AndroidAnchoredMenuProps, "actions" | "title" | "onPressAction"> & {
    anchor: AnchorSnapshot;
    close: () => void;
  },
) {
  const { anchor, close, onPressAction } = props;
  const { scale, iconSize, menuWidth: desiredWidth, menuItemHeight } = useAndroidControlSizing();
  const [path, setPath] = useState<readonly MenuAction[]>([]);
  const [navDirection, setNavDirection] = useState<"initial" | "forward" | "back">("initial");
  const [overlay, setOverlay] = useState<OverlayFrame | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const overlayRef = useRef<ViewInstance>(null);
  const closingRef = useRef(false);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const openProgress = useSharedValue(0);
  const hinge = use(WindowHingeContext);
  const keyboard = useKeyboardState();
  const parent = path.at(-1);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(fn, ms);
    timersRef.current.push(timer);
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Clean up scheduled animation timers if the menu unmounts early.
  useEffect(
    () => () => {
      for (const timer of timersRef.current) clearTimeout(timer);
      timersRef.current = [];
    },
    [],
  );

  const dismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    openProgress.set(
      withTiming(0, {
        duration: MENU_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      }),
    );
    schedule(close, MENU_CLOSE_MS);
  }, [close, openProgress, schedule]);

  const navigateBack = useCallback(
    (animateDelayMs = 0) => {
      if (closingRef.current) return true;
      if (parent) {
        const pop = () => {
          setNavDirection("back");
          setPath((current) => current.slice(0, -1));
        };
        if (animateDelayMs > 0) schedule(pop, animateDelayMs);
        else pop();
      } else {
        dismiss();
      }
      return true;
    },
    [dismiss, parent, schedule],
  );

  useHardwareBack(anchor.keyboardWasVisible, () => navigateBack(0));
  const keyboardHidden = anchor.keyboardWasVisible && !keyboard.isVisible;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- The trigger moves with the IME, invalidating its measured anchor.
  useEffect(() => {
    if (keyboardHidden) close();
  }, [keyboardHidden, close]);

  const select = (action: MenuAction) => {
    if (action.attributes?.disabled || closingRef.current || actionPending) return;
    if (action.subactions?.length) {
      schedule(() => {
        if (closingRef.current) return;
        setNavDirection("forward");
        setPath((current) => [...current, action]);
      }, 75);
      return;
    }
    setActionPending(true);
    schedule(() => {
      dismiss();
      if (action.id !== undefined) {
        onPressAction?.({
          nativeEvent: { event: action.id },
        } as Parameters<NonNullable<MenuComponentProps["onPressAction"]>>[0]);
      }
    }, ROW_CLICK_PULSE_MS);
  };

  const horizontal =
    overlay &&
    deriveMenuHorizontalPlacement({
      anchorX: anchor.x - overlay.x,
      anchorWidth: anchor.width,
      overlayWidth: overlay.width,
      desiredWidth,
      margin: SCREEN_MARGIN,
      hinge: hinge && { x: hinge.x - overlay.x, width: hinge.width },
    });
  const vertical =
    overlay &&
    deriveMenuVerticalPlacement({
      anchorY: anchor.y - overlay.y,
      anchorHeight: anchor.height,
      overlayHeight: overlay.height,
      keyboardInset: anchor.keyboardWasVisible ? keyboard.height : 0,
      gap: ANCHOR_GAP,
      margin: SCREEN_MARGIN,
      minHeight: 2 * menuItemHeight + 14 * scale,
    });
  const placed = Boolean(horizontal && vertical);
  const opensAbove = Boolean(vertical && "bottom" in vertical);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Start the spring entrance as soon as the anchor frame is measured.
  useEffect(() => {
    if (placed && !closingRef.current) {
      openProgress.set(withSpring(1, MENU_OPEN_SPRING));
    }
  }, [placed, openProgress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value * 0.28,
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, openProgress.value * 2.4),
    transform: [
      { translateY: (opensAbove ? 12 : -12) * (1 - openProgress.value) },
      { scale: 0.91 + 0.09 * openProgress.value },
    ],
  }));

  const contentEntering =
    navDirection === "forward"
      ? FadeInRight.duration(175).reduceMotion(ReduceMotion.System)
      : navDirection === "back"
        ? FadeInLeft.duration(175).reduceMotion(ReduceMotion.System)
        : FadeIn.duration(140).reduceMotion(ReduceMotion.System);

  const content = (
    <View
      className="absolute inset-0"
      accessibilityViewIsModal
      collapsable={false}
      ref={overlayRef}
      onLayout={() =>
        overlayRef.current?.measureInWindow((x, y, width, height) =>
          setOverlay({ x, y, width, height }),
        )
      }
    >
      <Animated.View
        pointerEvents="none"
        className="absolute inset-0 bg-backdrop"
        style={backdropStyle}
      />
      <Pressable accessible={false} className="absolute inset-0" onPress={dismiss} />
      {horizontal && vertical ? (
        <Animated.View
          className="absolute overflow-hidden border border-border-subtle bg-card-alt shadow-lg"
          style={[
            { ...horizontal, ...vertical, borderRadius: 20 * scale, elevation: 10 },
            cardStyle,
          ]}
        >
          <ScrollView
            key={`${path.length}:${navDirection}`}
            contentContainerStyle={{ paddingVertical: 6 * scale }}
            keyboardShouldPersistTaps="always"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={contentEntering}>
              {parent ? (
                <MenuAnimatedRow
                  accessibilityRole="button"
                  minHeight={menuItemHeight}
                  disabled={actionPending}
                  className="border-b border-border-subtle"
                  onPress={() => {
                    navigateBack(75);
                  }}
                >
                  <SymbolView
                    name="arrow.left"
                    size={iconSize}
                    tintColorClassName="accent-foreground"
                  />
                  <AppText className="flex-1 font-t3-medium text-base text-foreground">
                    {parent.title}
                  </AppText>
                </MenuAnimatedRow>
              ) : props.title ? (
                <AppText className="px-4 py-2 text-sm text-foreground-muted">{props.title}</AppText>
              ) : null}
              {(parent?.subactions ?? props.actions).map((action, index) => {
                if (action.attributes?.hidden) return null;
                const destructive = action.attributes?.destructive;
                const selected = action.state === "on";
                const disabled = Boolean(action.attributes?.disabled);
                const trailing = action.subactions?.length
                  ? "chevron.right"
                  : selected
                    ? "checkmark"
                    : null;
                return (
                  <MenuAnimatedRow
                    key={action.id ?? index}
                    accessibilityRole="menuitem"
                    accessibilityState={{ disabled, selected }}
                    disabled={disabled || actionPending}
                    dimmed={disabled}
                    minHeight={menuItemHeight}
                    onPress={() => select(action)}
                  >
                    {action.image && isAppSymbolName(action.image) ? (
                      <SymbolView
                        name={action.image}
                        size={iconSize}
                        {...(typeof action.imageColor === "string"
                          ? { tintColor: action.imageColor }
                          : {
                              tintColorClassName: destructive
                                ? "accent-danger-foreground"
                                : "accent-foreground",
                            })}
                      />
                    ) : null}
                    <View className="flex-1">
                      <AppText
                        numberOfLines={action.title.includes("…") ? 1 : undefined}
                        className={
                          destructive
                            ? "text-base text-danger-foreground"
                            : "text-base text-foreground"
                        }
                      >
                        {action.title}
                      </AppText>
                      {action.subtitle ? (
                        <AppText className="text-sm text-foreground-muted">
                          {action.subtitle}
                        </AppText>
                      ) : null}
                    </View>
                    {trailing ? (
                      <SymbolView
                        name={trailing}
                        size={iconSize * 0.84}
                        tintColorClassName="accent-foreground"
                      />
                    ) : null}
                  </MenuAnimatedRow>
                );
              })}
            </Animated.View>
          </ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
  // A dialog above native sheets normally owns Back. Keep the editor's window focused while typing.
  return anchor.keyboardWasVisible ? (
    <OverlayPortal>{content}</OverlayPortal>
  ) : (
    <Modal
      transparent
      hardwareAccelerated
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        navigateBack(0);
      }}
    >
      {content}
    </Modal>
  );
}

function MenuAnimatedRow(props: {
  readonly accessibilityRole: "button" | "menuitem";
  readonly accessibilityState?: AccessibilityProps["accessibilityState"];
  readonly disabled?: boolean;
  readonly dimmed?: boolean;
  readonly minHeight: number;
  readonly className?: string;
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  const scale = useSharedValue(1);
  const flash = useSharedValue(0);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flash.value,
  }));

  return (
    <Pressable
      accessibilityRole={props.accessibilityRole}
      accessibilityState={props.accessibilityState}
      disabled={props.disabled}
      android_ripple={{ foreground: true }}
      onPressIn={() => {
        scale.set(withSpring(0.96, ANDROID_PRESS_SPRING));
        flash.set(withTiming(0.6, { duration: 70, reduceMotion: ReduceMotion.System }));
      }}
      onPressOut={() => {
        scale.set(withSpring(1, ANDROID_PRESS_SPRING));
        flash.set(withTiming(0, { duration: 140, reduceMotion: ReduceMotion.System }));
      }}
      onPress={() => {
        scale.set(
          withSequence(
            ReduceMotion.System,
            withTiming(0.945, { duration: 45, reduceMotion: ReduceMotion.System }),
            withSpring(1.015, {
              damping: 14,
              stiffness: 620,
              mass: 0.6,
              reduceMotion: ReduceMotion.System,
            }),
            withSpring(1, ANDROID_PRESS_SPRING),
          ),
        );
        flash.set(
          withSequence(
            ReduceMotion.System,
            withTiming(1, { duration: 45, reduceMotion: ReduceMotion.System }),
            withTiming(0, { duration: 150, reduceMotion: ReduceMotion.System }),
          ),
        );
        props.onPress();
      }}
      className={props.className}
      style={{ opacity: props.dimmed ? 0.42 : 1 }}
    >
      <Animated.View
        pointerEvents="none"
        className="absolute inset-0 bg-subtle-strong"
        style={flashStyle}
      />
      <Animated.View
        className="flex-row items-center gap-3 px-4 py-2"
        style={[{ minHeight: props.minHeight }, rowStyle]}
      >
        {props.children}
      </Animated.View>
    </Pressable>
  );
}

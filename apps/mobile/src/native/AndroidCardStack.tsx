import {
  NavigationContext,
  NavigationRouteContext,
  StackActions,
  useTheme,
} from "@react-navigation/native";
import type { NativeStackView } from "@react-navigation/native-stack";
import { requireNativeModule } from "expo";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { DeviceEventEmitter, StyleSheet, View } from "react-native";
import { Stack } from "react-native-screens";

import { useBackHeldForJs } from "../lib/predictiveBack";
import { reconcileStackCards, type StackCard } from "./workspace-stack-projection";

type ViewProps = ComponentProps<typeof NativeStackView>;
type Route = ViewProps["state"]["routes"][number];
type Descriptor = ViewProps["descriptors"][string];
type Descriptors = Readonly<Record<string, Descriptor>>;
type CardAnimation = ComponentProps<typeof Stack.Screen>["animation"];

const nativeControls = requireNativeModule<{ setJsHandlesBack(handles: boolean): Promise<void> }>(
  "T3NativeControls",
);

function cardAnimation(descriptor: Descriptor): CardAnimation {
  const { animation } = descriptor.options;
  return animation === "none" || animation === "fade" ? animation : "systemBack";
}

function freshCards(routes: readonly Route[]): StackCard<Route>[] {
  return reconcileStackCards<Route>([], routes)!;
}

/**
 * The pages of the workspace, on the screens stack whose pop follows a back swipe. Android pops a
 * card itself when the swipe is let go; JavaScript hears about it then and again once it has left.
 */
export function AndroidCardStack(
  props: Pick<ViewProps, "state" | "descriptors" | "navigation"> & {
    /** Back must run JavaScript, so Android can't preview it. */
    readonly jsHandlesBack: boolean;
  },
) {
  const { state, descriptors, navigation } = props;
  const [stack, setStack] = useState(() => ({
    epoch: 0,
    cards: freshCards(state.routes),
    observedRoutes: state.routes,
    observedDescriptors: descriptors as Descriptors,
    // Leaving cards keep their last descriptor: the navigator drops it with the route.
    descriptors: descriptors as Descriptors,
  }));
  if (stack.observedRoutes !== state.routes || stack.observedDescriptors !== descriptors) {
    const reconciled = reconcileStackCards(stack.cards, state.routes);
    const cards = reconciled ?? freshCards(state.routes);
    const known: Descriptors = { ...stack.descriptors, ...descriptors };
    setStack({
      epoch: reconciled ? stack.epoch : stack.epoch + 1,
      cards,
      observedRoutes: state.routes,
      observedDescriptors: descriptors,
      descriptors: Object.fromEntries(
        cards.flatMap(({ route }) => {
          const descriptor = known[route.key];
          return descriptor ? [[route.key, descriptor]] : [];
        }),
      ),
    });
  }

  // Read in the handler: both dismissal events can arrive before the first one's render.
  const swipedCards = useRef(new Set<string>());
  const removeCard = useCallback((id: string) => {
    swipedCards.current.delete(id);
    setStack((current) => ({ ...current, cards: current.cards.filter((card) => card.id !== id) }));
  }, []);
  const nativeDismiss = useCallback(
    (id: string, routeKey: string) => {
      if (swipedCards.current.has(id)) return removeCard(id);
      swipedCards.current.add(id);
      setStack((current) => ({
        ...current,
        cards: current.cards.map((card) => (card.id === id ? { ...card, dismissed: true } : card)),
      }));
      const history = navigation.getState();
      if (history.routes.findIndex((route) => route.key === routeKey) <= 0) return;
      navigation.dispatch({ ...StackActions.pop(1), source: routeKey, target: history.key });
    },
    [navigation, removeCard],
  );

  return (
    <View className="flex-1 bg-screen">
      <BackGate jsHandlesBack={props.jsHandlesBack} />
      <Stack.Host key={stack.epoch}>
        {stack.cards.map((card, index) => {
          const descriptor = stack.descriptors[card.route.key];
          return descriptor ? (
            <Card
              key={card.id}
              card={card}
              descriptor={descriptor}
              isRoot={index === 0}
              jsHandlesBack={props.jsHandlesBack}
              emit={navigation.emit}
              onDismiss={removeCard}
              onNativeDismiss={nativeDismiss}
            />
          ) : null;
        })}
      </Stack.Host>
    </View>
  );
}

/** Tells the activity whether it may leave Back to Android. */
function BackGate(props: { readonly jsHandlesBack: boolean }) {
  const held = useBackHeldForJs();
  const handles = props.jsHandlesBack || held;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors who handles Back to the native dispatcher
  useEffect(() => {
    void nativeControls.setJsHandlesBack(handles);
    return () => void nativeControls.setJsHandlesBack(true);
  }, [handles]);
  return null;
}

const Card = memo(function Card(props: {
  readonly card: StackCard<Route>;
  readonly descriptor: Descriptor;
  readonly isRoot: boolean;
  readonly jsHandlesBack: boolean;
  readonly emit: ViewProps["navigation"]["emit"];
  readonly onDismiss: (id: string) => void;
  readonly onNativeDismiss: (id: string, routeKey: string) => void;
}) {
  const { card, descriptor, emit } = props;
  const routeKey = card.route.key;
  const transition = (type: "transitionStart" | "transitionEnd", closing: boolean) => () =>
    emit({ type, target: routeKey, data: { closing } });
  return (
    <CardScreen
      isRoot={props.isRoot}
      jsHandlesBack={props.jsHandlesBack}
      screenKey={card.id}
      activityMode={card.attached ? "attached" : "detached"}
      animation={cardAnimation(descriptor)}
      onDismiss={props.onDismiss}
      onNativeDismiss={(id) => props.onNativeDismiss(id, routeKey)}
      onWillAppear={transition("transitionStart", false)}
      onDidAppear={transition("transitionEnd", false)}
      onWillDisappear={transition("transitionStart", true)}
      onDidDisappear={transition("transitionEnd", true)}
    >
      <NavigationContext value={descriptor.navigation}>
        <NavigationRouteContext value={descriptor.route}>
          <CardContent style={descriptor.options.contentStyle}>{descriptor.render()}</CardContent>
        </NavigationRouteContext>
      </NavigationContext>
    </CardScreen>
  );
});

// Reads the gate on its own, so opening the keyboard or a search never re-renders the page.
function CardScreen({
  isRoot,
  jsHandlesBack,
  ...props
}: Omit<
  ComponentProps<typeof Stack.Screen>,
  "preventNativeDismiss" | "onNativeDismissPrevented"
> & { readonly isRoot: boolean; readonly jsHandlesBack: boolean }) {
  const held = useBackHeldForJs();
  return (
    <Stack.Screen
      {...props}
      // Android can't pop the root, and preventing it would trap an unhandled Back in the app.
      preventNativeDismiss={!isRoot && (jsHandlesBack || held)}
      onNativeDismissPrevented={() => DeviceEventEmitter.emit("hardwareBackPress")}
    />
  );
}

function CardContent(props: {
  readonly style: Descriptor["options"]["contentStyle"];
  readonly children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View
      collapsable={false}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }, props.style]}
    >
      {props.children}
    </View>
  );
}

import type {
  NavigationState,
  ParamListBase,
  StackNavigationState,
} from "@react-navigation/native";

type Route = StackNavigationState<ParamListBase>["routes"][number];

/** Keep the presenting history mounted while modal routes cover the whole workspace. */
export function projectStackPresentation(
  state: StackNavigationState<ParamListBase>,
  isOverlay: (route: Route) => boolean,
) {
  const firstOverlay = state.routes.findIndex(isOverlay);
  return {
    workspace: state.routes.slice(0, firstOverlay < 0 ? undefined : firstOverlay),
    overlays: firstOverlay < 0 ? [] : state.routes.slice(firstOverlay),
  };
}

/** Project one router history into native columns and a modal presentation stack. */
export function projectWorkspaceStack(
  state: StackNavigationState<ParamListBase>,
  isOverlay: (route: Route) => boolean,
) {
  const { workspace: workspaceRoutes, overlays } = projectStackPresentation(state, isOverlay);
  const primary = workspaceRoutes.find((route) => route.name === "Home");
  // The Settings tab's route only selects what Home shows; its pages are the detail.
  const detail = workspaceRoutes.filter(
    (route) => route.name !== "Home" && route.name !== "Settings",
  );
  return { primary, detail, overlays };
}

/** Native callbacks can arrive after a JS pop or replace; those must not pop the next screen. */
export function nativeWorkspacePopCount(
  state: Pick<NavigationState, "index" | "routes">,
  dismissedKey: string,
): number {
  const index = state.routes.findIndex((route) => route.key === dismissedKey);
  return index <= 0 || index > state.index ? 0 : state.index - index + 1;
}

/** POP counts backwards from its source, so dismiss a group from the active descendant. */
export function nativeWorkspacePopAction(
  state: Pick<NavigationState, "key" | "index" | "routes">,
  dismissedKey: string,
) {
  const count = nativeWorkspacePopCount(state, dismissedKey);
  return count
    ? {
        type: "POP" as const,
        payload: { count },
        source: state.routes[state.index]!.key,
        target: state.key,
      }
    : null;
}

/** A native card pop must preserve pushes made before its completion event reaches JS. */
export function nativeStackPopAction(
  state: Pick<NavigationState, "key" | "index" | "routes">,
  dismissedKey: string,
  destinationKey?: string,
) {
  const sourceIndex = state.routes.findIndex((route) => route.key === dismissedKey);
  let destinationIndex =
    destinationKey === undefined
      ? sourceIndex - 1
      : state.routes.findIndex((route) => route.key === destinationKey);
  // Home's screen draws the Settings list, so going back to it from a Settings page stops there.
  if (destinationIndex >= 0 && state.routes[destinationIndex + 1]?.name === "Settings")
    destinationIndex += 1;
  if (
    sourceIndex <= 0 ||
    sourceIndex > state.index ||
    destinationIndex < 0 ||
    destinationIndex >= sourceIndex
  ) {
    return null;
  }
  return {
    type: "POP" as const,
    payload: { count: sourceIndex - destinationIndex },
    source: dismissedKey,
    target: state.key,
  };
}

/** The column UIKit shows while a split is collapsed, and the active detail it began removing. */
export interface CollapsedSplitColumn {
  readonly visible: "primary" | "secondary";
  readonly leaving: string | null;
  /** Back reveals another screen; a full-screen presentation covers the detail without one. */
  readonly revealed?: boolean;
}

/**
 * A collapsed split nests the detail column's navigation controller in the list column's. Back
 * from the detail root pops that controller whole, so no screen leaves its own stack or reports a
 * dismissal: the list appearing after the active detail began leaving is the only sign of it.
 */
export function collapsedSplitTransition(
  column: CollapsedSplitColumn,
  event: {
    readonly type: "willAppear" | "didAppear" | "willDisappear" | "didDisappear";
    readonly key: string;
  },
  state: Pick<NavigationState, "key" | "index" | "routes">,
  primaryKey: string,
): {
  readonly column: CollapsedSplitColumn;
  readonly pop: ReturnType<typeof nativeStackPopAction>;
} {
  switch (event.type) {
    case "willDisappear":
      // JS pushes, pops, and presentations have already moved the router past this screen.
      return {
        column:
          state.index > 0 && state.routes[state.index]?.key === event.key
            ? { ...column, leaving: event.key, revealed: false }
            : column,
        pop: null,
      };
    case "willAppear":
      // A cancelled swipe, or an expansion that keeps the detail on screen.
      if (column.leaving === event.key) return { column: { ...column, leaving: null }, pop: null };
      return { column: column.leaving ? { ...column, revealed: true } : column, pop: null };
    case "didDisappear":
      return {
        column:
          column.leaving === event.key && !column.revealed ? { ...column, leaving: null } : column,
        pop: null,
      };
    case "didAppear":
      return {
        column: { visible: event.key === primaryKey ? "primary" : "secondary", leaving: null },
        pop:
          event.key === primaryKey && column.leaving
            ? nativeStackPopAction(state, column.leaving, primaryKey)
            : null,
      };
  }
}

export function partitionStackPresentations<T>(
  routes: readonly T[],
  isModal: (route: T) => boolean,
): T[][] {
  const groups: T[][] = [];
  for (const route of routes) {
    if (groups.length === 0 || isModal(route)) groups.push([]);
    groups.at(-1)!.push(route);
  }
  return groups;
}

/** Keep outgoing screens in place until dismissal; Fabric moves enqueue native pop/push operations. */
export function reconcileStackScreens<T extends { readonly key: string }>(
  previous: readonly T[],
  current: readonly T[],
  completedNativeDismissals: ReadonlySet<string> = new Set(),
): T[] {
  const active = new Set(current.map((route) => route.key));
  const screens = [...current];
  previous.forEach((route, index) => {
    if (!active.has(route.key) && !completedNativeDismissals.has(route.key)) {
      screens.splice(Math.min(index, screens.length), 0, route);
    }
  });
  return screens;
}

/** Whether a route is presented over the stack (a sheet or modal) rather than pushed. */
export function isPresentedRoute(options: { readonly presentation?: string } | undefined) {
  const presentation = options?.presentation;
  return presentation !== undefined && presentation !== "card";
}

/** One native card of the Android stack. A route gets a new card when its old one can't be reused. */
export interface StackCard<T extends { readonly key: string }> {
  readonly id: string;
  readonly route: T;
  /** On the native stack. A detached card stays mounted until it has left the screen. */
  readonly attached: boolean;
  /** A back gesture already took it off the native stack; it is still leaving the screen. */
  readonly dismissed: boolean;
}

/**
 * The cards for `routes`, or undefined when the root changed and the whole stack must be rebuilt.
 * The native stack only pushes and pops at its top, so cards above the first difference leave and
 * routes above it get new ones, even a route that only moved.
 */
export function reconcileStackCards<T extends { readonly key: string }>(
  previous: readonly StackCard<T>[],
  routes: readonly T[],
): StackCard<T>[] | undefined {
  const live = previous.filter((card) => card.attached && !card.dismissed);
  let shared = 0;
  while (shared < live.length && live[shared]!.route.key === routes[shared]?.key) shared += 1;
  if (shared === 0 && live.length > 0) return undefined;
  const kept = new Map(live.slice(0, shared).map((card, index) => [card.id, routes[index]!]));
  const cards = previous.map((card): StackCard<T> => {
    const route = kept.get(card.id);
    if (route) return card.route === route ? card : { ...card, route };
    return card.attached && !card.dismissed ? { ...card, attached: false } : card;
  });
  const used = new Set(cards.map((card) => card.id));
  for (const route of routes.slice(shared)) {
    let id = route.key;
    for (let copy = 1; used.has(id); copy += 1) id = `${route.key}#${copy}`;
    used.add(id);
    cards.push({ id, route, attached: true, dismissed: false });
  }
  return cards;
}

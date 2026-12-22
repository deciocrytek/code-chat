import {
  createNavigatorFactory,
  StackRouter,
  useNavigationBuilder,
  usePreventRemoveContext,
  type NavigatorTypeBagBase,
  type ParamListBase,
  type StackActionHelpers,
  type StackNavigationState,
  type StackRouterOptions,
  type StaticConfig,
  type TypedNavigator,
} from "@react-navigation/native";
import {
  NativeStackView,
  type NativeStackNavigationEventMap,
  type NativeStackNavigationOptions,
  type NativeStackNavigatorProps,
  type NativeStackTypeBag,
} from "@react-navigation/native-stack";
import { use, type ComponentProps } from "react";

import { BottomSheetContext } from "../../components/ui/BottomSheetContext";
import { RoutedFormSheetContext } from "../../components/ui/RoutedFormSheetContext";

import { androidWorkspaceBackTarget } from "../../lib/android-workspace-navigation";
import { AndroidCardStack } from "../../native/AndroidCardStack";
import {
  isPresentedRoute,
  projectStackPresentation,
} from "../../native/workspace-stack-projection";
import { useAdaptiveWorkspaceLayout } from "./adaptive-workspace-context";
import {
  WorkspaceColumnsRendererContext,
  WorkspacePresentationHostContext,
  WorkspaceSettingsRouteContext,
  WorkspaceVisibleRouteContext,
} from "./workspace-presentation-context";

type ViewProps = ComponentProps<typeof NativeStackView>;
type Descriptor = ViewProps["descriptors"][string];
type Route = ViewProps["state"]["routes"][number];

/** The workspace's pages. Back is Android's own, with its preview, when it would just pop one. */
function WorkspaceCards(
  props: Omit<ComponentProps<typeof AndroidCardStack>, "jsHandlesBack"> & {
    /** A sheet or full-screen page is open over them. */
    readonly covered: boolean;
  },
) {
  const { covered, ...stack } = props;
  const { layout } = useAdaptiveWorkspaceLayout();
  const { preventedRoutes } = usePreventRemoveContext();
  const { routes } = props.state;
  const top = routes.at(-1)!;
  // Home draws the Settings list as one of its tabs, so only the pages above it are cards.
  const settings = layout.usesSplitView
    ? undefined
    : routes.find((route) => route.name === "Settings");
  const cards = settings ? routes.filter((route) => route !== settings) : routes;
  const popsOnePage =
    routes.length === 1
      ? top.name === "Home"
      : top !== settings && androidWorkspaceBackTarget(props.state) === routes.length - 2;
  return (
    <WorkspaceSettingsRouteContext value={settings ? props.descriptors[settings.key]! : null}>
      <AndroidCardStack
        {...stack}
        state={settings ? { ...props.state, routes: cards, index: cards.length - 1 } : props.state}
        jsHandlesBack={
          covered ||
          layout.usesSplitView ||
          !popsOnePage ||
          (top.state?.index ?? 0) > 0 ||
          Object.values(preventedRoutes).some((route) => route.preventRemove)
        }
      />
    </WorkspaceSettingsRouteContext>
  );
}

function WorkspaceStackView(props: ViewProps) {
  const renderColumns = use(WorkspaceColumnsRendererContext);
  if (!renderColumns) return <NativeStackView {...props} />;

  const isOverlay = (route: Route) => {
    const descriptor = props.descriptors[route.key] ?? props.describe(route, true);
    return isPresentedRoute(descriptor.options);
  };
  const projection = projectStackPresentation(props.state, isOverlay);
  const workspaceRoutes = projection.workspace;
  const visibleRoute = workspaceRoutes.at(-1);
  if (!visibleRoute) return <NativeStackView {...props} />;

  const visibleDescriptor = props.descriptors[visibleRoute.key]!;
  // Home is the sidebar beside the pages, and under them the page shown when none is selected.
  const home = workspaceRoutes.find((route) => route.name === "Home");
  const baseRoute = { key: `${props.state.key}:workspace`, name: "Workspace" };
  const baseDescriptor: Descriptor = {
    ...visibleDescriptor,
    options: { headerShown: false, freezeOnBlur: false },
    render: () => (
      <WorkspaceVisibleRouteContext value={visibleRoute.key}>
        {renderColumns(
          <WorkspaceCards
            descriptors={props.descriptors}
            navigation={props.navigation}
            covered={projection.overlays.length > 0}
            state={{
              ...props.state,
              routes: workspaceRoutes,
              index: workspaceRoutes.length - 1,
              preloadedRoutes: [],
            }}
          />,
          home ? props.descriptors[home.key]?.render() : null,
        )}
      </WorkspaceVisibleRouteContext>
    ),
  };
  const routes = [baseRoute, ...projection.overlays];
  return (
    <NativeStackView
      {...props}
      presentationEnvelope
      state={{
        ...props.state,
        routes,
        index: routes.length - 1,
        preloadedRoutes: props.state.preloadedRoutes.filter(isOverlay),
      }}
      descriptors={{ ...props.descriptors, [baseRoute.key]: baseDescriptor }}
    />
  );
}

function WorkspaceStackNavigator({
  id,
  initialRouteName,
  UNSTABLE_routeNamesChangeBehavior,
  children,
  layout,
  screenListeners,
  screenOptions,
  screenLayout,
  UNSTABLE_router,
  ...rest
}: NativeStackNavigatorProps) {
  const { state, describe, descriptors, navigation, NavigationContent } = useNavigationBuilder<
    StackNavigationState<ParamListBase>,
    StackRouterOptions,
    StackActionHelpers<ParamListBase>,
    NativeStackNavigationOptions,
    NativeStackNavigationEventMap
  >(StackRouter, {
    id,
    initialRouteName,
    UNSTABLE_routeNamesChangeBehavior,
    children,
    layout,
    screenListeners,
    screenOptions,
    screenLayout,
    UNSTABLE_router,
  });
  return (
    <WorkspacePresentationHostContext value>
      <NavigationContent>
        <WorkspaceStackView
          {...rest}
          state={state}
          describe={describe}
          descriptors={Object.fromEntries(
            Object.entries(descriptors).map(([key, descriptor]) => [
              key,
              {
                ...descriptor,
                // Screens draw their bar in-tree; hiding the native one only after mount
                // shows it for the first frame and leaves the page measured short.
                options: { ...descriptor.options, headerShown: false },
                ...(descriptor.options.presentation === "formSheet"
                  ? {
                      render: () => (
                        <BottomSheetContext value>
                          <RoutedFormSheetContext value>
                            {descriptor.render()}
                          </RoutedFormSheetContext>
                        </BottomSheetContext>
                      ),
                    }
                  : undefined),
              },
            ]),
          )}
          navigation={navigation}
        />
      </NavigationContent>
    </WorkspacePresentationHostContext>
  );
}

type WorkspaceTypeBag<
  ParamList extends ParamListBase,
  NavigatorID extends string | undefined,
> = Omit<NativeStackTypeBag<ParamList, NavigatorID>, "Navigator"> & {
  Navigator: typeof WorkspaceStackNavigator;
};

export function createWorkspaceStackNavigator<
  const ParamList extends ParamListBase,
  const NavigatorID extends string | undefined = string | undefined,
  const TypeBag extends NavigatorTypeBagBase = WorkspaceTypeBag<ParamList, NavigatorID>,
  const Config extends StaticConfig<TypeBag> = StaticConfig<TypeBag>,
>(config?: Config): TypedNavigator<TypeBag, Config> {
  return createNavigatorFactory(WorkspaceStackNavigator)(config);
}

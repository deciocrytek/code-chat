import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";

import { NativeWorkspaceTabActivityContext } from "../../../native/v5-workspace-context";

// Most of the Android tab bar's slide. Mounting a page during it drops the slide's frames.
const TAB_SLIDE_MS = 220;

/**
 * A tab loads on first visit, then stays a live native view under the shown one, like iOS's
 * retained tabs. `display: none` (what `<Activity>` does) makes Fabric rebuild a pane's views on
 * every switch. Code that must act for the shown tab only reads `NativeWorkspaceTabActivityContext`.
 */
export function WorkspaceTabPanes<Tab extends string>(props: {
  readonly tabs: readonly Tab[];
  readonly selected: Tab;
  readonly renderTab: (tab: Tab, headerOnly: boolean) => ReactNode;
  readonly prewarm?: {
    readonly tabs: readonly Tab[];
    readonly renderPlaceholder: (tab: Tab) => ReactNode;
  };
}) {
  const { prewarm, selected } = props;
  const [visited, setVisited] = useState<readonly Tab[]>(() => [selected]);
  const [prepared, setPrepared] = useState<readonly Tab[]>([]);
  // The tab whose slide has ended. Until then nothing heavy mounts, shown or hidden.
  const [settled, setSettled] = useState(selected);
  const sliding = settled !== selected;
  // A prewarmed tab already shows its header, so its content can wait for the slide.
  if (!visited.includes(selected) && !(sliding && prewarm?.tabs.includes(selected))) {
    setVisited([...visited, selected]);
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits out the native tab bar's slide; another tap restarts the wait, so a tab tapped past never mounts
  useEffect(() => {
    if (!sliding) return;
    const timer = setTimeout(() => startTransition(() => setSettled(selected)), TAB_SLIDE_MS);
    return () => clearTimeout(timer);
  }, [sliding, selected]);
  // Queue the next header only after the preceding one commits.
  const next = prewarm?.tabs.find((tab) => !visited.includes(tab) && !prepared.includes(tab));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- yields each hidden header to the runtime's idle queue
  useEffect(() => {
    if (next === undefined || sliding) return;
    const handle = requestIdleCallback(() =>
      startTransition(() => setPrepared((tabs) => [...tabs, next])),
    );
    return () => cancelIdleCallback(handle);
  }, [next, sliding]);
  return (
    <View nativeID="workspace-tab-panes" collapsable={false} className="flex-1">
      {props.tabs.map((tab) => {
        const headerOnly = !visited.includes(tab);
        if (headerOnly && !prewarm?.tabs.includes(tab)) return null;
        return (
          <WorkspaceTabPane
            key={tab}
            tab={tab}
            shown={tab === selected}
            // Waking a list redraws it, so the shown tab wakes, and the last one rests, after the slide.
            active={tab === (prewarm ? settled : selected)}
            headerOnly={headerOnly}
            renderTab={
              headerOnly && !prepared.includes(tab) && prewarm
                ? prewarm.renderPlaceholder
                : props.renderTab
            }
          />
        );
      })}
    </View>
  );
}

// A component of its own so the compiler keeps each pane's element while its inputs hold: a
// selection change then re-renders only what reads the selection, not every mounted tab.
function WorkspaceTabPane<Tab extends string>(props: {
  readonly tab: Tab;
  readonly shown: boolean;
  readonly active: boolean;
  readonly headerOnly: boolean;
  readonly renderTab: (tab: Tab, headerOnly: boolean) => ReactNode;
}) {
  // Whether this pane is the shown one, read by cleanups after the switch has committed.
  const activeRef = useRef(props.active);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the committed active flag to a ref that cleanups read after the tab switch commits
  useLayoutEffect(() => {
    activeRef.current = props.active;
  }, [props.active]);
  const activity = {
    active: props.active,
    headerOnly: props.headerOnly,
    isActive: () => activeRef.current,
  };
  return (
    <NativeWorkspaceTabActivityContext value={activity}>
      <View
        // The Android tab bar shows the tapped pane by this id before JavaScript commits, so
        // T3WorkspaceNavigationModule.kt must set the same opacity and pointer events as here.
        nativeID={`workspace-tab-pane-${props.tab}`}
        // Flattened while shown, a pane would hand its children to the parent and take them back on
        // every switch, redrawing both tabs in the middle of the tab bar's animation.
        collapsable={false}
        style={[StyleSheet.absoluteFill, !props.shown && styles.hidden]}
        pointerEvents={props.shown ? "auto" : "none"}
        importantForAccessibility={props.shown ? "auto" : "no-hide-descendants"}
        accessibilityElementsHidden={!props.shown}
      >
        {props.renderTab(props.tab, props.headerOnly)}
      </View>
    </NativeWorkspaceTabActivityContext>
  );
}

const styles = StyleSheet.create({ hidden: { opacity: 0 } });

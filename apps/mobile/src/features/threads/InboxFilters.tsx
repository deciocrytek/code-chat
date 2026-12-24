import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react-native";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { AppText } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { resolveThreadListRowStatus, threadHasUnseenCompletion } from "./threadList";

/** Fixed so the list can find its rows below the chips without measuring them. */
export const INBOX_FILTERS_HEIGHT = 48;

type Filter = "all" | "unread" | "pinned";

const inboxOrder = {
  orderByMessage: true,
  pinReorderEnvironmentIds: new Set<never>(),
  activeReorderEnvironmentIds: new Set<never>(),
} as const;

const filteredOptions = {
  ...inboxOrder,
  pendingTasks: [],
  workingShelfEnabled: false,
  projectFolders: null,
  loadedThreadsOnly: true,
} as const;

export function useInboxFilters(threads: ReadonlyArray<EnvironmentThreadShell>, scoped: boolean) {
  const [filter, setFilter] = useState<Filter>("all");
  const unread = useMemo(
    () =>
      Platform.OS === "android"
        ? threads.filter(
            (thread) =>
              thread.archivedAt === null &&
              resolveThreadListRowStatus(thread) === "ready" &&
              threadHasUnseenCompletion(thread),
          )
        : [],
    [threads],
  );
  const filtered = useMemo(() => {
    if (filter === "all") return threads;
    return filter === "unread" ? unread : threads.filter((thread) => thread.pinnedAt != null);
  }, [threads, filter, unread]);
  return {
    threads: filtered,
    active: filter !== "all",
    options:
      Platform.OS !== "android" ? undefined : filter === "all" ? inboxOrder : filteredOptions,
    controls:
      Platform.OS === "android" ? (
        <InboxFilters unread={scoped ? 0 : unread.length} value={filter} onChange={setFilter} />
      ) : null,
  };
}

function InboxFilters(props: {
  readonly unread: number;
  readonly value: Filter;
  readonly onChange: (value: Filter) => void;
}) {
  const gt = useGT();
  const labels = { all: gt`All`, unread: gt`Unread`, pinned: gt`Pinned` };
  return (
    <View style={{ height: INBOX_FILTERS_HEIGHT }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ height: INBOX_FILTERS_HEIGHT, paddingHorizontal: 16, gap: 6 }}
      >
        {(["all", "unread", "pinned"] as const).map((key) => {
          const active = key === props.value;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => props.onChange(key)}
              className="h-full justify-center active:opacity-60"
            >
              <View className="relative flex-row items-center gap-1.5 px-4 py-2">
                {active ? (
                  <View pointerEvents="none" className="absolute inset-0 rounded-full bg-primary" />
                ) : null}
                <AppText
                  className={
                    active
                      ? "font-t3-semibold text-sm text-primary-foreground"
                      : "font-t3-medium text-sm text-foreground-muted"
                  }
                >
                  {labels[key]}
                </AppText>
                {key === "unread" && props.unread > 0 ? (
                  <View
                    className={cn(
                      "min-w-5 items-center rounded-full px-1",
                      active ? "bg-primary-foreground" : "bg-primary",
                    )}
                  >
                    <AppText
                      className={cn(
                        "font-t3-semibold text-xs leading-5",
                        active ? "text-primary" : "text-primary-foreground",
                      )}
                    >
                      {props.unread}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

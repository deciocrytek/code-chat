import {
  getProviderOptionCurrentLabel,
  getProviderOptionCurrentValue,
} from "@t3tools/shared/model";
import type { ModelSelection, ProviderOptionDescriptor, RuntimeMode } from "@t3tools/contracts";
import * as Haptics from "expo-haptics";
import { useGT, useLocale, useMessages } from "gt-react-native";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, View } from "react-native";
import { TextInput } from "../../components/ui/TextInput";
import { formatProviderUpdateRequiredNotice } from "@t3tools/client-runtime/providerUpdateRequiredModels";

import { getPromptControlledTraits } from "@t3tools/client-runtime/model-traits";
import { resolveProviderOptionDescriptors } from "../../lib/providerOptions";
import { ComposerInlineControl } from "../../components/ComposerToolbar";
import { ProviderIcon, ProviderInstanceIcon } from "../../components/ProviderIcon";
import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ThemedSwitch } from "../../components/ui/ThemedSwitch";
import { cn } from "../../lib/cn";
import type { ModelOption } from "../../lib/modelOptions";
import { ComposerSheet } from "./ComposerSheet";
import {
  ThreadSettingsSessionProvider,
  applyModelSelection,
  useModelFavorites,
  useThreadSettingsSession,
  type ThreadSettingsSessionProps,
} from "./ThreadSettingsSheet";
import { selectableChoices } from "./thread-settings-options";
import { useServerConfigs } from "../../state/entities";
import { SwipeChoice } from "./SwipeChoice";
import {
  availableCatalogModels,
  pendingModelAfterPress,
  isCatalogModelVisible,
  searchCatalogModels,
} from "./thread-settings-sheet-state";

export function FavoriteModelSwipe(
  props: Pick<
    ThreadSettingsSessionProps,
    | "environmentId"
    | "cwd"
    | "providerGroups"
    | "selectedModel"
    | "onSelectModel"
    | "restoreSelection"
    | "runtimeMode"
    | "onUpdateRuntimeMode"
  > & {
    readonly modelOption: ModelOption | null;
    readonly onOpen: () => void;
    readonly disabled: boolean;
  },
) {
  const gt = useGT();
  const configs = useServerConfigs();
  const config = props.environmentId ? configs.get(props.environmentId) : undefined;
  const { favoriteKeys } = useModelFavorites(config, props.cwd);
  const options = availableCatalogModels(
    props.providerGroups,
    favoriteKeys.size ? favoriteKeys : undefined,
  ).filter((option) => !option.isUnavailable && !option.isHidden);
  const index = options.findIndex(
    (option) =>
      option.selection.instanceId === props.selectedModel?.instanceId &&
      option.selection.model === props.selectedModel.model,
  );
  return (
    <SwipeChoice
      label={
        props.modelOption?.shortName ??
        props.modelOption?.label ??
        props.selectedModel?.model ??
        gt`Choose model`
      }
      labelAt={(i) => options[i]?.shortName ?? options[i]?.label ?? ""}
      accessibilityLabel={gt`Choose model`}
      onOpen={props.onOpen}
      disabled={props.disabled}
      count={options.length}
      index={index}
      onSelect={(next) => {
        const pressed = options[next];
        if (!pressed) return;
        const selection = pendingModelAfterPress({
          pressed,
          pressedIsApplied: false,
          ...(props.restoreSelection ? { restoreSelection: props.restoreSelection } : {}),
        });
        if (selection) applyModelSelection(props, selection);
      }}
    />
  );
}

export type InboxComposerSheetKind = "model" | "effort" | "access";

const BAR_HEIGHTS = [6, 9, 12, 15] as const;

export function resolveEffortBarLevel(
  descriptor: Extract<ProviderOptionDescriptor, { type: "select" }> | null,
  selectedValue: string | undefined,
  ultrathinkControlled: boolean,
): number {
  if (ultrathinkControlled) return 4;
  if (!descriptor) return 2;
  const choices = selectableChoices(descriptor);
  if (choices.length <= 1) return 2;
  const normalized = selectedValue?.toLowerCase() ?? "";
  if (normalized === "none" || normalized === "off" || normalized === "minimal") return 1;
  if (normalized === "low") return 1;
  if (normalized === "medium" || normalized === "standard" || normalized === "default") return 2;
  if (normalized === "high") return 3;
  if (
    normalized === "xhigh" ||
    normalized === "extra_high" ||
    normalized === "max" ||
    normalized === "ultrathink"
  ) {
    return 4;
  }
  const index = choices.findIndex((choice) => choice.id === selectedValue);
  if (index < 0) return 2;
  return Math.max(1, Math.min(4, Math.round(((index + 1) / choices.length) * 4)));
}

export function EffortSignalBars(props: { readonly level: number }) {
  return (
    <View className="h-[15px] flex-row items-end gap-[2px]">
      {BAR_HEIGHTS.map((height, index) => (
        <View
          key={height}
          style={{ width: 3, height, borderRadius: 1.5 }}
          className={index < props.level ? "bg-primary" : "bg-border"}
        />
      ))}
    </View>
  );
}

function effortChoiceIcon(choiceId: string, index: number, total: number): AppSymbolName {
  const id = choiceId.toLowerCase();
  if (id === "none" || id === "off" || id === "minimal" || id === "low") return "bolt.circle";
  if (id === "medium" || id === "standard" || id === "balanced") {
    return "gauge.with.dots.needle.50percent";
  }
  if (id === "high") return "brain";
  if (id === "xhigh" || id === "extra_high" || id === "max" || id === "ultrathink") {
    return "target";
  }
  if (index === 0) return "bolt.circle";
  if (index >= total - 1 && total >= 3) return "target";
  if (index === 1) return "gauge.with.dots.needle.50percent";
  return "brain";
}

function effortChoiceFallbackDescription(
  choiceId: string,
  index: number,
  total: number,
  gt: ReturnType<typeof useGT>,
): string | undefined {
  const id = choiceId.toLowerCase();
  if (id === "none" || id === "off") return gt`Fastest replies without extra reasoning`;
  if (id === "minimal" || id === "low") return gt`Quick questions and small edits`;
  if (id === "medium" || id === "standard" || id === "balanced") return gt`Everyday tasks`;
  if (id === "high") return gt`More time for complex work`;
  if (id === "xhigh" || id === "extra_high" || id === "max" || id === "ultrathink") {
    return gt`The most time for difficult problems`;
  }
  if (total === 2) {
    return index === 0 ? gt`Quick questions and small edits` : gt`More time for complex work`;
  }
  if (total === 3) {
    return index === 0
      ? gt`Quick questions and small edits`
      : index === 1
        ? gt`Everyday tasks`
        : gt`More time for complex work`;
  }
  return undefined;
}

export function permissionButtonIcon(mode: RuntimeMode): AppSymbolName {
  return mode === "full-access" ? "exclamationmark.shield.fill" : "checkmark.shield";
}

type SheetControl = Pick<ComponentProps<typeof ComposerSheet>, "isOpen" | "onClose" | "onClosed">;

function ModelPickerRow(props: {
  readonly option: ModelOption;
  readonly selected: boolean;
  readonly showProvider: boolean;
  readonly isFavorite: boolean;
  readonly favoritesLoaded: boolean;
  readonly surfaceColor: string;
  readonly onSelect: () => void;
  readonly onToggleFavorite: () => void;
}) {
  const gt = useGT();
  const badge = props.option.providerBadge;
  const providerSubtitle = props.showProvider && badge ? badge.displayName : null;

  return (
    <View className="relative mb-0.5 flex-row items-center rounded-[14px]">
      {props.selected ? (
        <View pointerEvents="none" className="absolute inset-0 rounded-[14px] bg-thread-selected" />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: props.selected }}
        onPress={props.onSelect}
        className="min-h-[48px] flex-1 flex-row items-center gap-3 px-3 py-2.5 active:opacity-70"
      >
        {badge?.showBadge ? (
          <ProviderInstanceIcon
            iconUrl={props.option.providerIconUrl}
            provider={props.option.providerDriver}
            displayName={badge.displayName}
            accentColor={badge.accentColor}
            showBadge
            surfaceColor={props.surfaceColor}
            size={22}
          />
        ) : (
          <ProviderIcon
            iconUrl={props.option.providerIconUrl}
            provider={props.option.providerDriver}
            size={22}
          />
        )}
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            className={
              props.selected
                ? "font-t3-semibold text-[15px] text-primary"
                : "font-t3-medium text-[15px] text-foreground"
            }
          >
            {props.option.label}
          </Text>
          {providerSubtitle ? (
            <Text numberOfLines={1} className="text-xs text-foreground-muted">
              {providerSubtitle}
            </Text>
          ) : null}
        </View>
        {props.selected ? (
          <SymbolView name="checkmark" size={17} tintColorClassName="accent-primary" />
        ) : null}
      </Pressable>
      {props.favoritesLoaded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            props.isFavorite
              ? gt`Remove ${{ model: props.option.label }} from favorites`
              : gt`Add ${{ model: props.option.label }} to favorites`
          }
          onPress={props.onToggleFavorite}
          className="mr-1 size-10 items-center justify-center rounded-xl active:opacity-60"
        >
          <SymbolView
            name={props.isFavorite ? "star.fill" : "star"}
            size={17}
            tintColorClassName={props.isFavorite ? "accent-primary" : "accent-icon-subtle"}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

function InboxModelSheetContent(props: {
  readonly surfaceColor: string;
  readonly sheet: SheetControl;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const locale = useLocale();
  const session = useThreadSettingsSession();
  const [providerTab, setProviderTab] = useState<string>("all");
  const [showOlder, setShowOlder] = useState(false);

  const groups = session.providerGroups;
  const activeGroups = useMemo(
    () =>
      providerTab === "all" ? groups : groups.filter((group) => group.providerKey === providerTab),
    [groups, providerTab],
  );
  const searching = session.searchQuery.trim().length > 0;
  const visibleModels = useMemo(() => {
    if (searching) {
      return searchCatalogModels(activeGroups, session.searchQuery, session.favoriteKeys);
    }
    return activeGroups.flatMap((group) => group.models.filter(isCatalogModelVisible));
  }, [activeGroups, searching, session.searchQuery, session.favoriteKeys]);

  const favorites = useMemo(
    () => visibleModels.filter((model) => session.favoriteKeys.has(model.key)),
    [visibleModels, session.favoriteKeys],
  );
  const nonFavorites = useMemo(
    () => visibleModels.filter((model) => !session.favoriteKeys.has(model.key)),
    [visibleModels, session.favoriteKeys],
  );
  const currentNonFavorites = useMemo(
    () =>
      searching || showOlder
        ? nonFavorites
        : nonFavorites.filter((model) => !model.isLegacy || session.isApplied(model)),
    [nonFavorites, searching, showOlder, session],
  );
  const hasHiddenOlder =
    !searching && nonFavorites.some((model) => model.isLegacy && !session.isApplied(model));
  const showProviderSubtitle = providerTab === "all" && groups.length > 1;
  const updateNotices = useMemo(
    () =>
      activeGroups
        .map((group) =>
          group.updateRequired
            ? formatProviderUpdateRequiredNotice(
                group.updateRequired,
                session.searchQuery,
                resolve,
                locale,
              )
            : null,
        )
        .filter((text): text is string => Boolean(text)),
    [activeGroups, session.searchQuery, resolve, locale],
  );

  return (
    <ComposerSheet {...props.sheet} title={gt`Choose a model`} tall>
      <View className="px-4 pb-2">
        <View className="h-11 flex-row items-center gap-2.5 rounded-[13px] bg-subtle px-3.5">
          <SymbolView name="magnifyingglass" size={17} tintColorClassName="accent-icon-muted" />
          <TextInput
            value={session.searchQuery}
            onChangeText={session.setSearchQuery}
            placeholder={gt`Search models`}
            placeholderTextColorClassName="accent-foreground-muted"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            className="flex-1 text-[15px] text-foreground"
          />
          {session.searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Clear model search`}
              onPress={() => session.setSearchQuery("")}
              className="size-7 items-center justify-center active:opacity-60"
            >
              <SymbolView
                name="xmark.circle.fill"
                size={17}
                tintColorClassName="accent-icon-subtle"
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {groups.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, gap: 6 }}
          className="shrink-0 grow-0"
        >
          {[
            { key: "all", label: gt`All` },
            ...groups.map((group) => ({ key: group.providerKey, label: group.providerLabel })),
          ].map((tab) => {
            const active = providerTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setProviderTab(tab.key);
                  if (tab.key !== "all") session.selectRail(tab.key);
                }}
                className="justify-center active:opacity-65"
              >
                <View className="relative flex-row items-center px-3.5 py-2">
                  {active ? (
                    <View
                      pointerEvents="none"
                      className="absolute inset-0 rounded-full bg-primary"
                    />
                  ) : null}
                  <Text
                    className={
                      active
                        ? "font-t3-semibold text-[13px] text-primary-foreground"
                        : "font-t3-medium text-[13px] text-foreground-muted"
                    }
                  >
                    {tab.label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <ScrollView
        className="shrink px-3"
        nestedScrollEnabled
        contentContainerStyle={{ paddingBottom: 8 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {favorites.length > 0 ? (
          <>
            <Text className="px-3 pt-2 pb-1.5 font-t3-semibold text-[11px] uppercase tracking-wider text-foreground-muted">
              {gt({ context: "section heading for favorite models" })`Favorites`}
            </Text>
            {favorites.map((option) => (
              <ModelPickerRow
                key={`fav:${option.key}`}
                option={option}
                selected={session.isApplied(option)}
                showProvider={showProviderSubtitle}
                isFavorite
                favoritesLoaded={session.favoritesLoaded}
                surfaceColor={props.surfaceColor}
                onSelect={() => {
                  Keyboard.dismiss();
                  session.pressModel(option);
                }}
                onToggleFavorite={() => session.toggleFavorite(option)}
              />
            ))}
          </>
        ) : null}

        {currentNonFavorites.length > 0 ? (
          <>
            <Text className="px-3 pt-3 pb-1.5 font-t3-semibold text-[11px] uppercase tracking-wider text-foreground-muted">
              {favorites.length > 0 ? gt`More models` : gt`Models`}
            </Text>
            {currentNonFavorites.map((option) => (
              <ModelPickerRow
                key={option.key}
                option={option}
                selected={session.isApplied(option)}
                showProvider={showProviderSubtitle}
                isFavorite={false}
                favoritesLoaded={session.favoritesLoaded}
                surfaceColor={props.surfaceColor}
                onSelect={() => {
                  Keyboard.dismiss();
                  session.pressModel(option);
                }}
                onToggleFavorite={() => session.toggleFavorite(option)}
              />
            ))}
          </>
        ) : null}

        {hasHiddenOlder ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowOlder((current) => !current)}
            className="mx-3 mt-1 mb-2 py-2.5 active:opacity-60"
          >
            <Text className="font-t3-medium text-[13px] text-primary">
              {showOlder
                ? gt({ context: "collapses the list of older models" })`Show less`
                : gt({ context: "expands the list of older models" })`Show more`}
            </Text>
          </Pressable>
        ) : null}

        {updateNotices.map((notice) => (
          <Text key={notice} className="px-3 py-2 text-xs text-foreground-muted">
            {notice}
          </Text>
        ))}

        {favorites.length === 0 && currentNonFavorites.length === 0 ? (
          <Text className="py-8 text-center text-[14px] text-foreground-muted">
            {searching ? gt`No matching models` : gt`No available models`}
          </Text>
        ) : null}
      </ScrollView>
    </ComposerSheet>
  );
}

function InboxEffortSheetContent(props: { readonly sheet: SheetControl }) {
  const gt = useGT();
  const session = useThreadSettingsSession();
  const primary = session.promptTraits.primarySelectDescriptor;
  const modelName = session.currentModelLabel ?? gt`this model`;
  const primaryControlled = Boolean(primary && session.promptTraits.ultrathinkPromptControlled);
  const primarySelected = primary
    ? primaryControlled
      ? "ultrathink"
      : getProviderOptionCurrentValue(
          primary,
          session.displayedModelSelection,
          session.reportedModelSelection,
        )
    : undefined;
  const primaryChoices = primary ? selectableChoices(primary) : [];
  const secondaryDescriptors = session.displayedDescriptors.filter(
    (descriptor) => descriptor.id !== primary?.id,
  );

  return (
    <ComposerSheet
      {...props.sheet}
      title={primary?.label ?? gt`Reasoning effort`}
      intro={primary ? gt`How long should ${{ model: modelName }} spend thinking?` : undefined}
    >
      <ScrollView
        className="shrink px-3"
        nestedScrollEnabled
        contentContainerStyle={{ paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}
      >
        {primary
          ? primaryChoices.map((choice, index) => {
              const selected = choice.id === primarySelected;
              const description =
                choice.description ??
                effortChoiceFallbackDescription(choice.id, index, primaryChoices.length, gt);
              return (
                <View key={choice.id} className="relative mb-1 rounded-[14px]">
                  {selected ? (
                    <View
                      pointerEvents="none"
                      className="absolute inset-0 rounded-[14px] bg-thread-selected"
                    />
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      if (session.promptTraits.ultrathinkInBodyText) {
                        Dialog.alert(
                          gt`Reasoning controlled by prompt`,
                          gt`Your prompt contains "ultrathink" in the text. Remove it to change this option.`,
                        );
                        return;
                      }
                      void Haptics.selectionAsync();
                      session.applyOptionChange(primary.id, choice.id);
                      props.sheet.onClose();
                    }}
                    className="min-h-[54px] flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-70"
                  >
                    <SymbolView
                      name={effortChoiceIcon(choice.id, index, primaryChoices.length)}
                      size={20}
                      tintColorClassName={selected ? "accent-primary" : "accent-icon-muted"}
                    />
                    <View className="min-w-0 flex-1">
                      <Text
                        className={
                          selected
                            ? "font-t3-semibold text-[15px] text-primary"
                            : "font-t3-medium text-[15px] text-foreground"
                        }
                      >
                        {choice.label}
                      </Text>
                      {description ? (
                        <Text className="mt-0.5 text-xs leading-[17px] text-foreground-muted">
                          {description}
                        </Text>
                      ) : null}
                    </View>
                    {selected ? (
                      <SymbolView name="checkmark" size={17} tintColorClassName="accent-primary" />
                    ) : null}
                  </Pressable>
                </View>
              );
            })
          : null}

        {secondaryDescriptors.length > 0 ? (
          <View className={primary ? "mt-2 border-t border-border-subtle pt-3" : undefined}>
            {secondaryDescriptors.map((descriptor) => {
              if (descriptor.type === "boolean") {
                return (
                  <View
                    key={descriptor.id}
                    className="min-h-[50px] flex-row items-center justify-between gap-3 px-3.5 py-2"
                  >
                    <Text className="flex-1 font-t3-medium text-[15px] text-foreground">
                      {descriptor.label}
                    </Text>
                    <ThemedSwitch
                      value={descriptor.currentValue ?? false}
                      onValueChange={(value) => session.applyOptionChange(descriptor.id, value)}
                    />
                  </View>
                );
              }
              const selectedValue = getProviderOptionCurrentValue(
                descriptor,
                session.displayedModelSelection,
                session.reportedModelSelection,
              );
              const choices = selectableChoices(descriptor);
              return (
                <View key={descriptor.id} className="mb-2">
                  <Text className="px-3.5 pt-1 pb-1.5 font-t3-semibold text-[11px] uppercase tracking-wider text-foreground-muted">
                    {descriptor.label}
                  </Text>
                  {choices.map((choice) => {
                    const selected = choice.id === selectedValue;
                    return (
                      <View key={choice.id} className="relative mb-0.5 rounded-[14px]">
                        {selected ? (
                          <View
                            pointerEvents="none"
                            className="absolute inset-0 rounded-[14px] bg-thread-selected"
                          />
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            session.applyOptionChange(descriptor.id, choice.id);
                            props.sheet.onClose();
                          }}
                          className="min-h-[46px] flex-row items-center justify-between gap-3 px-3.5 py-2 active:opacity-70"
                        >
                          <View className="min-w-0 flex-1">
                            <Text
                              className={
                                selected
                                  ? "font-t3-semibold text-[15px] text-primary"
                                  : "font-t3-medium text-[15px] text-foreground"
                              }
                            >
                              {choice.label}
                            </Text>
                            {choice.description ? (
                              <Text className="mt-0.5 text-xs text-foreground-muted">
                                {choice.description}
                              </Text>
                            ) : null}
                          </View>
                          {selected ? (
                            <SymbolView
                              name="checkmark"
                              size={17}
                              tintColorClassName="accent-primary"
                            />
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </ComposerSheet>
  );
}

function InboxAccessSheetContent(props: { readonly sheet: SheetControl }) {
  const gt = useGT();
  const m = useMessages();
  const session = useThreadSettingsSession();

  return (
    <ComposerSheet
      {...props.sheet}
      title={gt`Permissions`}
      intro={gt`Choose when the agent should ask in this chat.`}
    >
      <ScrollView
        className="shrink px-3"
        nestedScrollEnabled
        contentContainerStyle={{ paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}
      >
        {session.runtimeModeChoices.map((choice) => {
          const selected = choice.mode === session.runtimeMode;
          const disabled = choice.disabledReason !== undefined;
          return (
            <View
              key={choice.mode}
              className={cn("relative mb-1 rounded-[14px]", disabled && "opacity-45")}
            >
              {selected ? (
                <View
                  pointerEvents="none"
                  className="absolute inset-0 rounded-[14px] bg-thread-selected"
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => {
                  void Haptics.selectionAsync();
                  session.onUpdateRuntimeMode(choice.mode);
                  props.sheet.onClose();
                }}
                className="min-h-[56px] flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-70"
              >
                <SymbolView
                  name={permissionButtonIcon(choice.mode)}
                  size={20}
                  tintColorClassName={selected ? "accent-primary" : "accent-icon-muted"}
                />
                <View className="min-w-0 flex-1">
                  <Text
                    className={
                      selected
                        ? "font-t3-semibold text-[15px] text-primary"
                        : "font-t3-medium text-[15px] text-foreground"
                    }
                  >
                    {m(choice.label)}
                  </Text>
                  <Text className="mt-0.5 text-xs leading-[17px] text-foreground-muted">
                    {choice.disabledReason ?? m(choice.description)}
                  </Text>
                </View>
                {selected ? (
                  <SymbolView name="checkmark" size={17} tintColorClassName="accent-primary" />
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </ComposerSheet>
  );
}

/** `onClose` runs once the sheet has slid away, so the owner can unmount it. */
export function InboxComposerSheetHost(
  props: ThreadSettingsSessionProps & {
    readonly kind: InboxComposerSheetKind;
    readonly surfaceColor: string;
  },
) {
  const { kind, surfaceColor, onClose: onClosed, ...sessionProps } = props;
  const [isOpen, setIsOpen] = useState(true);
  const sheet: SheetControl = { isOpen, onClose: () => setIsOpen(false), onClosed };
  return (
    <ThreadSettingsSessionProvider {...sessionProps} onClose={sheet.onClose}>
      {kind === "model" ? (
        <InboxModelSheetContent surfaceColor={surfaceColor} sheet={sheet} />
      ) : kind === "effort" ? (
        <InboxEffortSheetContent sheet={sheet} />
      ) : (
        <InboxAccessSheetContent sheet={sheet} />
      )}
    </ThreadSettingsSessionProvider>
  );
}

export function resolvePrimaryEffortDisplay(input: {
  readonly descriptor: Extract<ProviderOptionDescriptor, { type: "select" }> | null;
  readonly ultrathinkControlled: boolean;
  readonly selection: ModelSelection | null;
  readonly reportedSelection?: ModelSelection | null | undefined;
}): { readonly label: string; readonly level: number } | null {
  if (!input.descriptor) return null;
  const rawValue = input.ultrathinkControlled
    ? "ultrathink"
    : getProviderOptionCurrentValue(
        input.descriptor,
        input.selection,
        input.reportedSelection ?? null,
      );
  const selectedValue = typeof rawValue === "string" ? rawValue : undefined;
  const label = input.ultrathinkControlled
    ? "Ultrathink"
    : getProviderOptionCurrentLabel(
        input.descriptor,
        input.selection,
        input.reportedSelection ?? null,
      );
  return {
    label: label ?? input.descriptor.label,
    level: resolveEffortBarLevel(input.descriptor, selectedValue, input.ultrathinkControlled),
  };
}

export function InboxComposerControls(props: {
  readonly modelOption: ModelOption | null;
  readonly selection: ModelSelection;
  readonly reportedSelection?: ModelSelection | null | undefined;
  readonly prompt: string;
  readonly runtimeMode: RuntimeMode;
  readonly planning: boolean;
  readonly onTogglePlan: (() => void) | undefined;
  readonly planDisabled?: boolean;
  readonly compact?: boolean;
  readonly compactControl?: ReactNode;
  readonly large?: boolean;
  readonly onOpenSheet: (kind: InboxComposerSheetKind) => void;
  readonly usageLimitsOpen: boolean;
  readonly onUsageLimits: (() => void) | undefined;
}) {
  const gt = useGT();
  const descriptors = resolveProviderOptionDescriptors({
    capabilities: props.modelOption?.capabilities,
    selections: props.selection.options,
  });
  const traits = getPromptControlledTraits(descriptors, props.prompt);
  const primaryEffort = resolvePrimaryEffortDisplay({
    descriptor: traits.primarySelectDescriptor,
    ultrathinkControlled: traits.ultrathinkPromptControlled,
    selection: props.selection,
    reportedSelection: props.reportedSelection,
  });
  const showEffortControl = descriptors.length > 0;
  const accessElevated = props.runtimeMode !== "approval-required";
  return (
    <>
      {showEffortControl ? (
        <View className="shrink-0">
          <ComposerInlineControl
            size={props.large ? "large" : "regular"}
            accessibilityLabel={
              primaryEffort
                ? gt`Reasoning effort, ${{ level: primaryEffort.label }}`
                : gt`Model options`
            }
            renderIcon={() => <EffortSignalBars level={primaryEffort?.level ?? 2} />}
            label={primaryEffort?.label ?? gt`Options`}
            onPress={() => props.onOpenSheet("effort")}
          />
        </View>
      ) : null}
      <View className="flex-1" />
      {props.compactControl}
      {props.onTogglePlan ? (
        <View className="relative">
          {props.planning ? (
            <View
              pointerEvents="none"
              className="absolute inset-0 rounded-2xl bg-thread-selected"
            />
          ) : null}
          <ComposerInlineControl
            icon="checklist"
            label={gt`Plan`}
            iconOnly={!!props.compactControl || props.compact || showEffortControl}
            selected={props.planning}
            disabled={props.planDisabled ?? false}
            showChevron={false}
            onPress={props.onTogglePlan}
          />
        </View>
      ) : null}
      <View className="relative">
        {accessElevated ? (
          <View pointerEvents="none" className="absolute inset-0 rounded-2xl bg-thread-selected" />
        ) : null}
        <ComposerInlineControl
          icon={permissionButtonIcon(props.runtimeMode)}
          label={gt`Permissions`}
          iconOnly
          selected={accessElevated}
          showChevron={false}
          onPress={() => props.onOpenSheet("access")}
        />
      </View>
      {props.onUsageLimits ? (
        <ComposerInlineControl
          icon="chart.bar.xaxis"
          label={props.usageLimitsOpen ? gt`Dismiss usage limits` : gt`Usage limits`}
          selected={props.usageLimitsOpen}
          iconOnly
          showChevron={false}
          onPress={props.onUsageLimits}
        />
      ) : null}
    </>
  );
}

import { AsyncResult } from "effect/reactivity";
import * as Haptics from "expo-haptics";
import { TextInputWrapper } from "expo-paste-input";
import { useGT, useMessages } from "gt-react-native";
import { use, useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  useWindowDimensions,
  Pressable,
  ScrollView,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { SwipeChoice } from "../threads/SwipeChoice";

import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { availableScratchWorkspaceRoot } from "@t3tools/client-runtime/operations/projects";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  CommandId,
  DEFAULT_PROVIDER_INTERACTION_MODE,
  DEFAULT_RUNTIME_MODE,
  MessageId,
  ThreadId,
  type EnvironmentId,
  type ModelSelection,
  type RuntimeMode,
  type ManagedPolicySummary,
  type UsageLimitsReport,
} from "@t3tools/contracts";
import { trimMessageText } from "@t3tools/shared/model";

import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { collectProviderUsageLimits, hasProviderUsageLimits } from "@t3tools/shared/usageLimits";

import { ComposerAttachmentThumbnail } from "../../components/ComposerAttachmentStrip";
import { ProjectFavicon } from "../../components/ProjectFavicon";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { useHardwareBack } from "../../lib/backHandler";
import { makeTurnCommandMetadata } from "../../lib/commandMetadata";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import {
  type ModelOption,
  buildModelOptions,
  groupByProvider,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
  resolveSelectableModelSelection,
  serverConfigForCwd,
} from "../../lib/modelOptions";
import { useNativePaste } from "../../lib/useNativePaste";
import { useServerConfigs } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";
import { useAtomCommand } from "../../state/use-atom-command";
import { useComposerAttachmentActions } from "../../state/use-composer-attachment-actions";
import {
  clearComposerDraftContent,
  getComposerDraftSnapshot,
  removeComposerDraftAttachment,
  setComposerDraftText,
  setStickyComposerModelSelection,
  useComposerDraft,
  useComposerDraftResetGeneration,
  useStickyComposerModelSelection,
} from "../../state/use-composer-drafts";
import {
  rememberModelOptions,
  withRememberedModelOptions,
} from "../../state/use-model-option-memory";
import { useWorkspaceEnvironments } from "../../state/workspace";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { AndroidTabBarInsetContext } from "../layout/workspace/android-tab-bar-inset";
import { ComposerAttachmentButton } from "../threads/ComposerAttachmentButton";
import { ComposerSheet } from "../threads/ComposerSheet";
import { ComposerUsageLimits } from "../threads/ComposerUsageLimits";
import {
  FavoriteModelSwipe,
  InboxComposerControls,
  InboxComposerSheetHost,
  type InboxComposerSheetKind,
} from "../threads/InboxComposerSheets";
import {
  getProjectScopeSelectionTarget,
  resolveNewTaskScratchOption,
} from "../threads/new-task-project-selection";
import {
  compatibleRuntimeModeForChoices,
  resolveNewThreadRuntimeMode,
  runtimeModeChoicesForSupportedModes,
} from "../threads/thread-settings-options";
import { ChatRecordingButton, useChatRecordingBusy } from "../voice-input/ChatRecording";
import { useSubmitAfterNativeImages } from "../threads/useSubmitAfterNativeImages";
import type { HomeQuickComposerProps } from "./HomeQuickComposer";

const HOME_QUICK_CHAT_DRAFT_KEY = "home-quick-chat";
const COMPOSER_BOTTOM_GAP = 6;

function quickChatRuntimeMode(
  override: RuntimeMode | undefined,
  defaultMode: RuntimeMode | undefined,
  policy: ManagedPolicySummary | undefined,
  supportedModes: ReadonlyArray<RuntimeMode> | undefined,
) {
  const mode = resolveNewThreadRuntimeMode(override, defaultMode ?? DEFAULT_RUNTIME_MODE, policy);
  return compatibleRuntimeModeForChoices(mode, runtimeModeChoicesForSupportedModes(supportedModes));
}

export function HomeQuickComposer(props: HomeQuickComposerProps) {
  const gt = useGT();
  const m = useMessages();
  const { height } = useWindowDimensions();
  const tabBarInset = use(AndroidTabBarInsetContext);
  const { themeAppearance, themeVariables: colors } = useAppearancePreferences();
  const dark = themeAppearance === "dark";
  const serverConfigs = useServerConfigs();
  const workspaceEnvironments = useWorkspaceEnvironments();
  const openScratch = useAtomCommand(projectEnvironment.openScratch, { reportFailure: false });
  const stickyModel = useStickyComposerModelSelection();

  const draft = useComposerDraft(HOME_QUICK_CHAT_DRAFT_KEY);
  const readResetGeneration = useComposerDraftResetGeneration(HOME_QUICK_CHAT_DRAFT_KEY);
  const inputRef = useRef<TextInputInstance>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Android keeps focus after the keyboard closes
  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidHide", () => {
      if (inputRef.current?.isFocused()) inputRef.current.blur();
    });
    return () => subscription.remove();
  }, []);
  const [expanded, setExpanded] = useState(false);
  const [selectedProject, setSelectedProject] = useState<EnvironmentProject | null>(null);
  const [selectedModelOverride, setSelectedModelOverride] = useState<ModelSelection | null>(null);
  const [projectSheet, setProjectSheet] = useState<"closed" | "open" | "closing">("closed");
  const focusAfterProjectSheet = useRef(false);
  const [sheet, setSheet] = useState<InboxComposerSheetKind | null>(null);
  const [runtimeOverride, setRuntimeOverride] = useState<{
    environmentId: EnvironmentId;
    mode: RuntimeMode;
  }>();
  const [planning, setPlanning] = useState(false);
  const [usageReport, setUsageReport] = useState<UsageLimitsReport | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const connectedEnvironmentIds = useMemo(
    () =>
      new Set(
        workspaceEnvironments
          .filter((environment) => environment.connectionState === "connected")
          .map((environment) => environment.environmentId),
      ),
    [workspaceEnvironments],
  );

  const scratchOption = useMemo(
    () =>
      resolveNewTaskScratchOption({
        environments: workspaceEnvironments,
        serverConfigs,
        selectedEnvironmentId: props.selectedEnvironmentId,
      }),
    [workspaceEnvironments, serverConfigs, props.selectedEnvironmentId],
  );

  const fallbackEnvironmentId = useMemo<EnvironmentId | null>(() => {
    if (selectedProject) return selectedProject.environmentId;
    if (scratchOption) return scratchOption.environmentId;
    if (props.selectedEnvironmentId && connectedEnvironmentIds.has(props.selectedEnvironmentId)) {
      return props.selectedEnvironmentId;
    }
    return (
      workspaceEnvironments.find((env) => env.connectionState === "connected")?.environmentId ??
      workspaceEnvironments[0]?.environmentId ??
      null
    );
  }, [
    selectedProject,
    scratchOption,
    props.selectedEnvironmentId,
    connectedEnvironmentIds,
    workspaceEnvironments,
  ]);

  const rawServerConfig = fallbackEnvironmentId
    ? (serverConfigs.get(fallbackEnvironmentId) ?? null)
    : null;
  const serverConfig = useMemo(
    () =>
      serverConfigForCwd(
        rawServerConfig,
        selectedProject?.workspaceRoot ?? rawServerConfig?.scratchWorkspaceRoot ?? null,
      ),
    [rawServerConfig, selectedProject?.workspaceRoot],
  );

  const projectSettings =
    serverConfig && selectedProject
      ? resolveProjectSettings(serverConfig.settings, selectedProject.id, selectedProject).settings
      : serverConfig?.settings;
  const explicitModelSelection = useMemo(
    () =>
      resolveSelectableModelSelection(
        serverConfig,
        selectedModelOverride,
        selectedProject?.id ?? null,
      ),
    [serverConfig, selectedModelOverride, selectedProject?.id],
  );
  const projectDefaultModelSelection = useMemo(
    () =>
      resolveDefaultableModelSelection(
        serverConfig,
        projectSettings?.defaultModelSelection ?? null,
        selectedProject?.id ?? null,
      ),
    [serverConfig, projectSettings?.defaultModelSelection, selectedProject?.id],
  );
  const stickyModelSelection = useMemo(
    () => resolveDefaultableModelSelection(serverConfig, stickyModel, selectedProject?.id ?? null),
    [serverConfig, stickyModel, selectedProject?.id],
  );

  const modelOptions = useMemo(
    () =>
      buildModelOptions(
        serverConfig,
        explicitModelSelection ?? projectDefaultModelSelection ?? stickyModelSelection,
        undefined,
        selectedProject?.id ?? null,
      ),
    [
      serverConfig,
      explicitModelSelection,
      projectDefaultModelSelection,
      stickyModelSelection,
      selectedProject?.id,
    ],
  );
  const providerGroups = useMemo(() => groupByProvider(modelOptions), [modelOptions]);

  const resolvedModelSelection = useMemo<ModelSelection | null>(
    () =>
      resolveNewTaskModelSelection({
        draftSelection: explicitModelSelection,
        projectDefaultSelection: projectDefaultModelSelection,
        stickySelection: stickyModelSelection,
        modelOptions,
      }) ??
      modelOptions[0]?.selection ??
      null,
    [explicitModelSelection, projectDefaultModelSelection, stickyModelSelection, modelOptions],
  );

  const selectedModelOption = useMemo(() => {
    if (!resolvedModelSelection) return modelOptions[0] ?? null;
    return (
      modelOptions.find(
        (option) =>
          option.selection.instanceId === resolvedModelSelection.instanceId &&
          option.selection.model === resolvedModelSelection.model,
      ) ??
      modelOptions[0] ??
      null
    );
  }, [modelOptions, resolvedModelSelection]);

  const pickableProjects = useMemo(
    () =>
      props.projectScopes
        .filter((scope) => !scope.representative.isScratch)
        .map((scope) => ({
          scope,
          target: getProjectScopeSelectionTarget(
            scope,
            props.selectedEnvironmentId,
            connectedEnvironmentIds,
          ),
        })),
    [props.projectScopes, props.selectedEnvironmentId, connectedEnvironmentIds],
  );

  const { onPickDraftMedia, onPickDraftFiles, onNativePasteImages } = useComposerAttachmentActions({
    draftKey: HOME_QUICK_CHAT_DRAFT_KEY,
    serverConfig,
    locked: submitting,
    inlineImages: false,
  });

  const recordingBusy = useChatRecordingBusy(HOME_QUICK_CHAT_DRAFT_KEY);
  const nativePaste = useSubmitAfterNativeImages({
    draftKey: HOME_QUICK_CHAT_DRAFT_KEY,
    readResetGeneration,
    blocked: submitting || recordingBusy,
    onPasteImages: onNativePasteImages,
    onSubmit: () => void submitMessage(),
  });
  const paste = useNativePaste((uris) => {
    if (submitting) return;
    setExpanded(true);
    void nativePaste.pasteImages(uris);
  });

  const hasContent = trimMessageText(draft.text).length > 0 || draft.attachments.length > 0;
  const selectedProvider = serverConfig?.providers.find(
    (provider) => provider.instanceId === resolvedModelSelection?.instanceId,
  );
  const supportsPlan = !!selectedProvider && selectedProvider.showInteractionModeToggle !== false;
  const draftMode =
    runtimeOverride?.environmentId === fallbackEnvironmentId ? runtimeOverride.mode : undefined;
  const runtimeMode = quickChatRuntimeMode(
    draftMode,
    projectSettings?.defaultRuntimeMode,
    serverConfig?.managedPolicy,
    selectedProvider?.supportedRuntimeModes,
  );
  const isSelectedProject = (project: EnvironmentProject | null) =>
    project === null
      ? selectedProject === null
      : selectedProject !== null &&
        selectedProject.environmentId === project.environmentId &&
        selectedProject.id === project.id;
  const selectProject = (project: EnvironmentProject | null) => {
    if (!isSelectedProject(project)) {
      setRuntimeOverride(undefined);
      setUsageReport(null);
    }
    setSelectedProject(project);
  };
  const projectIndex = pickableProjects.findIndex(({ target }) => isSelectedProject(target)) + 1;
  const modelPicker = {
    environmentId: fallbackEnvironmentId,
    cwd: selectedProject?.workspaceRoot ?? rawServerConfig?.scratchWorkspaceRoot ?? null,
    providerGroups,
    selectedModel: resolvedModelSelection,
    restoreSelection: withRememberedModelOptions,
    onSelectModel: (option: ModelOption) => {
      const next = option.selection;
      rememberModelOptions(next.instanceId, next.model, next.options ?? []);
      setSelectedModelOverride(next);
      setStickyComposerModelSelection(next);
      setUsageReport(null);
    },
    runtimeMode,
    onUpdateRuntimeMode: (mode: RuntimeMode) => {
      if (fallbackEnvironmentId) setRuntimeOverride({ environmentId: fallbackEnvironmentId, mode });
    },
  };
  const openSheet = (kind: InboxComposerSheetKind) => {
    Keyboard.dismiss();
    setSheet(kind);
  };
  const toggleUsageLimits = () => {
    if (usageReport) {
      setUsageReport(null);
      return;
    }
    if (!resolvedModelSelection || !serverConfig) return;
    const report = collectProviderUsageLimits(
      resolvedModelSelection.instanceId,
      serverConfig.providers,
      serverConfig.usageLimitSources ?? [],
      Date.now(),
      resolvedModelSelection.model,
    );
    if (!report) {
      Dialog.alert(
        gt`Usage limits unavailable`,
        gt`This provider does not currently report limits.`,
      );
      return;
    }
    Keyboard.dismiss();
    setUsageReport(report);
  };

  const collapseComposer = () => {
    inputRef.current?.blur();
    Keyboard.dismiss();
    setUsageReport(null);
    setExpanded(false);
  };

  useHardwareBack(props.visible && expanded && projectSheet === "closed" && sheet === null, () => {
    if (usageReport) setUsageReport(null);
    else collapseComposer();
    return true;
  });

  // Android can reveal Chats before JS sees the tab change. Keep the bar in that pane,
  // but gate sheets and dialogs separately because they render outside it.
  if (workspaceEnvironments.length === 0) return null;

  const resolveDestinationProject = async (): Promise<EnvironmentProject | null> => {
    if (selectedProject) return selectedProject;
    const targetEnvironmentId = scratchOption?.environmentId ?? fallbackEnvironmentId;
    if (!targetEnvironmentId) return null;

    const existingScratch = props.projects.find(
      (project) =>
        project.environmentId === targetEnvironmentId &&
        project.isScratch &&
        project.archivedAt == null,
    );
    if (existingScratch) return existingScratch;

    const env = workspaceEnvironments.find((item) => item.environmentId === targetEnvironmentId);
    const hasScratchRoot =
      env &&
      availableScratchWorkspaceRoot(env.connectionState, serverConfigs.get(targetEnvironmentId)) !==
        null;
    if (!hasScratchRoot) {
      Dialog.alert(
        gt`Could not start without a project`,
        gt`Choose a project to start a chat on this machine.`,
      );
      setProjectSheet("open");
      return null;
    }

    const result = await openScratch({ environmentId: targetEnvironmentId, input: {} });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        Dialog.alert(
          gt`Could not start without a project`,
          errorDisplayMessage(error, m) ??
            gt`The folder for threads without a project could not be created.`,
        );
      }
      return null;
    }
    return result.value;
  };

  const submitMessage = async () => {
    const snapshot = getComposerDraftSnapshot(HOME_QUICK_CHAT_DRAFT_KEY);
    const text = trimMessageText(snapshot.text);
    if (text.length === 0 && snapshot.attachments.length === 0) {
      return;
    }

    setSubmitting(true);
    const runSubmit = async () => {
      const destination = await resolveDestinationProject();
      if (!destination) return;
      const destConfig = serverConfigForCwd(
        serverConfigs.get(destination.environmentId) ?? null,
        destination.workspaceRoot,
      );
      const destExplicit = resolveSelectableModelSelection(
        destConfig,
        resolvedModelSelection,
        destination.id,
      );
      const destSettings = destConfig
        ? resolveProjectSettings(destConfig.settings, destination.id, destination).settings
        : null;
      const destDefault = resolveDefaultableModelSelection(
        destConfig,
        destSettings?.defaultModelSelection ?? null,
        destination.id,
      );
      const destSticky = resolveDefaultableModelSelection(destConfig, stickyModel, destination.id);
      const destOptions = buildModelOptions(
        destConfig,
        destExplicit ?? destDefault ?? destSticky,
        undefined,
        destination.id,
      );
      const modelSelection = resolveNewTaskModelSelection({
        draftSelection: destExplicit,
        projectDefaultSelection: destDefault,
        stickySelection: destSticky,
        modelOptions: destOptions,
      });
      if (!modelSelection) {
        Dialog.alert(
          gt`No model available`,
          gt`Open settings to connect a model provider before starting a chat.`,
        );
        return;
      }

      const metadata = makeTurnCommandMetadata();
      const destinationProvider = destConfig?.providers.find(
        (provider) => provider.instanceId === modelSelection.instanceId,
      );
      const sendPlan =
        planning &&
        supportsPlan &&
        destinationProvider?.instanceId === selectedProvider.instanceId &&
        destinationProvider.showInteractionModeToggle !== false;
      const queued = await settlePromise(() =>
        enqueueThreadOutboxMessage({
          environmentId: destination.environmentId,
          threadId: ThreadId.make(metadata.threadId),
          messageId: MessageId.make(metadata.messageId),
          commandId: CommandId.make(metadata.commandId),
          text,
          attachments: snapshot.attachments,
          context: snapshot.context,
          modelSelection,
          runtimeMode: quickChatRuntimeMode(
            draftMode,
            destSettings?.defaultRuntimeMode,
            destConfig?.managedPolicy,
            destinationProvider?.supportedRuntimeModes,
          ),
          interactionMode: sendPlan ? "plan" : DEFAULT_PROVIDER_INTERACTION_MODE,
          creation: {
            projectId: destination.id,
            projectTitle: destination.title,
            projectCwd: destination.workspaceRoot,
            workspaceMode: "local",
            branch: null,
            worktreePath: null,
          },
          createdAt: metadata.createdAt,
        }),
      );
      if (AsyncResult.isFailure(queued)) {
        const error = squashAtomCommandFailure(queued);
        Dialog.alert(
          gt`Could not start chat`,
          errorDisplayMessage(error, m) ?? gt`The message could not be queued.`,
        );
        return;
      }

      clearComposerDraftContent(HOME_QUICK_CHAT_DRAFT_KEY, {
        clearModelSelection: false,
        clearWorkspaceSelection: true,
        deferAttachmentCleanup: true,
      });
      setUsageReport(null);
      setSelectedProject(null);
      setPlanning(false);
      setRuntimeOverride(undefined);
      setExpanded(false);
      inputRef.current?.blur();
      Keyboard.dismiss();

      props.onOpenThread({
        environmentId: String(destination.environmentId),
        threadId: metadata.threadId,
      });
    };
    await runSubmit().finally(() => setSubmitting(false));
  };

  const composerPanel = colors["--color-screen"];
  const actionCircleColor = colors["--color-primary"];
  const chipBg = dark ? "#29292d" : "#f6f6f7";
  const chipTextColor = dark ? "#d3d3d9" : "#52525b";
  const keyboardOffset = Math.max(0, tabBarInset - 6);

  return (
    <>
      {props.visible && usageReport ? (
        <Pressable
          className="absolute inset-0 bg-black/30"
          accessibilityRole="button"
          accessibilityLabel={gt`Close`}
          onPress={() => setUsageReport(null)}
        />
      ) : null}
      <KeyboardStickyView
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
        offset={{ closed: 0, opened: keyboardOffset }}
      >
        <View
          onLayout={(event) => props.onHeightChange?.(event.nativeEvent.layout.height)}
          className="px-[14px]"
          style={{ paddingTop: 12, paddingBottom: COMPOSER_BOTTOM_GAP }}
        >
          {/* Soft fade across the upper half of the bar, solid screen color underneath so rows never peek. */}
          <View
            className="absolute left-0 right-0 top-0"
            style={{
              height: 40,
              experimental_backgroundImage: `linear-gradient(to bottom, transparent 0%, ${themeColorWithAlpha(composerPanel, 0.35)} 40%, ${themeColorWithAlpha(composerPanel, 0.85)} 76%, ${composerPanel} 100%)`,
            }}
            pointerEvents="none"
          />
          <View
            className="absolute left-0 right-0"
            // Past the edge, so rounding never leaves a row of list pixels above the tab bar.
            style={{ top: 39, bottom: -1, backgroundColor: composerPanel }}
            pointerEvents="none"
          />

          {props.visible && usageReport && fallbackEnvironmentId ? (
            <View className="pb-2">
              <ComposerUsageLimits
                report={usageReport}
                environmentId={fallbackEnvironmentId}
                maxHeight={Math.min(360, height * 0.4)}
                onClose={() => setUsageReport(null)}
              />
            </View>
          ) : null}
          <View
            style={{
              backgroundColor: colors["--color-composer-surface"],
              borderColor: colors["--color-composer-border"],
              borderWidth: 1,
              borderRadius: expanded ? 24 : 28,
              paddingHorizontal: 5,
              paddingVertical: 4,
              elevation: dark ? 2 : 3,
              shadowColor: "#000000",
              shadowOpacity: dark ? 0.25 : 0.06,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 2 },
            }}
          >
            {draft.attachments.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 7, paddingTop: 5, gap: 6 }}
              >
                {draft.attachments.map((attachment) => (
                  <View
                    key={attachment.id}
                    className="flex-row items-center gap-1 rounded-2xl pl-1"
                    style={{ backgroundColor: chipBg }}
                  >
                    {attachment.type === "image" || attachment.mimeType === "audio/mp4" ? (
                      <ComposerAttachmentThumbnail
                        attachment={attachment}
                        size={42}
                        borderRadius={12}
                      />
                    ) : (
                      <Text
                        numberOfLines={1}
                        className="max-w-[180px] pl-2 text-sm"
                        style={{ color: chipTextColor }}
                      >
                        {attachment.name}
                      </Text>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={gt`Remove attachment`}
                      onPress={() =>
                        removeComposerDraftAttachment(HOME_QUICK_CHAT_DRAFT_KEY, attachment.id)
                      }
                      className="size-[40px] items-center justify-center active:opacity-70"
                    >
                      <SymbolView
                        name="xmark"
                        size={14}
                        tintColor={chipTextColor}
                        type="monochrome"
                      />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            <View className="min-h-[44px] flex-row items-end">
              <ComposerAttachmentButton
                disabled={submitting}
                supportsFiles={serverConfig?.environment.capabilities.fileAttachments !== undefined}
                onPickMedia={onPickDraftMedia}
                onPickFiles={onPickDraftFiles}
              />

              <TextInputWrapper style={{ flex: 1, minWidth: 0 }} onPaste={paste}>
                <TextInput
                  ref={inputRef}
                  value={draft.text}
                  onChangeText={(text) => {
                    setComposerDraftText(HOME_QUICK_CHAT_DRAFT_KEY, text);
                    if (!expanded && text.length > 0) setExpanded(true);
                  }}
                  onFocus={() => {
                    setUsageReport(null);
                    setExpanded(true);
                  }}
                  multiline
                  editable={!submitting}
                  cursorColor={colors["--color-foreground"]}
                  placeholder={gt`Start a new chat`}
                  placeholderTextColor={colors["--color-foreground-muted"]}
                  accessibilityLabel={gt`Quick chat`}
                  returnKeyType="default"
                  style={{
                    minHeight: 44,
                    maxHeight: 130,
                    paddingVertical: 11,
                    paddingHorizontal: 2,
                    fontSize: 16,
                    lineHeight: 22,
                    color: colors["--color-foreground"],
                    textAlignVertical: "center",
                  }}
                />
              </TextInputWrapper>
              <ChatRecordingButton
                draftKey={HOME_QUICK_CHAT_DRAFT_KEY}
                disabled={submitting || !props.visible || nativePaste.pendingImages > 0}
                supportsFiles={serverConfig?.environment.capabilities.fileAttachments !== undefined}
                existingCount={draft.attachments.length}
              />

              {!recordingBusy && (hasContent || nativePaste.pendingImages > 0 || submitting) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={gt`Send message`}
                  disabled={submitting}
                  onPress={() => {
                    if (!nativePaste.deferSend()) void submitMessage();
                  }}
                  className="h-[44px] w-[42px] shrink-0 items-center justify-center active:opacity-75"
                >
                  <View
                    className="size-[36px] items-center justify-center rounded-full"
                    style={{ backgroundColor: actionCircleColor }}
                  >
                    {submitting || nativePaste.pendingImages > 0 ? (
                      <AppActivityIndicator
                        size="small"
                        color={colors["--color-primary-foreground"]}
                      />
                    ) : (
                      <SymbolView
                        name="arrow.up"
                        size={19}
                        weight="semibold"
                        tintColor={colors["--color-primary-foreground"]}
                        type="monochrome"
                      />
                    )}
                  </View>
                </Pressable>
              ) : null}
            </View>

            {expanded ? (
              <View className="px-[7px] pt-[2px]" pointerEvents={submitting ? "none" : "auto"}>
                <View className="flex-row items-center gap-1.5 pb-[3px]">
                  <SwipeChoice
                    count={pickableProjects.length + 1}
                    index={projectIndex}
                    disabled={submitting}
                    icon={selectedProject ? "folder" : "bubble.left"}
                    label={selectedProject?.title ?? gt`No project`}
                    labelAt={(i) => pickableProjects[i - 1]?.target.title ?? gt`No project`}
                    accessibilityLabel={gt`Choose project`}
                    onSelect={(index) => selectProject(pickableProjects[index - 1]?.target ?? null)}
                    onOpen={() => {
                      void Haptics.selectionAsync();
                      Keyboard.dismiss();
                      setProjectSheet("open");
                    }}
                  />
                  {selectedModelOption ? (
                    <FavoriteModelSwipe
                      {...modelPicker}
                      modelOption={selectedModelOption}
                      disabled={submitting}
                      onOpen={() => openSheet("model")}
                    />
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={gt`Collapse chat controls`}
                    onPress={collapseComposer}
                    className="ml-auto h-[36px] w-[32px] items-center justify-center rounded-full active:opacity-65"
                  >
                    <SymbolView
                      name="chevron.down"
                      size={17}
                      tintColor={colors["--color-icon-muted"]}
                      type="monochrome"
                    />
                  </Pressable>
                </View>
                {resolvedModelSelection && fallbackEnvironmentId ? (
                  <View className="flex-row items-center gap-1">
                    <InboxComposerControls
                      modelOption={selectedModelOption}
                      selection={resolvedModelSelection}
                      prompt={draft.text}
                      runtimeMode={runtimeMode}
                      planning={planning}
                      onTogglePlan={supportsPlan ? () => setPlanning(!planning) : undefined}
                      onOpenSheet={openSheet}
                      usageLimitsOpen={usageReport !== null}
                      onUsageLimits={
                        usageReport ||
                        (selectedProvider &&
                          serverConfig &&
                          hasProviderUsageLimits(
                            selectedProvider.driver,
                            serverConfig.providers,
                            serverConfig.usageLimitSources ?? [],
                          ))
                          ? toggleUsageLimits
                          : undefined
                      }
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </KeyboardStickyView>

      {!props.visible || projectSheet === "closed" ? null : (
        <ComposerSheet
          isOpen={projectSheet === "open"}
          title={gt`Start a chat`}
          onClose={() => setProjectSheet("closing")}
          onClosed={() => {
            setProjectSheet("closed");
            if (!focusAfterProjectSheet.current) return;
            focusAfterProjectSheet.current = false;
            setExpanded(true);
            inputRef.current?.focus();
          }}
        >
          <ScrollView
            className="shrink px-4"
            contentContainerStyle={{ paddingBottom: 8 }}
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: selectedProject === null }}
              onPress={() => {
                void Haptics.selectionAsync();
                selectProject(null);
                focusAfterProjectSheet.current = true;
                setProjectSheet("closing");
              }}
              className="min-h-[54px] flex-row items-center gap-3 rounded-[14px] px-2 py-1.5 active:bg-subtle"
            >
              <View className="size-[36px] items-center justify-center rounded-[11px] bg-subtle">
                <SymbolView
                  name="bubble.left"
                  size={18}
                  tintColorClassName="accent-foreground-muted"
                  type="monochrome"
                />
              </View>
              <Text className="min-w-0 flex-1 font-t3-medium text-[15px] text-foreground">
                {gt`No project`}
              </Text>
              {selectedProject === null ? (
                <SymbolView name="checkmark" size={18} tintColorClassName="accent-primary" />
              ) : null}
            </Pressable>

            {pickableProjects.map(({ scope, target }) => {
              const selected = isSelectedProject(target);
              return (
                <Pressable
                  key={scope.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    selectProject(target);
                    focusAfterProjectSheet.current = true;
                    setProjectSheet("closing");
                  }}
                  className="min-h-[54px] flex-row items-center gap-3 rounded-[14px] px-2 py-1.5 active:bg-subtle"
                >
                  <ProjectFavicon
                    environmentId={target.environmentId}
                    faviconPath={target.faviconPath}
                    projectIcon={target.projectIcon}
                    projectTitle={scope.title}
                    workspaceRoot={target.workspaceRoot}
                    size={36}
                  />
                  <Text
                    numberOfLines={1}
                    className="min-w-0 flex-1 font-t3-medium text-[15px] text-foreground"
                  >
                    {scope.title}
                  </Text>
                  {selected ? (
                    <SymbolView name="checkmark" size={18} tintColorClassName="accent-primary" />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </ComposerSheet>
      )}

      {props.visible && sheet && fallbackEnvironmentId ? (
        <InboxComposerSheetHost
          kind={sheet}
          surfaceColor={colors["--color-card-alt"]}
          {...modelPicker}
          projectId={selectedProject?.id ?? null}
          prompt={draft.text}
          onPromptChange={(text) => setComposerDraftText(HOME_QUICK_CHAT_DRAFT_KEY, text)}
          reportedModelSelection={null}
          onUpdateOptionSelections={(options) => {
            if (!resolvedModelSelection) return;
            const next = { ...resolvedModelSelection, options };
            rememberModelOptions(next.instanceId, next.model, options ?? []);
            setSelectedModelOverride(next);
            setStickyComposerModelSelection(next);
          }}
          onClose={() => {
            setSheet(null);
            setExpanded(true);
          }}
        />
      ) : null}
    </>
  );
}

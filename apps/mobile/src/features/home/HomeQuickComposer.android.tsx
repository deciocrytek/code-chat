import { AsyncResult } from "effect/reactivity";
import * as Haptics from "expo-haptics";
import { useGT, useMessages } from "gt-react-native";
import { use, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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

import { ProjectFavicon } from "../../components/ProjectFavicon";
import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { useHardwareBack } from "../../lib/backHandler";
import { cn } from "../../lib/cn";
import { makeTurnCommandMetadata } from "../../lib/commandMetadata";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import {
  buildModelOptions,
  groupByProvider,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
  resolveSelectableModelSelection,
  serverConfigForCwd,
} from "../../lib/modelOptions";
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
  waitForComposerContextImport,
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
import {
  ComposerDictationError,
  ComposerDictationLevelPill,
} from "../voice-input/ComposerDictationControl";
import { useVoiceInputController } from "../voice-input/useVoiceInputController";
import { resolveVoiceComposerPresentation } from "../voice-input/voiceInputPresentation";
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
  const insets = useSafeAreaInsets();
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
  const [editorSelection, setEditorSelection] = useState({ start: 0, end: 0 });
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

  const { onPickDraftMedia, onPickDraftFiles } = useComposerAttachmentActions({
    draftKey: HOME_QUICK_CHAT_DRAFT_KEY,
    serverConfig,
    locked: submitting,
  });

  const voiceInput = useVoiceInputController({
    disabled: submitting || !props.visible,
    ownerKey: HOME_QUICK_CHAT_DRAFT_KEY,
    recordingHandler: null,
    label: selectedProject?.title ?? gt`Quick chat`,
    readDraftMessage: () => getComposerDraftSnapshot(HOME_QUICK_CHAT_DRAFT_KEY).text,
    waitForDraft: (signal) => waitForComposerContextImport(HOME_QUICK_CHAT_DRAFT_KEY, signal),
    readResetGeneration,
    selection: editorSelection,
    readSelection: () => editorSelection,
    hidden: !props.visible,
    onChangeDraftMessage: (text, selection) => {
      setComposerDraftText(HOME_QUICK_CHAT_DRAFT_KEY, text);
      setEditorSelection(selection);
      setExpanded(true);
    },
    onChangeSelection: (selection) => {
      setEditorSelection(selection);
    },
  });

  const voicePresentation = resolveVoiceComposerPresentation(
    voiceInput.state,
    m,
    voiceInput.rawAudio,
  );
  const isRecording = voiceInput.state.phase === "recording";
  const showDictationLevel =
    isRecording ||
    voiceInput.state.phase === "transcribing" ||
    voiceInput.state.phase === "post-processing";

  const hasContent = trimMessageText(draft.text).length > 0 || draft.attachments.length > 0;
  const isExpanded = expanded || isRecording;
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
  const openSheet = (kind: InboxComposerSheetKind) => {
    Keyboard.dismiss();
    setSheet(kind);
  };
  const openUsageLimits = () => {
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
    setExpanded(false);
  };

  useHardwareBack(
    props.visible && isExpanded && projectSheet === "closed" && sheet === null && !usageReport,
    () => {
      collapseComposer();
      return true;
    },
  );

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

  const handleSend = async () => {
    if (submitting) return;
    if (isRecording) {
      voiceInput.queueSend(() => {
        void submitMessage();
      });
      return;
    }
    const snapshot = getComposerDraftSnapshot(HOME_QUICK_CHAT_DRAFT_KEY);
    const text = trimMessageText(snapshot.text);
    if (text.length === 0 && snapshot.attachments.length === 0) {
      if (voiceInput.isAvailable) {
        setExpanded(true);
        voiceInput.start();
      } else {
        setExpanded(true);
        inputRef.current?.focus();
      }
      return;
    }
    await submitMessage();
  };

  const composerPanel = colors["--color-screen"];
  const actionCircleColor = colors["--color-primary"];
  const chipBg = dark ? "#29292d" : "#f6f6f7";
  const chipTextColor = dark ? "#d3d3d9" : "#52525b";
  const keyboardOffset = Math.max(0, tabBarInset - 6);

  return (
    <>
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

          {showDictationLevel ? (
            <View className="mb-2 items-center">
              <ComposerDictationLevelPill audioLevels={voiceInput.audioLevels} />
            </View>
          ) : null}

          {voiceInput.state.phase === "error" && voiceInput.state.errorCode !== "no-speech" ? (
            <View className="mb-2">
              <ComposerDictationError
                floating
                error={voiceInput.state.error}
                code={voiceInput.state.errorCode}
                onDismiss={voiceInput.cancel}
              />
            </View>
          ) : null}

          <View
            style={{
              backgroundColor: colors["--color-composer-surface"],
              borderColor: colors["--color-composer-border"],
              borderWidth: 1,
              borderRadius: isExpanded ? 24 : 28,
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
                  <Pressable
                    key={attachment.id}
                    accessibilityRole="button"
                    accessibilityLabel={gt`Remove attachment`}
                    onPress={() =>
                      removeComposerDraftAttachment(HOME_QUICK_CHAT_DRAFT_KEY, attachment.id)
                    }
                    className="h-9 max-w-[220px] flex-row items-center gap-1.5 rounded-full px-2.5 active:opacity-70"
                    style={{ backgroundColor: chipBg }}
                  >
                    <SymbolView name="doc" size={15} tintColor={chipTextColor} type="monochrome" />
                    <Text
                      numberOfLines={1}
                      className="min-w-0 shrink text-[13px] font-t3-medium"
                      style={{ color: chipTextColor }}
                    >
                      {attachment.name}
                    </Text>
                    <SymbolView
                      name="xmark"
                      size={14}
                      tintColor={chipTextColor}
                      type="monochrome"
                    />
                  </Pressable>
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

              <TextInput
                ref={inputRef}
                value={draft.text}
                onChangeText={(text) => {
                  setComposerDraftText(HOME_QUICK_CHAT_DRAFT_KEY, text);
                  if (!expanded && text.length > 0) setExpanded(true);
                }}
                onSelectionChange={(event) => {
                  setEditorSelection(event.nativeEvent.selection);
                }}
                onFocus={() => setExpanded(true)}
                multiline
                editable={!submitting && !voiceInput.freezesEditor}
                placeholder={gt`Start a new chat`}
                placeholderTextColor={colors["--color-foreground-muted"]}
                accessibilityLabel={gt`Quick chat`}
                returnKeyType="default"
                style={{
                  flex: 1,
                  minWidth: 0,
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

              {voiceInput.isAvailable ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isRecording
                      ? (voicePresentation.statusLabel ?? gt`Stop dictation`)
                      : gt`Dictate a message`
                  }
                  disabled={submitting}
                  onPress={() => {
                    if (isRecording) voiceInput.stop();
                    else {
                      setExpanded(true);
                      voiceInput.start();
                    }
                  }}
                  className="h-[44px] w-[38px] shrink-0 items-center justify-center rounded-full active:opacity-65"
                >
                  <SymbolView
                    name="mic"
                    size={21}
                    tintColor={isRecording ? actionCircleColor : colors["--color-icon-muted"]}
                    type="monochrome"
                  />
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  hasContent || isRecording ? gt`Send message` : gt`Start voice chat`
                }
                disabled={submitting}
                onPress={() => void handleSend()}
                className="h-[44px] w-[42px] shrink-0 items-center justify-center active:opacity-75"
              >
                <View
                  className="size-[36px] items-center justify-center rounded-full"
                  style={{ backgroundColor: actionCircleColor }}
                >
                  {submitting ? (
                    <AppActivityIndicator
                      size="small"
                      color={colors["--color-primary-foreground"]}
                    />
                  ) : (
                    <SymbolView
                      name={hasContent || isRecording ? "arrow.up" : "waveform"}
                      size={19}
                      weight="semibold"
                      tintColor={colors["--color-primary-foreground"]}
                      type="monochrome"
                    />
                  )}
                </View>
              </Pressable>
            </View>

            {isExpanded ? (
              <View className="px-[7px] pt-[2px]" pointerEvents={submitting ? "none" : "auto"}>
                <View className="flex-row items-center gap-1.5 pb-[3px]">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      selectedProject
                        ? gt`Project: ${{ name: selectedProject.title }}`
                        : gt`No project`
                    }
                    onPress={() => {
                      void Haptics.selectionAsync();
                      Keyboard.dismiss();
                      setProjectSheet("open");
                    }}
                    className={cn(
                      "h-[36px] max-w-[52%] flex-row items-center gap-1.5 rounded-full px-2.5 active:opacity-70",
                      selectedProject ? "bg-thread-selected" : undefined,
                    )}
                    style={selectedProject ? undefined : { backgroundColor: chipBg }}
                  >
                    <SymbolView
                      name={selectedProject ? "folder" : "bubble.left"}
                      size={15}
                      tintColor={
                        selectedProject
                          ? colors["--color-thread-selected-foreground"]
                          : chipTextColor
                      }
                      type="monochrome"
                    />
                    <Text
                      numberOfLines={1}
                      className={cn(
                        "min-w-0 shrink text-[13px] font-t3-medium",
                        selectedProject ? "text-thread-selected-foreground" : undefined,
                      )}
                      style={selectedProject ? undefined : { color: chipTextColor }}
                    >
                      {selectedProject ? selectedProject.title : gt`No project`}
                    </Text>
                    <SymbolView
                      name="chevron.down"
                      size={13}
                      tintColor={
                        selectedProject
                          ? colors["--color-thread-selected-foreground"]
                          : chipTextColor
                      }
                      type="monochrome"
                    />
                  </Pressable>

                  {selectedModelOption ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={gt`Choose model`}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        openSheet("model");
                      }}
                      className="h-[36px] min-w-0 shrink flex-row items-center gap-1.5 rounded-full px-2.5 active:opacity-70"
                      style={{ backgroundColor: chipBg }}
                    >
                      <Text
                        numberOfLines={1}
                        className="min-w-0 shrink text-[13px] font-t3-medium"
                        style={{ color: chipTextColor }}
                      >
                        {selectedModelOption.label}
                      </Text>
                      <SymbolView
                        name="chevron.down"
                        size={13}
                        tintColor={chipTextColor}
                        type="monochrome"
                      />
                    </Pressable>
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
                      onUsageLimits={
                        selectedProvider &&
                        serverConfig &&
                        hasProviderUsageLimits(
                          selectedProvider.driver,
                          serverConfig.providers,
                          serverConfig.usageLimitSources ?? [],
                        )
                          ? openUsageLimits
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

      {props.visible && usageReport && fallbackEnvironmentId ? (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setUsageReport(null)}
        >
          <View
            className="flex-1 justify-end px-3"
            style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          >
            <Pressable
              className="absolute inset-0 bg-black/30"
              accessibilityRole="button"
              accessibilityLabel={gt`Close`}
              onPress={() => setUsageReport(null)}
            />
            <ComposerUsageLimits
              report={usageReport}
              environmentId={fallbackEnvironmentId}
              maxHeight={360}
              onClose={() => setUsageReport(null)}
            />
          </View>
        </Modal>
      ) : null}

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
                if (selectedProject) setRuntimeOverride(undefined);
                setSelectedProject(null);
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
              const selected =
                selectedProject !== null &&
                selectedProject.environmentId === target.environmentId &&
                selectedProject.id === target.id;
              return (
                <Pressable
                  key={scope.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    if (!selected) setRuntimeOverride(undefined);
                    setSelectedProject(target);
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
          environmentId={fallbackEnvironmentId}
          projectId={selectedProject?.id ?? null}
          cwd={selectedProject?.workspaceRoot ?? rawServerConfig?.scratchWorkspaceRoot ?? null}
          providerGroups={providerGroups}
          selectedModel={resolvedModelSelection}
          prompt={draft.text}
          onPromptChange={(text) => setComposerDraftText(HOME_QUICK_CHAT_DRAFT_KEY, text)}
          reportedModelSelection={null}
          onSelectModel={(option) => {
            const next = withRememberedModelOptions(option.selection);
            rememberModelOptions(next.instanceId, next.model, next.options ?? []);
            setSelectedModelOverride(next);
            setStickyComposerModelSelection(next);
          }}
          restoreSelection={withRememberedModelOptions}
          onUpdateOptionSelections={(options) => {
            if (!resolvedModelSelection) return;
            const next = { ...resolvedModelSelection, options };
            rememberModelOptions(next.instanceId, next.model, options ?? []);
            setSelectedModelOverride(next);
            setStickyComposerModelSelection(next);
          }}
          runtimeMode={runtimeMode}
          onUpdateRuntimeMode={(mode) =>
            setRuntimeOverride({ environmentId: fallbackEnvironmentId, mode })
          }
          onClose={() => {
            setSheet(null);
            setExpanded(true);
          }}
        />
      ) : null}
    </>
  );
}

import defaultThemeVariables from "../../generated-uniwind-default-theme-variables.json";
import {
  DEFAULT_MOBILE_THEME_ID,
  flattenThemeColor,
  getMobileThemeVariables,
  themeColorWithAlpha,
  themeColorWithContrast,
  type MobileThemeAppearance,
  type MobileThemeId,
  type MobileThemeVariables,
} from "./mobileTheme";

const defaults = defaultThemeVariables as Readonly<
  Record<MobileThemeAppearance, MobileThemeVariables>
>;

const CARD_TEXT_ROLES = [
  "--color-foreground-secondary",
  "--color-foreground-muted",
  "--color-placeholder",
  "--color-primary-text",
] as const;

/**
 * Code Chat's black and white palette, in the inks of the native capsule tab switcher
 * (CapsuleColors in T3WorkspaceNavigationModule.kt). Only red, amber and green carry meaning, so
 * the blue and violet status roles turn ink, and the indigo "waiting on you" role turns amber.
 */
function monochromeAccents(dark: boolean, attention: string) {
  const ink = dark ? "#f7f7f9" : "#1c1c1e";
  const onInk = dark ? "#000000" : "#ffffff";
  const bubbleText = dark ? "#ececf1" : "#ffffff";
  return {
    "--color-primary": ink,
    "--color-primary-foreground": onInk,
    "--color-primary-text": ink,
    "--color-prominent-action": ink,
    "--color-prominent-action-foreground": onInk,
    "--color-focus": ink,
    "--color-switch-active-track": ink,
    "--color-switch-active-thumb": onInk,
    "--color-md-link": ink,
    "--color-inline-skill-border": themeColorWithAlpha(ink, 0.3),
    "--color-update": dark ? "#232328" : "#e6e6eb",
    "--color-update-foreground": ink,
    "--color-user-bubble": dark ? "#29292e" : "#323237",
    "--color-user-bubble-foreground": bubbleText,
    "--color-user-bubble-foreground-muted": "#d1d1d6",
    "--color-user-bubble-skill-foreground": bubbleText,
    "--color-md-user-code-text": bubbleText,
    "--color-md-user-code-bg": dark ? "#3a3a40" : "#414147",
    "--color-md-user-fence-bg": dark ? "#222226" : "#2c2c2e",
    "--color-md-user-fence-text": bubbleText,
    "--color-thread-selected": dark ? "#2c2c31" : "#e6e6eb",
    "--color-thread-selected-foreground": ink,
    "--color-thread-selected-foreground-muted": dark ? "#b4b4bb" : "#52525b",
    "--color-adaptive-sky-600-400": ink,
    "--color-adaptive-sky-500-a25-400-a25": themeColorWithAlpha(ink, 0.25),
    "--color-adaptive-violet-600-400": ink,
    "--color-adaptive-violet-500-a12-a16": themeColorWithAlpha(ink, dark ? 0.16 : 0.12),
    "--color-adaptive-indigo-600-300": attention,
  };
}

// A selected row in a sidebar sits on the drawer, so it must stay visible there with its labels.
function withVisibleSelection(variables: MobileThemeVariables): MobileThemeVariables {
  const selected = themeColorWithContrast(
    flattenThemeColor(variables["--color-thread-selected"], variables["--color-drawer"]),
    flattenThemeColor(variables["--color-drawer"], variables["--color-screen"]),
    1.2,
  );
  return {
    ...variables,
    "--color-thread-selected": selected,
    "--color-thread-selected-foreground": themeColorWithContrast(
      variables["--color-thread-selected-foreground"],
      selected,
    ),
    "--color-thread-selected-foreground-muted": themeColorWithContrast(
      variables["--color-thread-selected-foreground-muted"],
      selected,
    ),
  };
}

export function getMobileThemeRuntimeVariables(
  themeId: MobileThemeId,
  appearance: MobileThemeAppearance,
  platform: string,
): MobileThemeVariables {
  return withVisibleSelection(platformThemeVariables(themeId, appearance, platform));
}

function platformThemeVariables(
  themeId: MobileThemeId,
  appearance: MobileThemeAppearance,
  platform: string,
): MobileThemeVariables {
  const usesDefaultPalette = themeId === DEFAULT_MOBILE_THEME_ID || themeId === "material-you";
  const variables = usesDefaultPalette
    ? defaults[appearance]
    : getMobileThemeVariables(themeId, appearance);
  const frame = themeColorWithAlpha(
    variables[usesDefaultPalette ? "--color-row-hover" : "--color-drawer"],
    1,
  );
  if (platform === "ios" && usesDefaultPalette && appearance === "light") {
    return {
      ...variables,
      "--color-header": frame,
      "--color-header-foreground": variables["--color-drawer-foreground"],
      "--color-drawer": frame,
      "--color-drawer-foreground-muted": variables["--color-foreground-muted"],
    };
  }
  if (platform !== "android") return variables;

  // Android paints the drawer as the page inside a lighter frame, so dark cards lift off both.
  const neutral = themeId === DEFAULT_MOBILE_THEME_ID;
  const dark = appearance === "dark";
  const screen = neutral ? (dark ? "#000000" : "#ffffff") : variables["--color-screen"];
  const groupedCard = neutral
    ? dark
      ? "#1a1a1d"
      : "#f6f6f7"
    : appearance === "dark"
      ? themeColorWithContrast(
          variables["--color-grouped-card"],
          [screen, flattenThemeColor(frame, screen)],
          1.2,
        )
      : variables["--color-grouped-card"];
  const readableOnCard = (role: (typeof CARD_TEXT_ROLES)[number]) =>
    [role, themeColorWithContrast(variables[role], groupedCard)] as const;
  return {
    ...variables,
    ...Object.fromEntries(CARD_TEXT_ROLES.map(readableOnCard)),
    ...(neutral
      ? {
          "--color-screen": screen,
          "--color-thread-canvas": screen,
          "--color-sheet-solid": screen,
          "--color-composer-panel": screen,
          "--color-composer-surface": dark ? "#1c1c1e" : "#ffffff",
          "--color-composer-border": dark ? "#34343b" : "#dcdce1",
          "--color-card": dark ? "#141416" : "#ffffff",
          "--color-card-alt": dark ? "#1c1c1e" : "#ffffff",
          "--color-subtle": dark ? "#232328" : "#f0f0f3",
          "--color-subtle-strong": dark ? "#1f1f23" : "#ececef",
          "--color-border": dark ? "#242428" : "#e5e5e7",
          "--color-border-subtle": dark ? "#1d1d21" : "#efefef",
          "--color-md-body": dark ? "#f5f5f7" : "#1f1f1f",
          "--color-md-strong": dark ? "#ffffff" : "#111111",
          "--color-foreground": dark ? "#ffffff" : "#171717",
          "--color-drawer-foreground": dark ? "#ffffff" : "#171717",
          "--color-drawer-foreground-muted": dark ? "#9a9aa2" : "#636369",
          "--color-foreground-secondary": dark ? "#a8a8b0" : "#52525b",
          "--color-foreground-muted": dark ? "#9a9aa2" : "#636369",
          "--color-placeholder": dark ? "#9a9aa2" : "#636369",
          "--color-icon": dark ? "#f5f5f7" : "#171717",
          "--color-icon-muted": dark ? "#9a9aa2" : "#6c6c74",
          "--color-icon-subtle": dark ? "#9a9aa2" : "#71717a",
          ...monochromeAccents(dark, variables["--color-warning-foreground"]),
        }
      : {}),
    "--color-header": neutral ? screen : frame,
    "--color-header-foreground": neutral
      ? dark
        ? "#ffffff"
        : "#171717"
      : variables["--color-drawer-foreground"],
    "--color-header-border": neutral
      ? dark
        ? "#161618"
        : "#efefef"
      : variables["--color-header-border"],
    "--color-drawer": screen,
    "--color-grouped-card": groupedCard,
  };
}

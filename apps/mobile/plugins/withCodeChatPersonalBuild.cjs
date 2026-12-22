const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidManifest,
  withAndroidStyles,
  withAppBuildGradle,
  withDangerousMod,
  withStringsXml,
} = require("expo/config-plugins");

// Code Chat: a personal Android build of this app with its own name, package, icon and
// signing key. Everything lives here and in assets/code-chat so `expo prebuild --clean`
// (or merging a new upstream release) regenerates the same app. Active only when
// T3CODE_ANDROID_PERSONAL_BUILD=1; the package id itself is chosen in app.config.ts.

const ASSETS = path.join(__dirname, "..", "assets", "code-chat");
const release = JSON.parse(fs.readFileSync(path.join(ASSETS, "release.json"), "utf8"));
const home = (file) => file.replace(/^~(?=\/)/, os.homedir());

function withIdentity(config) {
  config.version = release.version;
  config.android = { ...config.android, versionCode: release.versionCode };
  return withStringsXml(config, (next) => {
    next.modResults = AndroidConfig.Strings.setStringItem(
      [AndroidConfig.Resources.buildResourceItem({ name: "app_name", value: release.appName })],
      next.modResults,
    );
    return next;
  });
}

function withIcon(config) {
  config = withAndroidColors(config, (next) => {
    next.modResults = AndroidConfig.Colors.assignColorValue(next.modResults, {
      name: "codeChatIconBackground",
      value: release.iconBackground,
    });
    return next;
  });
  // Own resource names, so Expo's own launcher icon generation never overwrites them.
  config = withDangerousMod(config, [
    "android",
    (next) => {
      const res = path.join(next.modRequest.platformProjectRoot, "app/src/main/res");
      const copy = (from, dir, to) => {
        fs.mkdirSync(path.join(res, dir), { recursive: true });
        fs.copyFileSync(path.join(ASSETS, from), path.join(res, dir, to));
      };
      copy("code_chat_background.xml", "drawable", "code_chat_background.xml");
      copy("code_chat_mark.xml", "drawable", "code_chat_mark.xml");
      copy("code_chat_mark_monochrome.xml", "drawable", "code_chat_mark_monochrome.xml");
      copy("code_chat_launcher.xml", "mipmap-anydpi-v26", "code_chat_launcher.xml");
      copy("code_chat_launcher_legacy.xml", "mipmap", "code_chat_launcher.xml");
      return next;
    },
  ]);
  return withAndroidManifest(config, (next) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(next.modResults);
    application.$["android:icon"] = "@mipmap/code_chat_launcher";
    application.$["android:roundIcon"] = "@mipmap/code_chat_launcher";
    return next;
  });
}

// AppCompat's teal accent colors the cursor, handles and selection of every plain text field.
function withMonochromeAccent(config) {
  const assign = (ink) => (next) => {
    for (const [name, value] of [
      ["codeChatAccent", ink],
      ["codeChatHighlight", ink.replace("#", "#52")],
    ]) {
      next.modResults = AndroidConfig.Colors.assignColorValue(next.modResults, { name, value });
    }
    return next;
  };
  config = withAndroidColors(config, assign("#1C1C1E"));
  config = withAndroidColorsNight(config, assign("#F7F7F9"));
  return withAndroidStyles(config, (next) => {
    for (const [name, value] of [
      ["colorAccent", "@color/codeChatAccent"],
      ["android:textColorHighlight", "@color/codeChatHighlight"],
    ]) {
      next.modResults = AndroidConfig.Styles.assignStylesValue(next.modResults, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name,
        value,
      });
    }
    return next;
  });
}

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (next) => {
    let gradle = next.modResults.contents;
    if (!gradle.includes("codeChatRelease {")) {
      const keystore = home(release.keystore);
      const passwordFile = home(release.keystorePasswordFile);
      gradle = gradle.replace(
        /signingConfigs \{\n/,
        `signingConfigs {
        codeChatRelease {
            storeFile file(${JSON.stringify(keystore)})
            storePassword new File(${JSON.stringify(passwordFile)}).text.trim()
            keyAlias ${JSON.stringify(release.keyAlias)}
            keyPassword storePassword
        }
`,
      );
    }
    gradle = gradle.replace(
      /(release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig signingConfigs.codeChatRelease",
    );
    // Two Metro workers keep the release bundle step inside this Mac's memory.
    // The template ships a commented-out `// extraPackagerArgs = []`.
    if (!/^\s*extraPackagerArgs\s*=/m.test(gradle)) {
      gradle = gradle.replace(
        /(\n\s*bundleCommand = "export:embed"\n)/,
        '$1    extraPackagerArgs = ["--max-workers", "2"]\n',
      );
    }
    if (!gradle.includes("signingConfig signingConfigs.codeChatRelease")) {
      throw new Error("withCodeChatPersonalBuild: could not wire the Code Chat release key.");
    }
    next.modResults.contents = gradle;
    return next;
  });
}

function assertT3ConnectConfigured(config) {
  const missing = [];
  if (typeof config.extra?.relay?.url !== "string" || !config.extra.relay.url.trim()) {
    missing.push("T3CODE_RELAY_URL");
  }
  if (
    typeof config.extra?.clerk?.publishableKey !== "string" ||
    !config.extra.clerk.publishableKey.trim()
  ) {
    missing.push("T3CODE_CLERK_PUBLISHABLE_KEY");
  }
  if (
    typeof config.extra?.clerk?.jwtTemplate !== "string" ||
    !config.extra.clerk.jwtTemplate.trim()
  ) {
    missing.push("T3CODE_CLERK_JWT_TEMPLATE");
  }
  if (missing.length > 0) {
    throw new Error(
      `withCodeChatPersonalBuild: missing T3 Connect config (${missing.join(", ")}). ` +
        `Copy .env.example to .env at the repo root before building Code Chat.`,
    );
  }
}

module.exports = function withCodeChatPersonalBuild(config) {
  if (process.env.T3CODE_ANDROID_PERSONAL_BUILD !== "1") return config;
  assertT3ConnectConfigured(config);
  return withReleaseSigning(withMonochromeAccent(withIcon(withIdentity(config))));
};

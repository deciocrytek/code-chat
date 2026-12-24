# Building, Verifying, and Updating Code Chat

This guide covers the personal Android release workflow for **Code Chat** (`com.decio.codechat`).

## Prerequisites (Local Machine)

- Local `.env` at the repo root with public T3 Connect relay & Clerk config (`cp .env.example .env` — required so T3 Connect sign-in works; `withCodeChatPersonalBuild.cjs` fails the build if missing).
- Release keystore and password stored **outside the repo** (never committed):
  - `~/.android/codechat-release.jks`
  - `~/.android/codechat-release.password`
  - Key alias: `codechat`
- Android SDK & emulator (`skipii_qa` AVD for headless verification).
- Google Drive sync folder for APK delivery:
  - `~/Library/CloudStorage/GoogleDrive-*/My Drive/` (the `*` is the signed-in account; keep it out of the repo, which is public)

---

## 1. Bump the Version

Update `version` and `versionCode` in:

- `apps/mobile/assets/code-chat/release.json`
- `apps/mobile/android/app/build.gradle` (or regenerate via `expo prebuild --platform android --clean`)

Keep `docs/code-chat/CHANGELOG.md` and `CODE_CHAT.md` up to date.

---

## 2. Run Automated Checks

From the repository root (`~/decio/t3code`):

```bash
pnpm exec effect-tsgo vp check
pnpm run i18n:check
(cd apps/mobile && pnpm exec vp test run)
```

---

## 3. Build the Signed ARM64 Release APK

If you changed native modules, icons, manifest entries, or `withCodeChatPersonalBuild.cjs` and haven't updated `apps/mobile/android/` directly, run prebuild first:

```bash
cd apps/mobile
T3CODE_ANDROID_PERSONAL_BUILD=1 pnpm exec expo prebuild --platform android --clean
```

For changes in shared packages such as `packages/client-runtime`, Gradle can reuse a stale JavaScript bundle. In the command below, use `:app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease` in place of `:app:assembleRelease` to refresh the bundle.

Then build the release APK:

```bash
cd apps/mobile/android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
ANDROID_HOME="$HOME/Library/Android/sdk" \
T3CODE_ANDROID_PERSONAL_BUILD=1 \
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Output APK:
`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

Verify alignment, signature, package ID, version, and ABI:

```bash
~/Library/Android/sdk/build-tools/*/zipalign -c -v 4 apps/mobile/android/app/build/outputs/apk/release/app-release.apk | tail -n 5
~/Library/Android/sdk/build-tools/*/apksigner verify --print-certs apps/mobile/android/app/build/outputs/apk/release/app-release.apk
~/Library/Android/sdk/build-tools/*/aapt2 dump badging apps/mobile/android/app/build/outputs/apk/release/app-release.apk | grep -E "^(package:|native-code:|application-label:)"
unzip -p apps/mobile/android/app/build/outputs/apk/release/app-release.apk assets/app.config | node -e 'const c = JSON.parse(require("fs").readFileSync(0, "utf8")).extra; console.log({ relay: c.relay, clerk: c.clerk }); if (typeof c.relay?.url !== "string" || typeof c.clerk?.publishableKey !== "string" || typeof c.clerk?.jwtTemplate !== "string") process.exit(1);'
```

---

## 4. Verify on Emulator (`skipii_qa`)

Always boot the emulator in **read-only** mode so its snapshot is never modified, and shut it down cleanly when done:

```bash
~/Library/Android/sdk/emulator/emulator -avd skipii_qa -read-only -no-snapshot-save -no-window -no-audio -gpu host
```

Install the release APK with `adb install -r`, smoke-test the changed feature against an isolated local replay server (with `T3CODE_HOME=/tmp/...`), check `adb logcat -d -s AndroidRuntime:E ReactNativeJS:E`, and kill the emulator + replay server afterward.

---

## 5. Deliver to Google Drive

Copy the verified APK with the versioned filename, confirm byte-for-byte SHA-256 + Drive sync, and share the **Google Drive link** (never a local Mac `file://` path) so Derek can tap and install it straight from his phone:

```bash
VERSION=$(node -p "require('./apps/mobile/assets/code-chat/release.json').version")
SRC="apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
DST="$(echo "$HOME"/Library/CloudStorage/GoogleDrive-*/"My Drive")/Code-Chat-${VERSION}-arm64.apk"

cp "$SRC" "$DST"
shasum -a 256 "$SRC" "$DST"
ITEM_ID=$(xattr -p "com.google.drivefs.item-id#S" "$DST")
echo "https://drive.google.com/file/d/${ITEM_ID}/view"
```

Always reply to Derek with the `https://drive.google.com/file/d/${ITEM_ID}/view` link (not the local filesystem path).

---

## 6. Pulling Upstream T3 Code Updates

`apps/mobile/deps/react-native-screens-*-codechat.N.tgz` is upstream's tarball plus
[react-native-screens-predictive-back.patch](./react-native-screens-predictive-back.patch). When upstream ships a new
tarball, take theirs, then unpack it, run `patch -p1` with that file inside `package/`, append `-codechat.N` to the
version in `package.json` and `t3-fork.json`, repack it, and point `apps/mobile/package.json` at the result.
Without it Android back swipes stop previewing and `systemBack` falls back to the default transition.

Because Code Chat lives on the `android/conversation` branch with `upstream` pointing to `pingdotgg/t3code`:

```bash
git fetch upstream
git checkout android/conversation
git rebase upstream/main
```

After resolving any conflicts, re-run the checks, `T3CODE_ANDROID_PERSONAL_BUILD=1 pnpm exec expo prebuild --platform android --clean`, rebuild the signed APK, and verify on `skipii_qa`.

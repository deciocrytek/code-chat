# Code Chat (Android Personal Fork) — Agent Guide

Read `CODE_CHAT.md` and `docs/code-chat/RELEASING.md` at the repo root before making mobile changes in this repository.

## Key Facts

- **App identity:** `Code Chat` (`com.decio.codechat`), maintained on branch `android/conversation` with personal build config in `apps/mobile/assets/code-chat/` and `apps/mobile/plugins/withCodeChatPersonalBuild.cjs`.
- **Signing & secrets:** Release keystore (`~/.android/codechat-release.jks`) and password (`~/.android/codechat-release.password`) live outside the repository. Never commit credentials, keystores, or build artifacts.
- **Release delivery & APK links (STRICT RULE):** Signed ARM64 release APKs are built with `T3CODE_ANDROID_PERSONAL_BUILD=1` and copied to `/Users/macbook/Library/CloudStorage/GoogleDrive-YOUR_ACCOUNT/My Drive/Code-Chat-<version>-arm64.apk` with SHA-256 and Google Drive sync (`xattr -p "com.google.drivefs.item-id#S"`) verified. **Always link Derek to the Google Drive web URL (`https://drive.google.com/file/d/<ITEM_ID>/view`) instead of a local Mac `file://` path** so he can tap and install the APK directly from his Android phone.
- **Emulator QA:** Always launch `skipii_qa` with `-read-only -no-snapshot-save` and shut it down (along with any isolated replay server) before finishing.
- **Git hygiene:** Do not push to GitHub unless explicitly asked. Keep upstream T3 Code files minimally touched so `git rebase upstream/main` stays clean.
- **Communication:** Explain changes to Derek in plain everyday language without unnecessary code/file jargon.

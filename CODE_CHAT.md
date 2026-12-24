# Code Chat

Unofficial, personal Android-focused fork of [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, Inc., customized for everyday mobile use with a messaging-style inbox, built-in on-device notifications, and seamless Read Aloud audio handling. Not affiliated with or endorsed by T3 Tools, Inc.; see [TRADEMARK.md](./TRADEMARK.md).

- **App Name:** Code Chat
- **Android Package:** `com.decio.codechat`
- **Current Release:** `2.6.45` (`versionCode: 45`)
- **Branch:** `android/conversation`
- **GitHub Fork (`origin`):** `https://github.com/deciocrytek/code-chat`
- **Upstream (`upstream`):** `https://github.com/pingdotgg/t3code`

---

## What's Customized in Code Chat

| Area                       | Summary                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Brand & Identity**       | Custom **Code Chat** name, `com.decio.codechat` package ID, release signing config, and **Comment Bubble** monochrome adaptive launcher & notification icons (`apps/mobile/assets/code-chat/` + `apps/mobile/plugins/withCodeChatPersonalBuild.cjs`).                                                   |
| **Android Chat UI**        | Searchable inbox with unread and pinned filters, a floating capsule tab switcher (Feedii's), full-screen chats with a flat header, animated message bubbles, a live activity timeline that folds under **Show thinking** after a reply and a two-row composer with model, plan and permission controls. |
| **On-Phone Notifications** | Built-in Android local notifications (`apps/mobile/modules/t3-agent-notifications/`) with a quiet background connection service (`remoteMessaging` foreground service) so alerts fire reliably on-device without requiring an external push relay.                                                      |
| **Read Aloud Audio Focus** | Pressing the speaker button requests Android transient audio focus (`AUDIOFOCUS_GAIN_TRANSIENT`), pausing background videos/music (YouTube, Spotify, podcasts) while reading and automatically resuming them on finish, pause, or stop.                                                                 |
| **Clean Message Actions**  | Streamlined per-reply action row (`Copy`, `Read aloud`, `Share`, `Fork`) with duplicate headphone action removed.                                                                                                                                                                                       |

See [docs/code-chat/CHANGELOG.md](./docs/code-chat/CHANGELOG.md) for the full release history.

---

## Project Layout

Because Code Chat is maintained as a clean fork of `pingdotgg/t3code`, custom Code Chat files are intentionally isolated so upstream T3 Code updates rebase cleanly:

```text
t3code/
├── .github/README.md                                 # Public GitHub page (shown instead of upstream's README.md)
├── CODE_CHAT.md                                      # This project guide
├── docs/code-chat/
│   ├── CHANGELOG.md                                  # Release history (2.6.x)
│   └── RELEASING.md                                  # Build, emulator QA, Drive sync & upstream rebase guide
└── apps/mobile/
    ├── AGENTS.md                                     # Agent instructions for Code Chat threads
    ├── assets/code-chat/                             # Release metadata, launcher/mark XML icons, project icon
    ├── plugins/withCodeChatPersonalBuild.cjs         # Expo config plugin (identity, icons, signing)
    ├── modules/t3-agent-notifications/               # Native Android notification channels + background service
    ├── modules/t3-native-controls/                   # Native Android controls + transient audio focus bridge
    └── src/                                          # Mobile app UI, notifications, and Read Aloud logic
```

---

## Delivery Rule

After any big change to the app, always finish by building the signed release APK, copying it to Google Drive and sending Derek the `https://drive.google.com/file/d/<ITEM_ID>/view` link, without being asked. Say plainly what was and wasn't tested. Steps: [docs/code-chat/RELEASING.md](./docs/code-chat/RELEASING.md).

---

## Quick Commands

Run from the repository root (`~/decio/t3code`):

```bash
# Typecheck, lint, i18n, and mobile unit tests
pnpm exec effect-tsgo vp check
pnpm run i18n:check
(cd apps/mobile && pnpm exec vp test run)

# Regenerate Android native project (only needed after native/plugin/version changes)
(cd apps/mobile && T3CODE_ANDROID_PERSONAL_BUILD=1 pnpm exec expo prebuild --platform android --clean)

# Build signed ARM64 release APK
(cd apps/mobile/android && T3CODE_ANDROID_PERSONAL_BUILD=1 ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a)
```

Full build, verification, Google Drive delivery (always share the `https://drive.google.com/file/d/<ITEM_ID>/view` link instead of a local file path), and upstream update steps live in [docs/code-chat/RELEASING.md](./docs/code-chat/RELEASING.md).

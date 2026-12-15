# Code Chat Changelog

All notable changes to the personal Android **Code Chat** fork (`com.decio.codechat`) on top of upstream `pingdotgg/t3code`.

## [2.6.13] - 2026-12-15

### Fixed

- **T3 Connect cloud relay & sign-in config** (`withCodeChatPersonalBuild.cjs`, `RELEASING.md`): Restored the public T3 Connect relay URL and Clerk sign-in config (`cp .env.example .env`) that were accidentally omitted when `2.6.12` was built (which caused the app to stay stuck on "This device is still loading its T3 Connect sign-in"), and added a build-time guard so personal builds fail immediately if T3 Connect config is ever missing.

## [2.6.12] - 2026-12-15

### Changed

- **Bottom composer fade mask** (`ThreadComposer.tsx`): Adjusted the Android bottom backdrop fade to finish smoothly at the vertical midpoint of the "Ask anything" bar and remain solid background color below it, preventing scrolled content from peeking out underneath the bar.

## [2.6.11] - 2026-12-15

### Added

- **Read Aloud transient audio focus on Android** (`T3NativeControlsModule.kt`, `androidAudioFocus.ts`, `playback.ts`):
  - Requests `AUDIOFOCUS_GAIN_TRANSIENT` (`USAGE_MEDIA` / `CONTENT_TYPE_SPEECH`) before Android TTS speaks, pausing background videos, podcasts, and music.
  - Abandons audio focus when speech finishes, pauses, stops, errors, or the module is destroyed so background media resumes automatically.
  - Automatically pauses Read Aloud if Android signals transient/permanent audio focus loss (e.g., incoming call or starting another video).

## [2.6.10] - 2026-12-15

### Changed

- **Keyboard-to-composer padding** (`ThreadDetailScreen.tsx`): Increased Android gap between the on-screen keyboard and the floating composer bar to match the ChatGPT Android app (~13dp) without altering the resting tab-bar layout.
- **Message action bar cleanup** (`ThreadFeed.tsx`): Removed the duplicate headphone listen button next to the speaker Read Aloud button.

## [2.6.9] - 2026-12-15

### Added

- **Built-in Android local notifications** (`t3-agent-notifications`, `localAndroidNotifications.ts`, `AndroidLocalNotificationsCoordinator.tsx`, `SettingsNotificationsRouteScreen.tsx`):
  - Native Android notification channels for agent replies, approvals, and user-input requests.
  - Quiet `remoteMessaging` foreground keep-alive service (`AgentBackgroundService.kt`) for reliable on-device delivery without external push relays.
  - Matching Swiss Dialogue monochrome notification status icon (`agent_activity_mark.xml`).

## [2.6.1 – 2.6.8] - 2026-12-14 to 2026-12-15

### Added & Changed

- **Personal build pipeline** (`withCodeChatPersonalBuild.cjs`, `apps/mobile/assets/code-chat/`): Own app name (**Code Chat**), `com.decio.codechat` package ID, release signing keystore outside the repo (`~/.android/codechat-release.jks`), and custom **Swiss Dialogue** adaptive launcher icon.
- **ChatGPT-style Android visual polish**: Floating header/back/action pills, content wrapping smoothly behind floating top and bottom chrome, cleaner home & composer layout, and removed useless/duplicate controls.
- **Crisper tactile feel**: Disabled mushy Android haptics (`noopHaptics.android.ts`) and added crisp press-state motion (`androidPressMotion.ts`).
- **Smooth send-to-chat motion** (`SendGhostOverlay.tsx`, `sendMotion.ts`): Spring-based transition when sending messages into the thread feed.

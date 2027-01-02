# Code Chat Changelog

All notable changes to the personal Android **Code Chat** fork (`com.decio.codechat`) on top of upstream `pingdotgg/t3code`.

## [2.6.53] - 2027-01-01

### Fixed

- Read Aloud on Android now keeps working after swiping back out of Code Chat and returning later. It stays connected to Android’s speech engine, automatically reconnects if the phone resets it, uses media audio routing instead of forcing speakerphone, and reports an error if the phone’s speech engine cannot start.

## [2.6.52] - 2026-12-30

### Changed

- Completed Android replies now show how long the agent worked beside the timestamp, for example `16:25 · 42s`.

## [2.6.51] - 2026-12-26

### Changed

- Android chats hide tool calls by default while keeping progress updates and thinking summaries visible. To see commands, edits and searches again, choose **Settings → Appearance → Tool calls in chat → Show all**. Existing choices are preserved.

## [2.6.50] - 2026-12-25

### Changed

- The “Start a new chat” box on the home screen uses a blinking cursor that matches the text color. Dismissing the Android keyboard hides the cursor and keeps your draft.

## [2.6.49] - 2026-12-24

### Changed

- Messages now fade behind the Android chat header toward the status bar. Android 12 and newer also soften the text behind the controls with a light blur. The project ring and timer carry the run color.

## [2.6.48] - 2026-12-24

### Changed

- Shortened the fade under the Android chat header from 52 dp to 12 dp so more of the first line stays readable while scrolling.

## [2.6.47] - 2026-12-24

### Changed

- The Android chat header shows the project logo, live activity and elapsed time in light and dark mode. After a successful run, **Complete** and the final time appear for three seconds before the machine name returns.
- Messages fade as they scroll under the header. Open files from the three-dot menu.

## [2.6.46] - 2026-12-24

### Changed

- Opening a chat or returning to it from the background clears its Android notification. Alerts for other chats stay in the notification shade.

## [2.6.45] - 2026-12-24

### Changed

- The live timeline folds away when the final reply arrives. Tap **Show thinking** to see progress updates, thinking summaries and tools in order. Use the down arrow to jump to the reply or **Hide thinking** to close the timeline.

## [2.6.44] - 2026-12-24

### Changed

- Once the final reply arrives, the chat keeps the model’s written progress updates and hides the intermediate thinking and tool rows. You can still follow each step while the model works.

## [2.6.43] - 2026-12-23

### Changed

- Thinking summaries, progress updates and tool calls now appear in order in the chat and stay visible after the reply. Tap a command to see its output. Zen mode and tool visibility preferences still apply.

## [2.6.42] - 2026-12-23

### Changed

- In the default theme, your messages now use Charcoal bubbles with white text in light mode and Graphite bubbles with soft white text in dark mode.

## [2.6.41] - 2026-12-23

### Changed

- Hiding the Android keyboard now hides the blinking cursor in text fields throughout Code Chat. Reopen the keyboard to see the cursor again.

## [2.6.40] - 2026-12-23

### Changed

- Tap the project or model button to open its picker again. Swiping still changes the selection, and a long press still opens the picker.
- Brightened the project and model dots halfway back to their original opacity. Their size and the label fade stay the same.

## [2.6.39] - 2026-12-23

### Changed

- Project and model names stay centered and fade in as you swipe. Slide back to cancel. The dots below each name are smaller and much dimmer.

## [2.6.38] - 2026-12-22

### Changed

- Swipe the project or model button on Home and in new chats, or the model button in an existing chat. The label follows your finger and the dots inside show your position. Slide back before releasing to cancel.
- Taps leave the selection alone. Hold a button to open its full picker. Model swipes use favorites, or the available catalog when you have no favorites.

## [2.6.37] - 2026-12-22

### Changed

- Progress updates share one collapsible summary in Android chats. Tap View activity to see earlier updates, commands and their output. When work finishes, the summary folds above the final reply.

## [2.6.36] - 2026-12-22

### Changed

- Swipe left or right on the model button to cycle through available favorites, or on the project button to switch projects. Tap either button to open the full picker.
- Projects with the latest chat activity appear first. Reading an old chat leaves the order alone.
- Tap the usage chart again to close it on Home or in a chat.

## [2.6.35] - 2026-12-22

### Changed

- The Android inbox lists the most recent messages first, including replies. Unread chats have a high-contrast badge, bold title and stronger preview text. Pinned chats keep their pin and appear in the Pinned filter.
- Tap the microphone on Home or in a chat to record audio. You can switch apps, lock the screen or swipe Code Chat away. Tap Stop in the app or the Android notification to attach the M4A to the original draft. You can play it, remove it or send it yourself.

### Fixed

- Paste a screenshot into the Home chat field to add it as an image alongside your message.

## [2.6.34] - 2026-12-22

### Changed

- **Black and white everywhere.** Buttons, links, switches, your message bubbles, filters, unread dots, voice messages and the Read Aloud highlight now use the tab switcher's near-black and near-white instead of blue. Dark mode flips them, so your bubbles are white with black text.
- Color is kept for meaning: red for errors, amber for chats waiting on you, green for done or connected. Project and provider icons, code and charts keep their colors.

## [2.6.33] - 2026-12-22

### Fixed

- Switching tabs in the first seconds after opening the app no longer stutters. The app now waits for the tab animation before it builds a page you have not opened yet, and skips pages you tap straight past.

## [2.6.32] - 2026-12-22

### Fixed

- On Android, the “Start a new chat” bar now appears with the chat list when you switch back to Chats.

## [2.6.31] - 2026-12-22

### Fixed

- On Android phones, tapping a tab just after launch shows the new page title and layout while its data loads. The previous page no longer stays on screen under the new tab highlight during reconnection.
- The app prepares hidden headers and Settings one at a time when idle. Issues, Pull requests and Usage wait for the first visit to request their data.

## [2.6.30] - 2026-12-22

### Fixed

- **Switching tabs no longer skips.** The page and its header change the moment you tap, together with the pill, instead of a moment later.
- The pill no longer freezes partway through its slide.
- The header no longer shows two search icons for a frame when you leave Settings.
- Settings opens right away the first time too. PRs and Usage still load on their first visit after the app starts.

## [2.6.29] - 2026-12-21

### Changed

- **New tab switcher, copied from Feedii.** A floating capsule where the open tab is a dark pill with its name.
- **Chats use the whole screen.** The tab switcher is gone inside a chat, so the message box sits at the bottom. Pages opened from Settings are full screen too.
- **Search is an icon** in the Home header that opens the search bar.
- **All, Unread and Pinned scroll away** with the chat list and come back at the top.

### Fixed

- Switching tabs is quick and steady. The highlight moves on the tap, Settings is a tab like the others instead of a page sliding in with its own bar, and nothing resizes on the way.
- Closing search after typing no longer moves the keyboard to the message box.

## [2.6.28] - 2026-12-21

### Changed

- **Back swipes now play the animation Android Settings uses.** The chat and the inbox shrink together, the chat slides toward the edge and follows your finger up and down, corners match the phone's own, and letting go finishes the way Settings does.

### Fixed

- Messages show as soon as a chat is ready again. The fade added in 2.6.27 held them back for a moment.

## [2.6.27] - 2026-12-21

### Added & Changed

- **Back swipes preview where you are going.** Swiping back out of a chat lifts it off as a rounded card over your inbox, following your thumb. Let go early and it settles back. Swiping back from the inbox shows Android's own home screen preview. Search, selection mode and an open keyboard still close first.
- **Real bottom sheets** for the model, reasoning effort, permissions and project pickers. They follow your finger when you drag them and slide away when they close.
- Messages fade in when a chat opens instead of appearing in one frame.
- A light system tick when a long press opens a menu and when a swipe action takes hold. Everything else stays silent.

Pressing a chat in the list keeps its bounce.

## [2.6.26] - 2026-12-21

- Android chat project pickers and filters show recently opened or messaged projects first.
- Read Aloud tries the system default voice if Android cannot list available voices.

## [2.6.25] - 2026-12-20

### Changed

- Home now says **Start a new chat** and keeps the project and model pickers above the same effort, Plan, permissions and usage controls available in chat. The first message uses the selected settings.

## [2.6.24] - 2026-12-20

### Added & Changed

- Restored the open, borderless full-width Android bottom tab switcher with a soft active tab pill indicator matching the screen background.
- Added an expandable **Chat without a project** quick-chat prompt bar directly above the Home tab bar (with optional project picker, model picker, voice dictation, attachments, and one-tap send).
- Moved the **New chat in a project** compose button to the top-right Home header beside the filter icon, and gave no-project chats a clean speech-bubble avatar in the inbox list.

## [2.6.23] - 2026-12-19

### Changed

- Added a whisper-soft 1dp gray hairline outline around the floating bottom navigation pill (no drop shadow).

## [2.6.22] - 2026-12-19

### Changed

- Matched the floating bottom navigation pill background color to the screen background so it blends seamlessly while contouring the icons with no shadow or outline.

## [2.6.21] - 2026-12-19

### Changed

- Removed the drop shadow and border outline from the floating bottom navigation pill for a clean flat pill surface.

## [2.6.20] - 2026-12-19

### Changed

- Replaced the solid full-width bottom navigation strip on Android with a compact centered floating pill that contours the navigation icons, with subtle border and elevation in light and dark themes.
- Updated the Android home screen header title from **Chats** to **T3 Code**.

## [2.6.19] - 2026-12-19

### Changed

- Separated the reasoning effort control from the model picker pill in the Android composer, with a dedicated **Reasoning effort** bottom sheet and 4-bar effort meter.
- Redesigned the Android **Choose a model** picker as a bottom sheet matching the Inbox mockup (search bar, horizontal provider filter chips, Favorites and More models sections, blue active highlight, and star toggles).
- Added a dedicated **Permissions** shield button and bottom sheet matching the Inbox mockup (`Supervised`, `Auto-accept edits`, `Auto`, `Full access`) with live descriptions and selection state.

### Fixed

- Prevented starting a scroll on the main chat list from triggering the row press/long-press shrink animation (`RowPressable` Android press delay).
- Eliminated white corner clipping around rounded project icons in dark mode (seamless full-bleed obsidian `project-icon.png` and rounded Android clipping in `ProjectFavicon`).

## [2.6.18] - 2026-12-19

### Changed

- Redesigned the Android chat list and sidebar with search, All, Unread and Pinned filters, larger project icons and conversation previews. Custom row layouts still work.
- Added blue outgoing and soft gray incoming message bubbles, a compact header and a model switcher that stays visible while writing. You can toggle Plan for supported models and open permissions from the composer.

## [2.6.17] - 2026-12-17

### Changed

- Reduced the Comment Bubble launcher mark by 13% so it has more room inside the icon.

## [2.6.16] - 2026-12-15

### Changed

- **App & notification icon** (`assets/code-chat/`, `withCodeChatPersonalBuild.cjs`, `agent_activity_mark.xml`): Replaced the Swiss Dialogue launcher and notification icons with the monochrome **Comment Bubble** icon (white corner-tailed speech bubble with `//` code-comment cutouts over a dark obsidian gradient).

## [2.6.15] - 2026-12-15

### Changed

- **Native send animation** (`T3SendGhost.kt`, `sendMotion.ts`, `SentBubbleShell.tsx`): The pill that flies from the composer into the new chat bubble is now drawn and animated by Android itself instead of React Native. Sending no longer re-renders every message bubble in the conversation, and no animation frame waits on JavaScript or a React Native layout pass.
- **Smoother keyboard opening in chats** (`AndroidThreadTabBar.android.tsx`, `ThreadDetailScreen.tsx`): The keyboard now slides over the bottom tab bar instead of the bar disappearing and the screen reflowing the moment the keyboard starts to open (and reappearing the moment it starts to close). The composer lands in the same spot as before.

### Fixed

- **Settings tab animation** (`T3WorkspaceNavigationModule.kt`): Selecting Settings in the bottom tab bar now slides the highlight over like the other tabs do, instead of jumping straight to it.

## [2.6.14] - 2026-12-15

### Changed

- **Synced with latest upstream T3 Code (`be450a88`, 391 new upstream commits, T3 Code 2.6.2 base)**:
  - Keep typing and editing in the composer while voice dictation is running.
  - Hold the camera shutter button to record and attach video with sound.
  - Live voice recordings send and show playable audio players right away.
  - Full-resolution pinch-to-zoom in the Android image viewer.
  - Graceful fallback card in chat when an agent creates a Home Screen widget.
  - Prompt suggestion polish on Android (accepting places the cursor at the end, and the last suggestion no longer reappears after sending).
  - Underlined inline links in chat replies, readable provider account initials, remote Claude sign-in code prompt, fixed duplicate PR/issue badge opens, and broader file preview/syntax highlighting support.
  - Preserved all Code Chat Android customizations (floating pills, fade backdrop, smooth send animation, local notifications & keep-alive service, Read Aloud audio focus, and T3 Connect config).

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

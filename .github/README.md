<p align="center">
  <img src="../apps/mobile/assets/code-chat/project-icon.png" width="96" height="96" alt="Code Chat icon" />
</p>

<h1 align="center">Code Chat</h1>

<p align="center">Your coding agents, in an Android app that feels like a messaging app.</p>

<p align="center"><strong>An unofficial fork of <a href="https://github.com/pingdotgg/t3code">T3 Code</a>.</strong><br />Not affiliated with, endorsed by, or maintained by T3 Tools, Inc.</p>

Code Chat is a personal Android build based on the T3 Code source code. T3 Code does the heavy lifting: the server, the agent integrations, syncing, remote access, and the mobile app this one started from. Code Chat changes how the Android app looks and feels.

**Looking for the official app?** Get T3 Code from [t3.codes](https://t3.codes) or [pingdotgg/t3code](https://github.com/pingdotgg/t3code).

## What's different

- **A messaging-style inbox.** Search your chats, or filter them by unread and pinned.
- **Full-screen chats.** Message bubbles, a flat header, and a composer with the model, plan and permission controls within reach.
- **A floating tab switcher**, and Android back swipes that preview where you're going.
- **On-phone notifications.** A quiet background connection raises alerts on the device, with no push relay.
- **Read Aloud that shares the speaker.** Music and videos pause while a reply is read, then resume.
- **A black and white look.** Color is kept for things that mean something, such as errors and chats waiting on you.

The [changelog](../docs/code-chat/CHANGELOG.md) lists every release. The [project guide](../CODE_CHAT.md) shows where the changes live.

## Build it

There is no store listing. Code Chat is built from source and connects to a computer running the T3 Code server.

1. Set up the repository with the [development runbook](../docs/operations/00_development.md#first-checkout).
2. Create your own Android signing key, and point [`release.json`](../apps/mobile/assets/code-chat/release.json) at it. The key used for the personal build is not in this repository.
3. Follow [Building Code Chat](../docs/code-chat/RELEASING.md) to make the APK.
4. Connect the app to your computer with the [remote access guide](../docs/user/remote-access.md).

If you publish your own version, give it your own name, icon and package ID.

## Branches

- `android/conversation` is Code Chat.
- `main` is a copy of upstream T3 Code, without Code Chat's changes.

## Credits

Code Chat exists because of [T3 Code](https://github.com/pingdotgg/t3code), made by [T3 Tools, Inc.](https://t3.codes) and [its contributors](https://github.com/pingdotgg/t3code/graphs/contributors). Their full commit history is kept in this repository, and [their original README](../README.md) is still here.

Please report Code Chat problems here, not to the T3 Code team. If a bug also happens in the official app, follow [their contributing guide](../CONTRIBUTING.md).

## License and trademarks

The source code is under the [MIT License](../LICENSE), Copyright (c) 2026 T3 Tools Inc.

T3 Code, T3 Connect, T3 Tools and their logos belong to T3 Tools, Inc. and are not covered by that license. They appear here only to say where the code came from, and in files inherited from upstream. See the [trademark policy](../TRADEMARK.md).

> Historical reference: the shipping iOS and Android UI is in `../sarvathra-mobile`. This SwiftUI client is retained for protocol provenance and its credential helper.

# Sarvathra for iOS

A personal companion for capturing thoughts, following live transcripts, and reviewing useful suggestions from agents running on your Mac.

This standalone Git repository contains a native SwiftUI app with real Bluetooth discovery/transport inspection and demo conversation/agent screens. Android and the Mac/Rust service belong in separate repositories. No third-party iOS dependencies are needed. Recorder authentication requires credentials for the existing Plaud account; the iOS app makes no cloud requests.

## Run

Requires Xcode with an iOS 17+ SDK. Open `Sarvathra.xcodeproj`, select the **Sarvathra** scheme and an iPhone simulator, then run. For a physical iPhone, choose your development team under Signing & Capabilities and adjust the placeholder bundle identifier if needed.

```sh
open Sarvathra.xcodeproj
xcodebuild -project Sarvathra.xcodeproj -scheme Sarvathra \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /private/tmp/sarvathra-derived \
  CODE_SIGNING_ALLOWED=NO build
```

## Explore the prototype

- **Conversations:** search sample conversations by title or summary, filter by topic, and open summaries, highlights, and transcripts.
- **Live session:** sample phrases appear over time. Pause, resume, highlight a phrase, and save or discard the conversation. After 24 active seconds, review and edit a sample follow-through suggestion.
- **Agents:** enable or disable the follow-through suggestion and manage saved drafts. Organizer and context finder switches store preview preferences only.
- **Connect:** scan for nearby recorders, establish a BLE connection, discover services, read battery where available, disconnect, and share diagnostics. Import recorder credentials into Keychain and attempt the protocol-20 encrypted ownership handshake. List and download supported Note Pro recordings, decrypt them locally, and share validated Ogg Opus files. Run the bounded 45-second live-audio experiment while the recorder is idle. A Mac address can be saved locally; no Mac connection is attempted.

Demo conversations and drafts live in memory. A bounded Bluetooth diagnostic report persists in the local cache; downloaded recordings persist in protected app storage excluded from backup. The Mac address persists in preferences; imported recorder credentials persist in this iPhone’s Keychain. Bluetooth access is requested when you tap Find recorder. The app downloads selected recorder files and can explicitly start a short live-audio test over Bluetooth; it does not access the iPhone microphone, a network endpoint, or an AI service. Protocol-20 authentication succeeded on the user’s Note Pro on 2026-12-03; sustained connection stability and repeat reconnects remain to be checked. Recording listing, a complete short-file download, and local audio decryption are hardware-verified on this Note Pro. Built-in playback, streaming, transcription, agent execution, and conversation persistence remain integration work. The [live-audio probe](docs/LIVE-AUDIO-PROBE.md) verified continuous audio delivery during recording on this Note Pro: timed pre-stop snapshots decode successfully. Incremental decoding and live Mac transport remain to be built. See [recording transfer](docs/RECORDING-TRANSFER.md), [credential setup](docs/RECORDER-SETUP.md) and [Bluetooth implementation and device check](docs/BLUETOOTH.md).

## Structure

- `Sarvathra/Views/`: library, session, detail, agents, and connection screens.
- `Sarvathra/Bluetooth/`: CoreBluetooth lifecycle, credential validation/Keychain storage, RSA/ChaCha session authentication, and transport identifiers.
- `Sarvathra/Models/AppStore.swift`: observable preview state and synthetic content.
- `Sarvathra/Design/Components.swift`: colors, typography, waveform, and reusable controls.
- `docs/DESIGN.md`: visual direction and Mobbin references.

Use four-space indentation and descriptive Swift type names. `ViewState` aliases SwiftUI's existing state property wrapper to avoid selecting the newer SDK's same-named compiler macro. Shared application state uses `ObservableObject`.

## Manual review

Check search/empty results and all topic filters; navigate into and back from a conversation; pause/resume a session; save a highlight; edit/save a suggestion; save/discard a session; and verify the new conversation and draft appear in their lists. Disable follow-through, start another session, and confirm its suggestion stays hidden. Check small iPhones, larger Dynamic Type, and VoiceOver before treating the layout as finished.

Run `sh scripts/check-bluetooth.sh` for checks covering UUIDs, candidate filtering, battery/device-information decoding, transport completeness, compact Note Pro advertisements, protocol-20 fragments, credential validation, encrypted handshake/replay rejection, recording transfers, local decryption, and live-probe packet handling. The script requires OpenSSL and FFmpeg for independent synthetic fixtures. Run `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s Tests -p 'test_*.py' -v` for offline Mac credential-helper checks. No automated UI tests are configured. Building validates compilation, not interaction or appearance. Real Bluetooth behavior must be checked on an iPhone using the walkthrough in `docs/BLUETOOTH.md`.

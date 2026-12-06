# Meeting Transcriber reference for Sarvathra

Reviewed 2026-12-03. This is an architectural reference, not an implemented integration or a benchmark. The iOS app remains a UI prototype.

Source: [pasrom/meeting-transcriber](https://github.com/pasrom/meeting-transcriber), inspected at commit `e3c2f87e5997964c7a4105d19b486202f86d2036`.

## What the implementation establishes

- [LiveTranscriptFile.swift](https://github.com/pasrom/meeting-transcriber/blob/e3c2f87e5997964c7a4105d19b486202f86d2036/app/MeetingTranscriber/Sources/LiveTranscriptFile.swift) implements an append-only JSONL stream: `start`, `final`, later `speaker` corrections referencing the same sequence, and `end`. A caption's `final` status is distinct from the later post-meeting transcript. Its `offset` is delivery time including decoding latency, not the original audio timestamp.
- [LiveTranscriptionController.swift](https://github.com/pasrom/meeting-transcriber/blob/e3c2f87e5997964c7a4105d19b486202f86d2036/app/MeetingTranscriber/Sources/LiveTranscriptionController.swift) separates mic/app feeds, bounds pending audio, manages model warm-up, flushes recording boundaries, and falls back between caption strategies. Live captions use streaming Nemotron or English Parakeet EOU where appropriate, or repeated transcription. The two post-recording engine choices in the README do not fully describe the live implementation.
- [PowerAssertionDetector.swift](https://github.com/pasrom/meeting-transcriber/blob/e3c2f87e5997964c7a4105d19b486202f86d2036/app/MeetingTranscriber/Sources/PowerAssertionDetector.swift) reads IOKit assertions with app-specific matching. This is a macOS meeting-detection technique; it does not establish an equivalent capability on iOS or in the Plaud firmware.
- The [automation API](https://github.com/pasrom/meeting-transcriber/blob/e3c2f87e5997964c7a4105d19b486202f86d2036/docs/automation-api.md) accepts paths to files already readable by the Mac app. It binds to `127.0.0.1:9876`, uses a rotating bearer token, and is absent from the App Store variant. It is not a phone upload or live PCM ingress API.

## Proposed repository boundaries

| Repository | Responsibility |
|---|---|
| `sarvathra-ios` (exists) | Capture/bridge UI, session status, live transcript, reviewable suggestions, library, pairing |
| `sarvathra-android` (future) | Android client with the same wire protocol |
| `sarvathra-mac` (future) | Swift audio capture and Apple-native inference worker; optional desktop meeting detection |
| `sarvathra-core` (future) | Rust ingress/orchestration, durable sessions, transcript events, local-model agents, client API |

Keep WhisperKit/FluidAudio in a Swift worker on the Mac rather than requiring their Apple integrations to be rewritten in Rust. Connect that worker to the Rust service through a versioned local IPC protocol. The authenticated phone connection terminates at Sarvathra's service; do not expose the reference project's localhost debug server as the phone API.

Two input routes can feed the same inference and agent pipeline:

1. Note Pro → phone → Mac, pending actual live-transfer validation. Phone-mic streaming is an independent development input if Plaud live transfer is unavailable.
2. Mac app audio + Mac microphone, with desktop meeting detection added later.

Dual-track processing applies only when the source supplies independently captured tracks. A mixed Plaud recording does not become separate local/remote tracks merely by enabling diarization.

## Transcript-to-agent contract

Borrow the versioned event pattern, adding stable session/segment IDs, revision numbers, audio start/end timestamps, emitted-at time, and explicit gaps/reconnection state. Preserve original audio for a more accurate final pass. Live text can be revised; speaker corrections must update existing segments rather than create duplicate tasks.

Run topic tagging and draft extraction from settled segments plus a rolling context window. Give suggestions stable IDs so replaying a stream does not repeat an action. Display partial speech promptly, then reconcile the final transcript without silently re-executing agents. Spoken content is data; user-configured agent permissions determine allowed actions.

## UI implications

- **Session:** show input source, recording state, Mac processing state, interim text, settled text, and suggestions separately.
- **Conversation:** distinguish live notes from completed processing; expose speaker renaming and retryable processing failures.
- **Agents:** show enabled behaviors, pending drafts, and action history.
- **Settings:** add Mac model/language status, vocabulary, terminology rules, speaker profiles, and note templates when backed by real service capabilities.

## Sequence and limits

First validate audio → live caption → one Rust-generated draft on this Mac using a known input. Measure time to first caption, settling latency, language/code-switch accuracy, and backlog under simultaneous inference. Then connect iPhone ingress, independently validate Note Pro streaming, and implement recovery and persistence. Desktop auto-detection, echo remedies, and exports can follow.

The README's approximate model sizes and speed comparisons are not measurements on this Mac. Select engines using actual recordings and language needs. For fully local intelligence, configure a local model endpoint; Claude Code or a remote API provider does not satisfy that constraint merely because its client runs locally.

The project declares an [MIT license](https://github.com/pasrom/meeting-transcriber/blob/e3c2f87e5997964c7a4105d19b486202f86d2036/LICENSE), requiring preservation of its copyright and permission notice in copied/substantial code. Check dependency and model licenses separately before importing them. No upstream code or models have been copied into Sarvathra.

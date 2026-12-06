# Phone-owned agent, cloud inference

## Responsibility boundaries

1. Native recorder code on the phone authenticates to Plaud, decrypts/decodes audio, resamples PCM, and persists pending chunks locally. Plaud credentials never go to Modal.
2. A Rust core on the phone can own session state, transcript commits, proposal validation, retry bookkeeping, and tool scheduling. Expose a small native interface to Swift/Kotlin and React Native; do not rely on a JS timer to keep it alive in the background.
3. Modal provides inference behind the versioned API. Phone-local tool adapters apply permissions and execute approved actions. Cloud responses are untrusted proposals.
4. The live media path is phone → Cloudflare Realtime SFU → Modal's WebSocket receiver. A trusted Worker/control service holds the SFU secret, prepares a warm Modal session, negotiates the phone's WebRTC publication, attaches the adapter, and relays transcript events back to the phone. Bounded HTTPS submissions remain available for tests and backfill. Optional future Mac routing uses a separate readiness lease.

## Lifecycle constraints

iOS suspends ordinary background apps. Bluetooth-central mode permits processing Bluetooth events, not unlimited unrelated agent computation. User-started finite work may use `BGContinuedProcessingTask`; it can expire or be canceled and is not an always-on daemon. Use native capture/transport, durable checkpoints, and explicit pause/resume state. Test the exact Plaud streaming path while locked on a physical phone before promising continuous operation.

Android can use the appropriate foreground service/companion-device APIs with a visible notification. Background start and microphone permissions still constrain behavior. Both platforms may terminate the process.

Running an agent on the phone does not confer cross-app automation privileges. On Apple, implement authorized native APIs and App Intents/Shortcuts. Android AppFunctions let an agent call its own app's functions; discovering/calling other apps requires a privileged permission reserved for authorized system assistants. Gemini's consumer UI automation is a separate feature, not a permission inherited by Sarvathra.

## Next mobile integration

- Explicit cloud-processing opt-in and secure development-token provisioning.
- Native 16 kHz export plus a durable outbox; keep audio until a successful response is saved.
- Persist request IDs and results. Retries must not duplicate reminders or events; reconcile uncertain tool completion before retrying.
- Commit utterances before planning, with revocation/revision handling for corrections. Treat live speaker labels as provisional.
- Background interruption tests, airplane-mode recovery, expired credentials, model cold starts, and duplicated response delivery.
- Initially offer note creation inside Sarvathra. Add reminders/calendar only with native permission adapters and user review.

## Sources checked 2026-12-04

- [Apple background execution modes](https://developer.apple.com/documentation/xcode/configuring-background-execution-modes)
- [Apple continued processing tasks](https://developer.apple.com/documentation/backgroundtasks/performing-long-running-tasks-on-ios-and-ipados/)
- [Android foreground service restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
- [Android AppFunctions privileges](https://developer.android.com/ai/appfunctions)
- [Modal cold starts](https://modal.com/docs/guide/cold-start)
- [NVIDIA Nemotron 3 diarization](https://huggingface.co/nvidia/Nemotron-3-Diarization)
- [SGLang engine API](https://docs.sglang.io/docs/basic_usage/offline_engine_api)
- [Cloudflare SFU WebSocket adapter](https://developers.cloudflare.com/realtime/sfu/features/media-transport-adapters/websocket-adapter/)
- [UniFFI Swift/Kotlin bindings](https://mozilla.github.io/uniffi-rs/latest/)

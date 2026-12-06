# Mobile processing through Cloudflare

Both Android and iOS use the fixed authenticated Cloudflare Worker for audio,
results, categories, skills, Ask and knowledge sync. Phones never connect directly
to Mac LAN services. USB is for development only. Cellular and other Wi-Fi networks
work while the Mac and its outbound Cloudflare Tunnel are reachable.

## Uploads and recovery

Android WorkManager uploads saved audio in 8 MiB parts, with a SHA-256 checksum per
part. Each part commits atomically on the Mac; retries discover the next saved
part. Lost acknowledgements safely replay the same part or completion request.
After acceptance the persisted DBOS job ID drives status/result polling. Categories
and language stay frozen once an upload starts. Network loss or Mac downtime retains
progress. The maximum file size is 2 GiB; 500 MB does not become a single HTTP request.

The existing iOS small-WAV-chunk transcription flow already uses Cloudflare. Its
knowledge sync now uses the same public origin. Both transports reject redirects
and retain standard TLS validation. Neither has a LAN fallback.

## Setup

Build/start the Rust worker, DBOS orchestrator and knowledge service on the Mac.
Configure the Worker with its separate inference credential and authenticated tunnel.
Run `node scripts/prepare-mobile.mjs` in `sarvathra-pipeline` to regenerate private
setup files from existing Cloudflare credentials. New provisioning contains only a
client credential and an optional knowledge-enabled flag, never backend credentials.
Existing installations migrate saved configuration automatically on app update.

Provisioning is Keystore-protected on Android and Keychain-protected on iOS.
Jobs, audio and credentials are not bundled in the apps. Keep setup files outside Git.

## Background behavior

Android uploads use a foreground data-sync notification; result polling is durable
WorkManager work. Notifications open the recording or completed Ask answer. Android
uses polling, so Doze, network loss and force-stop can delay delivery. iOS Ask retains
APNs. Inference, summaries and skills run on the Mac; no Modal fallback is enabled.

## Earlier LAN validation (superseded routing)

### 5 December 2026

- Physical Fold: imported NotePin recording, 253.8 seconds, uploaded over Wi-Fi;
  three local transcription chunks, summary and category shown in Library.
- Second physical recording: 16-second upload, result persisted and completion
  notification posted while the app was backgrounded.
- Existing results survived repeated release updates. Ask answered a question
  about the podcast; opening its citation sought the recording to 00:51.
- Ask completion notification posted; categories and saved Meeting brief skill
  loaded through Android. The short recording's automatic skill run completed.
- Kotlin tests cover transfer, reconnect, battery, cached imports, timestamp/result
  validation, bounded responses, setup validation, source verification and long
  skill sampling. Jest covers durable-only Android Ask capability and category
  forwarding. Rust/TypeScript tests cover taxonomy identity and real-worker recovery.
- Not a 500 MB end-to-end benchmark. Google/Notion OAuth accounts were not connected
  as part of this test. No realtime integration or FCM infrastructure was added.

Final verified release APK SHA-256:
`424c18eb3fd29075c9cb146036956d5be2e5dc55c0ac83698881ecf1ad0f3d56`.
The long recording's first cloud Meeting brief run timed out; the Android retry
control successfully resubmitted it without retranscribing or reuploading audio.

On 5 December, the failed long-recording Meeting brief was retried successfully
through the Mac. Existing phone endpoints and credentials continue working without
an app update. See the pipeline README for local service and tunnel requirements.


## Cloudflare routing verification — 5 December 2026

Both release builds were installed on the connected Fold and iPhone. The Fold
retained its recordings and returned a fresh Ask answer with the LAN gateway
disabled. Android native tests passed (27). A real WAV completed the full public
Cloudflare-to-Mac pipeline. A separate 500 MiB generated transport fixture committed
63 parts with resume verification; it was not sent for transcription. Full details
and limits are in `../../sarvathra-pipeline/docs/VALIDATION.md`.

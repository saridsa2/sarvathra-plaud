# Verification — 2026-12-04

Deployed Worker: `https://sarvathra-edge.s-satya-suman-f4c.workers.dev`.

## Controller checks

`npm run check` passed. `npm test`: **8 tests passed** covering authentication before dispatch, serialized and idempotent setup retries, per-item SFU failures, service-secret isolation, same-origin Modal redirects, restricted publication input, alarm cleanup, failed-close retries, and already-closed/expired resource handling. `wrangler deploy --dry-run` and actual deployment succeeded.

SFU, Modal, and device credentials are separate. The private local credential files have mode `600`; scanning edge source files found no credential values. Worker service secrets were provisioned through Wrangler stdin. Application observability is disabled to avoid collecting request payloads or transcript responses in Worker logs.

## Actual audio path

Command:

```sh
node scripts/smoke_browser.mjs https://sarvathra-edge.s-satya-suman-f4c.workers.dev
```

The harness generated synthetic speech using macOS `say`, published it as Opus from a real Chromium WebRTC PeerConnection, and let the deployed Worker attach Cloudflare's PCM WebSocket adapter to Modal. Transcripts were fetched through the Worker. No microphone, Plaud recording, or personal transcript was used.

| Observation | Result |
| --- | --- |
| Modal session preparation | 11.31 seconds |
| Browser connection | WebRTC and ICE connected |
| RTP packets sent | 567 |
| Partial transcript events | 3 |
| First caption after starting synthetic speech | 5.71 seconds |
| Complete test phrase observed | 9.77 seconds |
| Adapter, track, and Modal session cleanup | Acknowledged, `closed: true` |

Recognized text: “This is a synthetic test of live transcription. Please save a note about the design meeting.” Every caption remained `agent_eligible: false`; no action was executed.

These timings describe one functional run, not a latency or accuracy benchmark. Preparation and negotiation occur before the caption timings. A separate Python aiortc probe stalled during transport negotiation; the successful end-to-end evidence is from Chromium.

## Not yet verified

The native iPhone publisher, Plaud PCM injection into WebRTC, locked-screen behavior, TURN fallback, network handover/recovery, durable phone backfill, streaming diarization, final utterance commitment, and Rust agent execution. The existing iOS app is not connected merely by this deployment. This establishes the cloud transport/inference path and its control API.

> Retired component: Modal inference is no longer used by the current deployment. See `../sarvathra-pipeline` for the Mac processing service. Do not deploy this component as part of normal setup.

> **Retired deployment (5 December 2026):** Active inference now runs in
> `../sarvathra-pipeline` on the Mac. This Python/Modal implementation remains as
> historical reference. Do not redeploy it as a fallback.

# Sarvathra inference

Separate Modal backend for a phone-owned agent. The phone owns tool permissions, durable agent state, approvals, and execution. Modal runs Whisper large-v3, Nemotron 3 speaker diarization, and Qwen3-8B through SGLang. These are initial models to benchmark, not a claim of best accuracy.

## Develop and deploy

```sh
uv sync
uv run pytest -q
# Once, using an authenticated Modal profile:
uv run python scripts/configure_auth.py
MODAL_IMAGE_BUILDER_VERSION=2025.06 uv run modal deploy modal_app.py
uv run python scripts/smoke.py --url https://YOUR-WORKSPACE--sarvathra-inference-api.modal.run
uv run python -m scripts.smoke_realtime --url https://YOUR-WORKSPACE--sarvathra-inference-api.modal.run
```

The auth setup creates a dedicated bearer token in `~/Library/Application Support/Sarvathra/backend/modal-auth.json` (mode 600) and a Modal Secret. It never embeds Modal account credentials or Plaud credentials in the client. Provision the dedicated token through Keychain/Keystore for a private development client; public distribution needs device enrollment and short-lived tokens. The token is a single-user development credential, not multi-tenant authentication.

All three L4 pools have zero minimum containers, one maximum container each, and a 60-second idle window. The CPU gateway also scales to zero. An authenticated request can start paid GPU work; unauthenticated requests are rejected before dispatch. Model weights are pinned to revisions and cached in images; cold model initialization still takes time. `/health` reports gateway availability, **not** GPU readiness.

## API v1

Every POST requires `Authorization: Bearer <dedicated token>`.

| Route | Input | Result |
| --- | --- | --- |
| `GET /health` | None | Protocol and input limit |
| `POST /v1/prewarm` | `{"models":["transcription","diarization","planning"]}` | Workers that finished loading |
| `POST /v1/transcriptions` | Raw `audio/wav` | Timestamped transcript segments |
| `POST /v1/diarizations` | Raw `audio/wav` | Speaker turns, including overlaps |
| `POST /v1/agent/plans` | JSON | Summary, category, proposed phone actions |
| `POST /v1/recordings/metadata` | `request_id`, `transcript`, `excerpts` | HTTP 202 with a signed job ticket in the Modal deployment |
| `GET /v1/recordings/metadata/result` | `ticket` query parameter and API authorization | HTTP 202 while pending; titles, tags, summary and grounded evidence when ready |

Audio must be mono PCM16 WAV at 16 kHz, 0.1–120 seconds. Query parameters: `session_id` (UUID), `chunk_index` (nonnegative integer), `start_sample` (absolute 16 kHz offset, default 0), optional `language` (`en`, `hi`, etc.), and `mode` (`window` by default, `recording` for a completed recording). Original Plaud encrypted captures/OGG must be decoded and resampled on the phone first.

Window transcription is provisional and returns `agent_eligible: false`. Completed-recording results are stable submissions, not a guarantee of transcription correctness. Long recordings use client-side chunking; the current iOS implementation is described below. Other clients must supply their own chunking/merging behavior. Do not label successive overlapping windows as final. Identical audio and parameters yield a stable event ID. The phone must deduplicate events and persist pending inputs; retries can recompute inference. There is no server job ledger or exactly-once execution guarantee.

Diarization speaker IDs are scoped to **one request**, not persistent identities across chunks or meetings. Persistent streaming speaker caches and live transcript commitment are not implemented yet.

## Saved-audio phone flow

Metadata runs as a spawned Modal call. The Worker polls its result every five
seconds, avoiding Cloudflare's origin timeout during model cold starts. Job
tickets expire after ten minutes and remain between the Worker and Modal. The
phone receives the final metadata response and retains its saved transcript if
the bounded processing window expires.

The iOS client uploads decoded, resampled recordings through the edge controller's
ordinary HTTPS batch routes. It persists each completed 110-second chunk before
requesting metadata, so a retry can resume without retranscribing successful
parts. Model timestamps are bounded to the uploaded audio and then offset into
the recording. Chunk boundaries can still split words; cross-chunk alignment and
speaker identification are not part of this first batch flow.

Metadata input is limited to 12,000 UTF-8 bytes. The phone samples excerpts for
long recordings and labels those suggestions accordingly. The full transcript
remains on the phone. Entity and decision candidates require exact transcript
evidence and remain unverified when synced to the separate Mac knowledge service.
The phone currently needs to remain open during processing. Realtime endpoints
remain available for experiments but are not integrated into this flow.

## Cloudflare Realtime receiver

The intended live path is phone WebRTC → Cloudflare SFU → Modal WebSocket adapter receiver. A trusted control service first calls `POST /v1/realtime/sessions` with the API bearer token. This warms the transcriber before returning a session ID and a scoped `ingress_url`. Supply that URL only to Cloudflare's adapter creation API (`location: remote`, `outputCodec: pcm`); do not expose or log it in the frontend. The SFU App Secret stays in the control service.

At recording start, the control service can call `/v1/prewarm` for the other selected models concurrently. This starts or reuses their containers; it is not a persistent keepalive lease. A controller can renew readiness within the 60-second idle window while live processing is active, then stop on session closure. The phone buffers during startup. Long Modal HTTP calls can return a same-origin 303 result-polling redirect; clients must follow it without logging the attempt token. SFU WebSocket handshakes do not follow redirects, which is why session preparation precedes adapter creation.

The receiver accepts Cloudflare protobuf packets containing 48 kHz interleaved stereo PCM16, resamples to 16 kHz mono, and transcribes rolling 12-second windows every three seconds. Duplicate packets are ignored; missing packets start a new timestamp epoch and emit an `audio.gap` event. Queue overflow emits `inference.lag`; the phone must retain audio for backfill. These are partial captions, **not agent-authorized final utterances**.

Poll `GET /v1/realtime/sessions/{id}/events?after={cursor}` with the API token for results. A control service can relay these events to the phone. Call `DELETE /v1/realtime/sessions/{id}` when finished, and close the CF adapter separately. Scoped ingress tokens permit reconnection until expiry.

This development receiver permits two sessions, each expiring after 55 minutes, with a 30-second audio-idle timeout. It retains only the latest 64 events and 12 seconds of PCM in the CPU container's memory. It is **not durable session storage**: redeployment/container loss requires a new session and phone-side backfill. A cursor older than retained events returns `backfill_required`. The gateway is deliberately limited to one container; production needs a durable session/event store before horizontal scaling.

The backend's `smoke_realtime` harness emulates CF's packet format over a real Modal WebSocket. The separate [edge controller](../sarvathra-edge/README.md) now provisions SFU sessions and connects the adapter using the supplied SFU application credential. Its Chromium smoke test verified actual WebRTC → Cloudflare SFU → Modal → transcript delivery; see [edge verification](../sarvathra-edge/docs/verification.md). The native phone publisher is still to be connected.

Plan input:

```json
{"request_id":"936b84dc-8230-40d7-814b-75c16413d3b7","transcript":"Please create a note about our design meeting.","tools":["create_note"]}
```

Transcripts in plan requests are limited to 12,000 UTF-8 bytes. Tools may include `create_note`, `create_reminder`, and `create_calendar_event`. Responses contain proposals, never executed actions. Tool names and verbatim transcript evidence are validated. The phone still must validate arguments, obtain OS permissions, resolve ambiguous dates, and authorize execution. Model-generated proposals cannot grant permissions.

## Data and integration limits

Cloud processing sends audio/text to Modal. Do not label this mode “local only.” The app must explicitly select cloud processing. Application code does not persist input audio or transcripts to a database or volume, and does not deliberately log them. Modal transports function inputs/results and applies its own platform retention; this is **not** a zero-retention guarantee.

The current app has not yet been connected to these endpoints. Rust phone runtime, durable outbox, Keychain provisioning, native background processing, transcript UI updates, and OS action adapters are separate integration work. The deployed Cloudflare control service is in `sarvathra-edge`. See [phone architecture](docs/phone-agent.md).

Deployment and measured checks: [verification](docs/verification.md).

## Library Ask

`POST /v1/recordings/chat` accepts a bounded question, excerpts selected across
recordings, recording IDs/titles/timestamps, and up to eight history messages.
It returns a signed polling ticket; `/v1/recordings/chat/result` returns an answer
with validated exact quotations. Qwen cannot call tools here. Evidence matching
verifies provenance, not the logical truth of every sentence in an answer.
The phone reaches this through the edge `/v1/audio/chat` route. No SFU is used.

With Modal client 1.5.4, use `MODAL_IMAGE_BUILDER_VERSION=2025.06 modal deploy
modal_app.py`. The workspace legacy builder tries to compile an old aiohttp against
Python 3.12; a per-command builder override avoids changing workspace defaults.

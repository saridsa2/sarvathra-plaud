> Deployment note: this folder is part of the monorepo. Use the Mac provider for the current app. Realtime/Modal sections below document legacy experiments. Configure your own account, origins and APNs identifiers using [the deployment checklist](../docs/DEPLOYMENT.md).

> **Current inference:** `INFERENCE_PROVIDER=mac` routes Ask, skills, transcription
> and metadata to the authenticated Mac ingress configured by `INFERENCE_ORIGIN`
> and `INFERENCE_TOKEN`. Modal is retired; realtime is disabled. Cloudflare retains
> API routing, durable phone jobs, categories/skills and APNs notifications.

# Sarvathra edge controller

> Current agents (5 December): saved skills run automatically after new recordings finish transcription. The workflow editor and manual recording picker have been removed from the app. See [the current skills contract](../docs/sarvathra/skills.md) for execution, recovery, and validation limits.

Private Cloudflare Worker for **phone WebRTC → Cloudflare Realtime SFU → Modal transcription**. The phone owns agent execution. Audio bypasses the Worker; the Worker authenticates the device, prepares inference, negotiates the publisher, attaches SFU egress, and relays transcript events.

Deployment: `https://sarvathra-edge.s-satya-suman-f4c.workers.dev`

## Develop and deploy

```sh
npm ci
npm run check
npm test
npm run deploy
python3 scripts/configure_secrets.py
node scripts/smoke_browser.mjs https://sarvathra-edge.s-satya-suman-f4c.workers.dev
```

Wrangler uses the existing Cloudflare login. Secrets are provisioned over stdin from `~/Library/Application Support/Sarvathra/backend/`: `cloudflare-sfu.json`, `modal-auth.json`, and a generated `edge-auth.json`. They are never bundled into source or the mobile app. The dedicated **client** token belongs in the phone's Keychain/Keystore; SFU and Modal service credentials stay in the Worker. This is single-user development authentication, not public device enrollment.

The synthetic smoke test uses macOS `say`, `ffmpeg`, and an isolated headless instance of the installed Google Chrome. It does not capture a microphone or upload personal recordings. It checks actual WebRTC, SFU egress, transcription polling, and cleanup. A successful deployment or HTTP health check alone does not establish that audio flows. See [measured verification](docs/verification.md).

## Saved audio (current phone integration)

`POST /v1/audio/transcriptions` forwards bounded mono PCM16 16 kHz WAV chunks to
Modal. It accepts the backend's `session_id`, `chunk_index`, `start_sample`,
`language`, and `mode` query parameters. `POST /v1/audio/metadata` accepts JSON
with `request_id`, `transcript`, and `excerpts` and returns title/tag suggestions
and a summary. Both require the dedicated client bearer token.

These are ordinary HTTPS requests. They do not create SFU sessions, adapters, or
live streams. The Worker handles backend result polling without exposing service credentials
or internal result tickets to the phone. The deployed provider is the Mac. Audio is not
persisted by this Worker. The client retains the original file and completed
chunks for retries. Transcription and metadata can incur cold-start delays.

## Mobile audio and knowledge relay

Android uploads use `/v1/processing/uploads/{uuid}` with 8 MiB SHA-256-checked
parts and durable resume state on the Mac. Job status, results and pause/resume
use `/v1/processing/jobs/{uuid}`. Knowledge writes use `/v1/knowledge/recordings`.
All routes require the mobile client credential; the Worker substitutes its
backend credential, rejects redirects and streams bounded bodies through the
existing authenticated tunnel. Only explicit paths/methods are forwarded.
There is no client-supplied destination or LAN fallback. Mac outages return a
retriable error; phones retain audio and the Mac retains committed parts.

## Realtime phone protocol (not integrated yet)

All `/v1/` requests require `Authorization: Bearer <CLIENT_TOKEN>`. JSON bodies use `Content-Type: application/json`. The public `GET /health` reports gateway availability, not model readiness.

1. Generate a UUID v4 for the recording attempt. `POST /v1/live/sessions` with `{"session_id":"<uuid>"}`. This starts or reuses the Modal transcriber and returns `state: ready`, an expiry, and ICE server configuration. Buffer audio during preparation.
2. Create a WebRTC PeerConnection with one send-only Opus audio transceiver. Gather ICE candidates, then `POST /v1/live/sessions/<uuid>/offer` with `{"mid":"0","sessionDescription":{"type":"offer","sdp":"..."}}`. Apply the returned answer.
3. Wait for the PeerConnection to become connected. `POST /v1/live/sessions/<uuid>/start` attaches SFU egress to the prepared Modal receiver. Begin sending the recording audio once it succeeds.
4. Poll `GET /v1/live/sessions/<uuid>/events?after=<cursor>`. Advance the cursor only after consuming events. Polling renews the session lease. When not polling, send `POST .../heartbeat` every 30 seconds.
5. Before ending, retain local audio and consume the desired captions. `DELETE /v1/live/sessions/<uuid>` closes the adapter, publisher track, and Modal session. It is **not** a final-transcript flush. `202` means cleanup is pending and the durable alarm will retry. Close the local PeerConnection as well.

The phone receives no SFU App Secret, Modal API token, or scoped ingress URL. The controller accepts no caller-chosen publisher session or WebSocket endpoint. Live captions remain provisional, `agent_eligible: false`; they must not directly execute phone actions.

## Recovery and limits

A Durable Object serializes mutations and stores resource identifiers, the scoped ingress credential, the SDP answer for retries, and cleanup deadlines. It does not store audio or transcript text. Modal's existing receiver keeps bounded audio/events in memory; a Modal restart still requires reconnect and phone-side backfill.

Repeated successful prepare/offer/start requests reuse known allocations. A different offer requires a new session. Interrupted/uncertain creates are not blindly replayed: reconnect with a new UUID. Allocations whose creation responses were lost may survive until upstream expiry. This is not exactly-once session creation.

Limits: two simultaneous sessions, 55-minute maximum duration, three minutes to negotiate initially, and two minutes without heartbeat/event polling before cleanup. Closed-attempt tombstones last one hour, with at most 32 retained records. Cleanup retries once per minute. Expired SFU sessions and already-closed tracks count as closed. Model containers remain configured to scale to zero; this Worker does not keep idle GPUs warm.

The native Plaud-to-WebRTC publisher, durable audio outbox/backfill, TURN fallback for restrictive networks, stable live utterance commitment, streaming speaker identity, and phone Rust agent integration are still separate work. The current app is not automatically connected by deploying this Worker. Cloud mode sends audio to Cloudflare and Modal; it is not local-only processing.

## Reference contracts

- [Cloudflare publication sequence](https://developers.cloudflare.com/realtime/sfu/get-started/connection-patterns/#publish-audio-or-video)
- [SFU WebSocket adapter](https://developers.cloudflare.com/realtime/sfu/features/media-transport-adapters/websocket-adapter/)
- [Resource cleanup errors](https://developers.cloudflare.com/realtime/sfu/observability/error-codes/)
- [Modal backend](../sarvathra-backend/README.md)

## Background Ask jobs and notifications

`POST /v1/ask/jobs` accepts a UUID `request_id`, the existing validated chat
payload, and an optional installation `device_id`. It returns immediately after
saving the job and scheduling a Durable Object alarm. Repeating the same request
ID/body returns the existing job; changing its body returns 409.
`GET /v1/ask/jobs/{request_id}` returns its phase and completed result.
The existing bearer credential scopes these routes to this private installation.
This is not a multi-user authorization model.

Alarms submit to Modal once, then poll its signed ticket independently of the
phone. Uncertain submission is failed rather than automatically spawning another
billable inference. Results are stored before push delivery, retained for seven
days, then removed by an alarm. Input context is discarded once Modal accepts it.
Clients must persist pending IDs and validate returned citations before saving.

`POST /v1/ask/devices` registers `{device_id, token}`; a null token opts out.
`GET /v1/ask/devices/{device_id}` reports registration without exposing the token.
APNs sends only generic completion/failure text and a job ID. Delivery is retried
up to five times; invalid tokens are removed. Push failure does not fail the job.
The iPhone fetches the saved result on return even when notifications are denied.

The Worker requires `APNS_PRIVATE_KEY` as a secret and these non-secret vars:
`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_TOPIC`, `APNS_ENVIRONMENT`. Current configuration
is **sandbox**, topic `dev.sarvathra.mobile`. TestFlight/App Store builds will need
a production-scoped key and matching routing; do not send production tokens to
this sandbox endpoint. The development build signs with `aps-environment=development`.
Use `redirect: "manual"` for APNs with the configured compatibility date; never
forward its authorization header to a redirect destination.

Run `npm run check` and `npm test`. Always deploy from **sarvathra-edge/** (or pass
its explicit Wrangler config); never run deployment from the workspace root.
Realtime and transcription uploads retain their existing behavior. This change
makes Ask asynchronous; it does not yet make audio upload/transcription resumable
in the background.

## Agents and integrations

The private installation now has a `WORKFLOWS` Durable Object for sequential,
versioned agent workflows and backend-owned OAuth connectors. See the
[workflow contract and provider setup](../docs/sarvathra/workflows-and-connectors.md).
Initial operations: Calendar meeting context, grounded generation via the existing
Ask job service, and reviewed Notion page creation. Configure provider app secrets
with `python3 scripts/provision-connectors.py /absolute/private/connectors.json`;
the file must have owner-only permissions. User authorization then happens from
Integrations on the phone. This remains a private single-installation service.

## Recording categories

Authenticated `GET /v1/categories` lists the installation catalog. `POST /v1/categories`
creates or edits `{id,name,description,icon,revision}` with optimistic revisions,
unique names, and a 32-category limit. Work, Personal, Health, and Ideas are the
initial catalog. Metadata processing replaces any client-supplied catalog with the
server's saved names and descriptions, then validates the model's category ID.
`other` represents uncategorized recordings. Description edits affect future
processing; they do not reclassify existing recordings.

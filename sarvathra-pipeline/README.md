# Sarvathra durable audio pipeline

TypeScript DBOS orchestrates persistent jobs; Rust handles audio, inference calls,
artifacts and synthesis. PostgreSQL stores workflow checkpoints. Conductor can
observe and control the TypeScript application. No Python orchestration is used.

## Processing

`upload → decode → plan chunks → transcribe → optional diarization → merge → summarize every section → synthesize → result`

Uploads stream to private disk (2 GiB maximum). FFmpeg decodes mono 16 kHz PCM
incrementally, with a 24-hour duration limit. Approximately 110-second cores use
quiet boundaries and two seconds of overlap. Transcript timestamps are restored
to recording time. Every transcript section participates in hierarchical
summarization; long recordings are not reduced to a sampled excerpt.

Each operation is a DBOS step. Completed artifacts are atomically saved and reused
after failure. Per-job file locks serialize workers that survive an orchestrator
crash with recovered workers. Job identity includes the audio hash, options and
model configuration. Changed configuration cannot silently reuse a previous job.

## Local setup

### Automatic recovery after login

After provisioning PostgreSQL and local Conductor, install their recovery service:

```sh
node scripts/install-infrastructure-service.mjs
node --test tests/infrastructure-recovery.test.mjs
```

The `dev.sarvathra.infrastructure` LaunchAgent starts Docker Desktop after login
and checks the four existing Sarvathra containers every 60 seconds. It starts
stopped containers in dependency order and waits for database readiness and
container health before proceeding. It does not recreate containers, remove
volumes, or restart healthy services. Missing containers require provisioning.
Docker restart policies also recover these containers after daemon restarts.
The pipeline, vLLM and tunnel retain their separate launch agents.

This is recovery **after user login**, not service availability at the FileVault
unlock screen. To intentionally leave infrastructure stopped, first unload the
recovery agent with `launchctl bootout gui/$(id -u)/dev.sarvathra.infrastructure`.
Re-run the installer to enable it again. Recovery logs live in
`~/.config/sarvathra-pipeline/infrastructure.log` and `infrastructure-error.log`.

### Build and provision

Requirements: Rust toolchain from `rust-toolchain.toml`, Node 22+, Docker,
FFmpeg and CMake. On Apple Silicon, `whisper-rs` builds with Metal.

```sh
sh scripts/start-postgres.sh
sh scripts/download-whisper.sh
cargo build --release
cd orchestrator
npm ci
npm run build
. "$HOME/.config/sarvathra-pipeline/runtime.env"
export SARVATHRA_PIPELINE_DATA="$HOME/Library/Application Support/SarvathraPipeline/data"
export SARVATHRA_WHISPER_MODEL="$HOME/Library/Application Support/SarvathraPipeline/models/ggml-large-v3.bin"
. "$HOME/.config/sarvathra-pipeline/llm.env"
npm start
```

First install and start the authenticated vLLM Metal service using
[the model setup guide](docs/VLLM_METAL.md); its installer creates `llm.env`.
The default local LLM endpoint is `http://127.0.0.1:18081`. The model-download script verifies the
[Whisper large-v3 GGML checksum](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3.bin).
Update `SARVATHRA_MODEL_REVISION` whenever changing model weights or runtime.
Keep configuration stable while resuming jobs. The current installation serves
`mlx-community/Qwen3-30B-A3B-Instruct-2507-4bit` using vLLM Metal 0.34.0.

The service binds to `127.0.0.1:8788`. Both mobile apps use the authenticated
Cloudflare Worker exclusively. The inference ingress on loopback port 18793
is routed through a dedicated Cloudflare Tunnel. Keep credentials outside this
repository; never expose DBOS, PostgreSQL or the model server directly online.

## API

All `/v1` requests require `Authorization: Bearer <SARVATHRA_PIPELINE_TOKEN>`.

| Endpoint | Behavior |
| --- | --- |
| `POST /v1/jobs` | Raw audio body; returns job ID after durable ingestion |
| `GET /v1/jobs/{id}` | Workflow status and saved progress |
| `GET /v1/jobs/{id}/steps` | Checkpoint names and IDs |
| `GET /v1/jobs/{id}/transcript` | Merged timestamped segments when available |
| `GET /v1/jobs/{id}/result` | Final metadata, measurements and artifact reference |
| `POST /v1/jobs/{id}/pause` | Cancels execution while retaining checkpoints/files |
| `POST /v1/jobs/{id}/resume` | Resumes a paused or failed workflow |

All active processing is local. `?cloud=true` is rejected. The former Modal
deployment is retired. Local speaker diarization is not implemented; requesting
it fails explicitly rather than sending audio to an external inference service.

## Conductor

For the local Docker deployment, use [Local Conductor](conductor/README.md).
The stack is running at `http://127.0.0.1:18080`. The orchestrator is connected
over loopback, and both completed public-sample jobs and their steps have been
verified in the UI. The development license expires on 12 December 2026.

Register `sarvathra-pipeline` in DBOS Console and place its connection key in
`DBOS_CONDUCTOR_KEY` in your private environment. Restart the orchestrator.
It enables `conductorMetadataOnlyMode`: step results and transcript bodies are
not shared with Conductor. The visible steps include `decode_and_plan`,
`transcribe_N`, `section_N`, `synthesis_LEVEL_N` and `publish_result`.

For this Mac, `sh scripts/start-pipeline.sh` loads the saved private configuration
and connects to the local Conductor. Local DBOS execution and recovery do not
require that dashboard connection.

## Verification

```sh
cargo test
cargo build --release
cd orchestrator
npm run build
. "$HOME/.config/sarvathra-pipeline/runtime.env"
npm test
```

The PostgreSQL recovery test runs the production workflow graph with a fixture
processor, kills its process during chunk two, and verifies completed steps are
not repeated after restart. It also checks that all five summary sections feed
the final synthesis. This verifies durability, not transcription accuracy.
Each run retains its isolated `test_*` database schema for inspection.
The second integration test exercises the real persistent Rust process, FFmpeg,
saved artifacts and cancellation during an HTTP inference call, using a local
fixture LLM response. See [validation notes](docs/VALIDATION.md) for real inference.

For a transcription benchmark, use a fresh data directory, configure the model,
and run `node dist/benchmark.js /path/to/first.wav /path/to/second.wav` from
`orchestrator/`. The first clip loads weights; subsequent clips reuse them.

## Current limits

- One persistent Rust worker reuses Whisper weights across steps. Jobs are
  processed sequentially to bound GPU memory use. Pausing stops the worker;
  resuming reloads weights and reuses completed artifacts.
- Overlap ownership uses segment midpoints. Boundary-word accuracy needs a real
  long-recording evaluation; cross-chunk speaker identities are not reconciled.
- An interrupted local model call may run again after recovery. Completed
  artifacts and DBOS checkpoints are reused.
- Measurements are elapsed model time, including loading and waiting. Existing
  cost fields are retained for compatibility; they do not estimate Mac electricity costs.
- Android uploads and polls with WorkManager and posts local completion notifications.
  Ask and skills retain the Cloudflare notification service (APNs on iOS).
- Backend job pause is separate from the recorder's BLE download pause/resume.
  A full 500 MB end-to-end benchmark remains outstanding.

## Mobile routing through Cloudflare

Android and iOS call only `https://sarvathra-edge.s-satya-suman-f4c.workers.dev`.
The Worker authenticates the client and forwards allowlisted processing and
knowledge routes through Cloudflare Tunnel to the Mac. Backend credentials remain
on the Mac and in Worker secrets. There is no LAN fallback or same-Wi-Fi requirement.
The old mobile LAN gateway is no longer part of the application path.

Android uses resumable 8 MiB parts, each checked with SHA-256 and persisted on disk.
`POST /v1/processing/uploads/{uuid}` initializes a size/options manifest; repeated
initialization returns the next saved part. `PUT .../parts/{index}` commits that
part, and `POST .../complete` submits the content-addressed DBOS job. Completion
and polling are idempotent. Maximum recording size is 2 GiB; no single Worker
request carries the whole recording. Saved parts currently remain on the Mac
alongside ingested audio. iOS keeps its existing small WAV-chunk API through the
same Worker. Knowledge sync uses `POST /v1/knowledge/recordings` on that Worker.

Run `node scripts/prepare-mobile.mjs` to produce private provisioning for both
platforms from the existing Cloudflare client credential. It contains no LAN
address, backend token or certificate pin. Updated apps migrate existing settings
without resetting recording/job IDs. Never commit or bundle provisioning files.

Category descriptions are snapshotted at the start of upload and included in job
identity. Resume keeps that snapshot even if categories change meanwhile.
See `../sarvathra-mobile/docs/android-processing.md` for native behavior.

## Ask and skills on this Mac

Cloudflare retains the existing authenticated mobile API, categories, skill definitions,
job polling and APNs delivery. It routes inference to this Mac; there is no Modal
fallback. `orchestrator/inference.ts` registers the `local_inference_v1` DBOS workflow.
Rust calls authenticated local vLLM Metal for Qwen3 structured generation and
local Whisper large-v3 for transcription. JSON-schema output, completion checks
and source validation protect the mobile response contract.
The older iPhone chunk/metadata API is supported without reinstalling the phone app.

`SARVATHRA_INFERENCE_TOKEN` is a separate backend-only secret in private
`processing.env` and Cloudflare's secret store. Configure `INFERENCE_ORIGIN` and
`INFERENCE_PROVIDER=mac` on the Worker. The tunnel installer verifies the local
service identity before starting its launch agent:

```sh
node scripts/install-inference-tunnel.mjs TUNNEL_UUID HOSTNAME
```

Requests persist before acknowledgement. Repeating an identical request ID reuses
the DBOS job; different input with that ID is rejected. Results survive restarts.
Ask/skill requests wait through Mac unavailability for up to 24 hours. A finished
failed model call returns a terminal 422 immediately. Source IDs are selected by
the model; source quotations and timestamps are copied from supplied transcript
passages and checked again on the phone. One correction attempt is allowed for
invalid structured answers. The model never supplies arbitrary quotation text.

The Mac, PostgreSQL, model server and tunnel must be running to process work.
Phones can use cellular or any internet-connected Wi-Fi. When the Mac is offline,
Android retains audio and resumes uploads later; Ask/skills wait in their durable
queue. Cloudflare transports audio and transcripts; inference runs on the Mac.
Realtime and local speaker diarization remain unavailable. Ollama is stopped;
there is no automatic inference-provider fallback.

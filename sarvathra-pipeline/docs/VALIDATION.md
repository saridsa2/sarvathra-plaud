# Pipeline validation — 5 December 2026

## Environment and scope

Apple M5 Max, 48 GB RAM. Rust 1.97, whisper-rs 0.16 with Metal, DBOS TypeScript
5.7, PostgreSQL 17. Tests use public or generated audio; no paid Modal inference
was invoked. The mobile apps still use their existing processing integration.

## Automated checks

- Rust: four passing tests for streamed decode, chunk coverage and bounds,
  timestamp overlap ownership, lossless UTF-8 sections, content-addressed import,
  changed options, malformed paths and empty input.
- `cargo clippy --all-targets -- -D warnings`: passed.
- TypeScript compilation: passed.
- PostgreSQL recovery: production workflow with fixture operations, three chunks,
  diarization and five text sections. Killed the process while chunk two was
  blocked, restarted it, and verified chunk one and its preceding steps were
  executed only once. All sections reached the final synthesis.
- Rust bridge: real persistent processor, real FFmpeg and fixture HTTP LLM.
  Cancelled while awaiting inference, restarted, reused saved artifacts and
  completed the final result and notification outbox.

## Full Whisper large-v3

Downloaded `ggerganov/whisper.cpp/ggml-large-v3.bin` (full model), verified SHA-256
`64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2`.
Source audio: [whisper.cpp JFK sample](https://github.com/ggml-org/whisper.cpp/blob/master/samples/jfk.wav).

| Input | Worker state | Decode/transcribe/merge elapsed |
| --- | --- | --- |
| 11-second JFK sample | Cold process/model | 7.487 seconds |
| Same sample plus one second of silence | Loaded model | 0.806 seconds |

Both transcripts contained the expected three clauses with timestamps. These
short clips are smoke tests, not representative multi-hour throughput or a word
error rate evaluation. OS and Metal caches can affect cold-process timing.

## Real HTTP → DBOS → Rust → local models

Job `c5634041-62b3-5e77-af35-88fd602ab5f8` completed successfully using Whisper
large-v3 and the existing local Ollama `gemma4:e4b` model. The API returned a
timestamped transcript, two title suggestions, tags, category and summary.
Recorded inference call times were 1.753 seconds for transcription and 13.561
seconds for the LLM (including its model load). DBOS recorded all seven
operations, including progress events and result publication.

Job `ddceba71-55e7-5bf6-b0c7-4d4cd39b53ba` used a **241-second repeated public
sample**, split into three audio chunks. It completed upload, transcription,
merge and summary in **24.216 seconds** with the worker already loaded. Total
transcription call time was 20.542 seconds; summary time was 2.772 seconds.
DBOS recorded 11 operations. Its repeated speech produced only one text section,
so this run validates real multi-chunk audio execution, not multi-section LLM
reduction or varied meeting accuracy. The fixture recovery test covers reduction.

## Remaining acceptance gates

- Renew or replace the local Conductor development license before 12 December
  2026 if continuing to use the dashboard.
- Run the intended large recording, measure peak memory and disk use, inspect
  real chunk boundaries and reconcile actual Modal billing before comparing cost.
- Validate remote cold starts and retry idempotency; in-flight paid requests may
  repeat when a worker fails before saving a response.
- Connect phone uploads, background result retrieval and push delivery. The
  local completion outbox alone does not send a notification.
- Resolve the independent NotePin S transfer/save failure before relying on that
  recording for the large-file benchmark. No successful large import is claimed.

## Local Conductor verification

Conductor, Console and its dedicated PostgreSQL container are healthy. Ports
18080 (UI) and 18090 (control plane) are loopback-only. Container image digests
are pinned in `conductor/compose.yaml`; credentials are outside the repository.

The local API reports `sarvathra-pipeline` AVAILABLE with one HEALTHY executor
and `privateMode=true`. The application also enables SDK metadata-only mode.
Both sample workflows are SUCCESS. Browser inspection confirmed the application
status, workflow list and the multi-chunk timeline: 11 successful steps, zero
failed/pending steps, and 23.5 seconds in the displayed step-time total.
The earlier 24.216-second benchmark also includes upload and polling overhead.

## Android integration — 5 December 2026

The physical Fold uploaded two actual imported recordings through the pinned LAN
HTTPS gateway. Conductor's local API confirms both as SUCCESS after the service
was restarted under launchd:

- `0c1f035c-2c81-5a4a-a893-fd4f7866a7d4`: 253.8 seconds of audio, three chunks,
  11 recorded steps, 29.693 seconds from DBOS creation to completion.
- `f225bd09-234b-5b99-88ce-aa97e7ee50ed`: 16-second sample, seven recorded steps,
  7.253 seconds from DBOS creation to completion.

These timings exclude Bluetooth import, phone upload and notification polling.
Android displayed both titles, summaries, categories and timestamped transcripts.
Background completion notifications were observed. Conductor reports a HEALTHY
executor and hides workflow inputs/outputs in metadata-only mode. Browser control
was unavailable for a fresh visual Console check; these new checks used its API.

`16899933-6a20-5e67-b88e-a144bf8bbb24` processed the public JFK sample through the
same HTTPS endpoint, with all four saved category descriptions in its immutable
job options. Invalid category input returned HTTP 400. The real Rust bridge test
also checks custom category instructions reach the local LLM and survive restart.

## Complete local inference migration — 5 December 2026

- Cloudflare now routes batch audio, metadata, Ask and skill generation to the
  authenticated Mac tunnel. The Sarvathra Modal app was stopped and the Worker's
  `MODAL_TOKEN` secret removed. Realtime remains disabled.
- The previously failing real 253.8-second recording's Meeting brief run
  `5df7cbd0-11b9-4431-b6ec-65af087cb3e0` completed locally with six verified sources.
- Fresh Ask through the public Worker returned a supported answer and original
  passage ID. A second fresh question was submitted after stopping Modal.
- Synthetic speech through the existing iPhone chunk endpoint transcribed both
  sentences correctly in 9.0 seconds and respected its 10-second timestamp offset.
- Title/summary/category generation through the existing metadata endpoint
  returned valid phone-compatible results in 5.9 seconds.
- Restarted the local service; identical submission returned the saved result
  with unchanged artifact mtime. Changed content under the same ID returned 409.
- Local Conductor API confirmed SUCCESS and the `local_chat` checkpoint. No claim
  of a new visual dashboard or physical-phone UI inspection in this migration.
- Checks: 36 Worker tests, 5 Rust tests, 4 orchestration tests, both TypeScript
  builds. These include crash recovery, source integrity, request validation,
  disconnected Mac retries and immediate terminal generation failures.
- Limits: Android audio upload still uses LAN HTTPS; Ask/skills use Cloudflare
  transport to local inference. Mac sleep delays work. Speaker diarization and
  realtime are not locally implemented. The 500 MB end-to-end test is outstanding.


## Cloudflare-only mobile routing — 5 December 2026

This supersedes the earlier LAN-upload limitation.

- Cloudflare Worker deployment `43176c80-7869-4e64-99bc-fe59215cee8c` adds allowlisted
  processing/upload and knowledge routes to the authenticated Mac tunnel.
- Real WAV uploaded through the public Worker, including duplicate-part and
  duplicate-completion requests. DBOS job `2ed4f81c-5622-5aa9-96ba-055520291494`
  completed successfully; its transcript, summary and titles were retrieved through
  Cloudflare. Local Conductor API reports SUCCESS and seven workflow steps.
- Edge tests: 39 passed. Orchestrator tests: six passed, including multipart
  persistence, checksum rejection, lost acknowledgements and workflow crash recovery.
- Android native tests: 27 passed. Both Android and iOS Release builds succeeded
  and were installed on the physical Fold and iPhone. iPhone launch succeeded.
- Fold retained its recordings and provisioning and returned a fresh cited Ask answer
  while the old LAN gateway was disabled. That gateway is disabled across login.
- Knowledge service now binds only to loopback. Its authenticated Cloudflare route
  reaches schema validation; invalid payload returned 422. Anonymous Worker/tunnel
  processing requests returned 401. New knowledge ingestion from a phone was not
  separately exercised during this pass.
- Existing Android settings migrate in memory to the fixed Cloudflare origin/client
  token; iOS ignores old knowledge LAN fields. Regenerated private setup files have
  no backend credentials. iOS Release no longer requests local-network access.
- This pass does not replace Ollama with vLLM; that migration remains pending.
  Cellular was not separately tested. Inference requires the Mac and tunnel awake.

- Large transport check: 524,288,000 bytes (500 MiB) committed through the public
  Worker in 63 bounded parts, taking 488.459 seconds from this Mac/network.
  Reinitializing after four parts returned the correct next part. This used
  generated bytes and was not submitted for inference; the fixture was removed.
  It is not a phone-cellular speed test or a 500 MB transcription/cost benchmark.

## vLLM Metal migration — 5 December 2026

This supersedes the pending-vLLM notes above. Ollama is stopped and port 11434
has no listener. vLLM Metal 0.34.0 serves the pinned Qwen3 30B-A3B Instruct 2507
4-bit snapshot on authenticated loopback port 18081. See [setup](VLLM_METAL.md).

- Rust: seven tests passed; release build passed. Orchestrator: six tests and
  TypeScript build passed. Coverage includes incomplete JSON generation,
  remote-origin rejection, cited-answer validation and interrupted-worker recovery.
- `/v1/models` rejected an unauthenticated request (401), and accepted the private
  bearer credential (200). The model listener is bound to `127.0.0.1`.
- Real Rust/model fixtures returned a cited answer in 4.148 seconds, categorized
  metadata in 2.149 seconds, and a correctly unsupported answer with no source IDs
  in 0.392 seconds. These are individual probes, not performance averages.
- Through the public Cloudflare Worker: the iPhone WAV-chunk contract returned
  two transcript segments; metadata returned three titles and a category; a fresh
  durable Ask job completed with the exact supplied passage ID.
- A fresh multipart batch job `61961211-9a30-524a-9a1c-4fd8d1b2860d` completed with
  seven DBOS step records. Its 4.061-second speech fixture produced a transcript,
  summary, titles and tags. Result measurements identify Qwen3 for section
  summarization (3.589 seconds) and local Whisper for transcription (1.110 seconds).
- Physical iPhone via Device Hub: sent a new connector-policy question, observed
  the answer and its source sheet, then opened its citation. The player sought to
  00:29 and the matching transcript passage was highlighted. No app reinstall or
  local-network connection was needed for this backend change.
- Whisper large-v3, Cloudflare-only mobile routing and TS DBOS remain in place.
  Local diarization and a full 500 MB transcription benchmark remain outstanding.

## Infrastructure login recovery — 5 December 2026

Installed a per-user launch agent that starts Docker Desktop and checks the four
existing Sarvathra containers every minute. Updated their restart policies without
recreating containers or touching volumes. Five recovery tests pass. A controlled
stop of Conductor's web console was recovered by the launch agent; its health
endpoint returned healthy. PostgreSQL and inference stayed running. A fresh
Cloudflare Ask job (f5836088-497e-413a-b053-afde760d91e2) returned a correct cited answer in 6.65 seconds.
This tests the installed recovery runner, not a second full Mac reboot. Recovery
begins after user login; FileVault pre-login availability is not provided.

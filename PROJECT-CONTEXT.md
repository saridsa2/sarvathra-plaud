# Sarvathra Plaud — Project checkpoint

Updated: 6 December 2026. Read this when returning from POHP. This is a source and
decision checkpoint, not a fresh runtime or device-health report.

## Repository and workspace boundaries

- Canonical source: <https://github.com/saridsa2/sarvathra-plaud>, branch `main`.
- Local checkout: `../sarvathra-plaud/` under the shared Projects directory.
- The original `../Plaud/` workspace remains intact. Existing Mac services still
  reference that older workspace; the repository import did not migrate them.
- POHP is independent, locally `../POHP/`, with private remote
  `saridsa2/personal-agent-factory`. Its future-product spec was moved out of this
  repository in commit `1b5412b`; it remains in historical Git commits.
- Initial source snapshot: `965adfd`. No existing service or installed app was
  redeployed by that snapshot or the documentation split.

## Current product and architecture

Sarvathra is the personal recorder companion: import audio, play recordings,
transcribe, summarize, categorize, run configured skills, and Ask across recordings
with source references. It is not the POHP workflow editor.

```text
Recorder → native Bluetooth on phone → Cloudflare Worker/tunnel → Mac
Mac: TypeScript DBOS + PostgreSQL → Rust audio/Whisper processing
Mac: vLLM model runtime + local knowledge service
```

Both iOS and Android must use the Cloudflare route. Do not introduce a requirement
for the phone to share the Mac's Wi-Fi or add a silent LAN fallback. Cloudflare
transports data, so do not describe the complete flow as offline-only.

Modal is retired from the active flow. The user explicitly rejected Ollama and
selected the vLLM direction. Realtime audio was explored earlier but is not the
current mobile processing integration. Current priority is recorded-file processing.

## Active versus historical source

| Directory | Role |
| --- | --- |
| `sarvathra-mobile` | Active Expo/Ignite React Native app; Swift/Kotlin recorder modules. |
| `sarvathra-edge` | Active Cloudflare gateway and durable job/notification endpoints. |
| `sarvathra-pipeline` | Active Rust processing, TypeScript DBOS, vLLM/service launchers. |
| `sarvathra-knowledge` | Active local Markdown/OKF/SQLite knowledge service. |
| `sarvathra-ios` | Historical SwiftUI app and useful credential helper. |
| `sarvathra-mac` | Historical MLX experiments. |
| `sarvathra-backend` | Historical Modal implementation. |
| `sarvathra-design` | Historical prototypes; not the source of truth for current UI. |

## Decisions to preserve

- Three primary destinations: **Library, Ask, Devices**; Ask is central.
- No standalone search, Record tab, permanent Agents dashboard, or fictional user
  content in the current app. Ask provides cross-recording retrieval.
- Skills are configured instructions applied after recording processing, not
  arbitrary multi-device workflows. POHP owns the broader workflow concept.
- Categories are defined in Settings; descriptions inform classification. Show
  categories as icon-and-label pills.
- Geist typography, transparent vector S mark, Font Awesome Pro icons, softened
  India/Italy/Sunlit/Reef palettes, and restrained continuous curves.
- Compact back–title–icon-action headers; concise recording titles. No redundant
  Imported / Transcript ready / Synced to Mac status stacks.
- Integrate navigation, headers, and player with the canvas. No floating frosted
  dock, unrelated white cards, or solid sidebar that cuts across the theme.
- Adaptive layouts use usable window size, font scale, safe areas, and fold
  geometry. Support iPhone, Android cover/unfolded views, and large iPad windows.
- Transcript playback highlights the current segment and follows by default;
  manual scroll seeking must not fight automatic following.
- Library navigation should return to the library, not unexpectedly reopen detail.
- Preserve imports across interruptions and support pause/resume rather than
  discarding progress. Connection status must reflect the actual device state.
- A new-chat action must clear/start the conversation, not just focus the composer.

## Previously observed state and validation

The development session achieved owned-recorder authentication/import, playback,
transcription, and Ask flows, with iPhone and Android testing and a completed demo.
These observations are historical; reconnect and recheck devices for any new task.
No device is assumed to remain USB-connected, unlocked, paired, or available.

Source-snapshot validation on 6 December included:

- Mobile TypeScript and ESLint; 23 Jest suites / 132 tests.
- Swift recorder checks and Android recorder tests: 32 tests, no failures.
- Edge type checking and 39 tests.
- Rust: 7 tests; DBOS orchestrator build and 5 selected tests.
- Knowledge service: 6 tests and Ruff.
- Secret scan and staged whitespace checks passed.

Some checks reused original-workspace Rust build artifacts. These results are not
proof of a fresh deployment, database crash recovery, every background lifecycle,
or a fully rebuilt standalone installation. See contributing instructions for
appropriate checks after changes rather than relying on these counts indefinitely.

Older implementation-status documents contain historical gaps and superseded
architecture. Reconcile them with current source and the dated checkpoints;
do not treat all older “outstanding” entries as current defects.

## Resuming work

1. Read this file, [README](README.md), and [design principles](docs/sarvathra/mobile-design-principles.md).
2. Check Git status and inspect the relevant active component; do not edit the
   historical SwiftUI app when the user means the current React Native app.
3. Check current services and device availability before reporting their health.
   Consult [deployment notes](docs/DEPLOYMENT.md) before repointing services.
4. Reproduce the user's current issue. There is no newly confirmed runtime defect
   or queued code change established by the switch to POHP.
5. Update this checkpoint after consequential decisions or verified milestones.

Public source intentionally excludes credentials, recordings, model weights,
proprietary binaries, and Font Awesome Pro geometry. Generate icons from a local
licensed package. The root AGENTS.md is preserved from the original archive
investigation; use [CONTRIBUTING](CONTRIBUTING.md) for the current component map
and commands without modifying that preserved file.

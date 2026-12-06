# Sarvathra

Resuming development? Read [the project checkpoint](PROJECT-CONTEXT.md) for
current decisions, active components, prior validation, and workspace boundaries.

A personal companion for Plaud recorders: import audio, read timestamped transcripts,
review summaries, and ask questions with links back to the original recording.
The current mobile app supports iOS and Android through React Native and native
Swift/Kotlin recorder modules. This is an independent personal project, not an
official Plaud product or a hosted service.

## Architecture

```mermaid
flowchart LR
  Recorder[Plaud recorder] -->|Bluetooth| Phone[iOS / Android]
  Phone -->|Authenticated HTTPS| CF[Cloudflare Worker]
  CF -->|Authenticated Tunnel| Mac[Mac ingress]
  Mac --> DBOS[TypeScript DBOS + PostgreSQL]
  DBOS --> Rust[Rust audio processing + Whisper]
  Mac --> LLM[vLLM Metal]
  Mac --> Knowledge[Local knowledge library]
```

Phones connect through Cloudflare; they do not need to share the Mac's Wi-Fi.
Transcription and language-model inference run on the Mac. The Mac and tunnel
must be available for processing. Cloudflare transports requests, so this is not
an offline-only system. Realtime streaming is not integrated into the mobile flow.

## Repository map

See the [mobile design principles](docs/sarvathra/mobile-design-principles.md) for
the approved themes, typography, icons, navigation, responsive layouts, and interaction rules.

| Directory | Role |
| --- | --- |
| `sarvathra-mobile/` | **Current app:** Expo/Ignite React Native, native Swift/Kotlin modules, config plugins and tests |
| `sarvathra-edge/` | **Current gateway:** Cloudflare routing, durable jobs, skills/categories and notifications |
| `sarvathra-pipeline/` | **Current processing:** TypeScript DBOS, Rust/Whisper, vLLM launcher, local Conductor configuration |
| `sarvathra-knowledge/` | **Current knowledge service:** Python, Markdown/OKF, SQLite graph and text retrieval |
| `sarvathra-ios/` | Historical SwiftUI client and credential-preparation helper; not the current mobile UI |
| `sarvathra-mac/` | Historical MLX transcription experiments |
| `sarvathra-backend/` | Retired Modal backend, preserved for reference; not the active inference provider |
| `sarvathra-design/` | Historical browser design prototypes with illustrative content |
| `docs/` | Product specifications, architecture and repository migration notes |
| `scripts/` | Archive inspection and local licensed-asset generation |

The component names are retained to preserve relative imports, scripts and links.
They are ordinary directories in **one repository**, not submodules. Each service
still has its own dependencies and can be deployed independently. vLLM and model
weights are external dependencies, not copied source trees.

## Getting started

1. Clone this repository. Use Node 22+, pnpm for mobile and npm for the TypeScript
   services. Native builds need Xcode/CocoaPods or a JDK and Android SDK.
2. Generate the licensed icon subset before building the app or design previews:

   ```sh
   python3 scripts/prepare-icons.py --svg-root '/path/to/fontawesome-pro-7.3.1-desktop/svgs'
   cd sarvathra-mobile
   pnpm install --frozen-lockfile
   pnpm compile
   pnpm ios     # or pnpm android; Expo Go cannot load the native recorder module
   ```

   Font Awesome Pro assets are intentionally absent from Git. Supply your own
   licensed package; see [third-party assets](THIRD_PARTY_NOTICES.md).
3. Follow [pipeline setup](sarvathra-pipeline/README.md) and
   [vLLM setup](sarvathra-pipeline/docs/VLLM_METAL.md) on an Apple Silicon Mac.
   PostgreSQL is required for DBOS; the Conductor dashboard is optional and its
   local distribution requires a DBOS license.
4. Provision your Cloudflare Worker/tunnel and private credentials following the
   [deployment checklist](docs/DEPLOYMENT.md). Configure your own origins before
   distributing builds. Source contains the project's public development URL,
   but no access tokens. Apple signing and push settings must be supplied locally.
5. Import credentials for a recorder you own. Initial account-free device
   enrollment is not implemented. See the [credential helper](sarvathra-ios/docs/RECORDER-SETUP.md).

See [CONTRIBUTING.md](CONTRIBUTING.md) for checks. No recordings, transcripts,
model weights, private credentials, generated native projects or proprietary
Plaud binaries are included. Historical component notes describe earlier milestones;
this overview and the current pipeline configuration describe the active topology.

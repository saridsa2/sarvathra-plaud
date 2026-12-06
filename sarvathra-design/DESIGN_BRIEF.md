# Sarvathra — Private Audio Companion
## Execution request
Act as the product designer. Create a polished, high-fidelity, interactive iOS-first UI design in THIS Claude Design project: f61f6d2e-40eb-4e54-a66d-3a958200bdc6.
User's instruction: “Now that we have cracked all the puzzles here is what I want you to focus on - the UI; it looks bad. You have access to fal MCP for image generation fontawesome pro icons; chartkit pro, I want to build a kick ass UI. Probably in react native, and any core features in native. Take inspiration from mobbin and create a kick ass design.” They then explicitly requested a new project and that Claude do the design.
Do the actual design work, not merely describe a plan. This is the audio companion, unrelated to any existing Sarvathra patient/transplant projects. Only write this project. Keep it private; do not add members or alter sharing.

## Product and audience
Personal, local-first audio notebook for Satya. A Plaud Note Pro connects to iPhone; audio goes to the user's Mac for transcription and intelligence. Android is later. Name: Sarvathra. No logo or fixed brand system exists. No sales, upgrade tiers, subscription banners, or device commerce.
Design should feel like a beautifully crafted personal audio instrument: deliberate hierarchy, crisp typography, tactile controls, restrained motion, excellent readability. The previous UI was a stack of pale sage cards, oversized serif slogans and technical diagnostics; the user rejected its quality. Preserve its functions, not its appearance.

## Reference context already inspected through Mobbin
These are layout references, not reusable product assets. Do not copy branding or screenshots into the product.
- Linear Mobile dark project/issues screen: https://mobbin.com/screens/c4cfc742-1a09-4b85-a3c3-d6dd2b28f1de — near-black ground, crisp compact rows, restrained separators, large calm negative space, small status marks and floating bottom navigation. Reference for density, control hierarchy and polish.
- Linear Mobile dark projects screen: https://mobbin.com/screens/c8edee5b-336d-4da6-a287-1b784d07e223 — clear section grouping and lightweight toolbar.
- Otter AI library: https://mobbin.com/screens/271d1d2a-bb15-4f35-81a0-5aa56a494be3 — title/metadata/summary hierarchy and accessible recording action. Avoid its promotional card and visual clutter.
- Apple Journal recording control: https://mobbin.com/screens/86fd77dc-3314-466a-96e2-519538b8f6e9 — compact waveform, elapsed time and unmistakable stop affordance.
- How We Feel recording: https://mobbin.com/screens/0169988e-64af-40cd-8e5e-56d02db480dc — high-contrast warm accent waveform with clear bottom recording control.
Earlier references: Fabric transcript https://mobbin.com/screens/325b348f-5710-41f7-a879-dd9e18c494b3 and [untitled] audio library https://mobbin.com/screens/c01446b2-41fc-4a97-a621-3dca2912cabe.
Use the inspected Linear / Journal / How We Feel visual signal as the starting direction: graphite, warm near-white, one deliberate warm recording accent. This is a stated working assumption, not an approved final palette. Give a coherent primary design, with a light-mode library comparison if useful; do not ask the user to repeat the brief.

## Functional reality
HARDWARE-VERIFIED:
- Discovery, connection, credential import to Keychain, encrypted BLE ownership authentication.
- List/download/decrypt recordings locally; originals stay on recorder.
- Normal recording plus sustained BLE audio transfer while recording.
- Local Mac MLX Whisper large-v3-turbo tested through a development USB bridge: 16 tentative updates before stop, approximately 3-second cadence, 0.142-second average inference in one short session. Do not turn these measured test values into universal product guarantees.
NOT YET SHIPPED:
- iPhone-to-Mac LAN transport or phone-rendered live transcription.
- Speaker diarization in Sarvathra, stable transcript finalization, agent actions and durable conversation library.
All prototype content must be fictional and marked as preview/sample at an appropriate unobtrusive level. Never use the user's private meeting transcripts, account IDs, credentials or diagnostics. Connection readiness and transcript readiness are separate states. A BLE connection alone must not show “transcribing”.

## Screens and interactions
Produce a navigable mobile prototype (390–430 px widths) and a concise overview board:
1. Library/home: clear personal title, search, recent conversations grouped by date, compact category filters, pinned conversation, obvious record action, subtle current device/processing status. Include no-results state. Avoid giant empty hero cards and meaningless metrics.
2. Live recording: elapsed time, audio visualization, transcript with speaker/time hierarchy, tentative current text visibly distinct from settled text, auto-scroll/follow control, highlight action, stop/save, optional agent-suggestion tray. Make recording, transferring and transcription statuses legible independently. Include Mac unavailable/record-only fallback and connection-loss handling. Pause must be presented as a proposed capability, not asserted as working firmware control.
3. Conversation detail: summary/transcript tabs, playback strip/waveform, timestamp seeking in the prototype, highlights, editable title, search within transcript, share/export menu. Speaker names are sample.
4. Agent suggestions: a small number of useful reviewable suggestions with explainable source references; edit, approve/save draft, dismiss. Never auto-send email or pretend external agents executed. Keep speculative features identified in design notes.
5. Devices and local processing: elegant visual Note Pro → iPhone → Mac path, separate status for each; connect/reconnect flow, Mac address settings, local processing explanation. Diagnostics behind disclosure/detail, not the hero. Model choice belongs in advanced processing settings.
6. Compact settings/privacy state: local storage/export, language/model preference, accessibility and appearance. No cloud-login onboarding as a default.

The prototype must actually navigate, filter/search, open detail, switch transcript/summary, show device/recording states, and allow review/dismiss of sample agent suggestions. A simulated recording timer is acceptable if identified as preview. It must not command any physical device.

## Design system and assets
No relevant bound design system exists; the account's “Broadsheet” default is not automatically applicable. Do not import patient-app context.
Make explicit tokens for backgrounds, surfaces, text, recording accent, success/warning, type scale, spacing, radius and elevation. Use a purposeful 1–2 font pairing, not typography salad. 44+ px targets, readable transcript body, safe areas, reduced motion, 4.5:1 normal-text contrast, and larger-text resilience.
The user has Font Awesome Pro; local Pro regular icon packages and registry access were found. Claude's connector does not have those binaries or credentials: use honest placeholders or an accessible consistent icon set, document replacements, and never claim Pro integration without actual supplied assets. Chartkit Pro was mentioned but its package/assets have not been located; do not invent imports. Charts only where functional (waveform/playback), not decorative dashboards.
Fal is connected to Codex, but no artwork has yet been generated and this Claude agent has no Fal tool. Do not fabricate URLs or claim generated assets. The design must look excellent without waiting for imagery; specify at most one optional abstract acoustic artwork or accurate recorder image for a later asset pass. No complex hand-drawn SVG illustrations.

## Deliverables
- An editable overview board and interactive mobile prototype in .dc.html using the actual Design Components runtime.
- Design rationale and assumptions, shared tokens/components, and a React Native implementation handoff (native Swift/Kotlin boundary for BLE, encryption, audio, Keychain).
- Distinguish prototype UI from real hardware integrations.
- Source manifest identifying reference influence, reused/adapted resources, unavailable Pro/chart assets, and any justified custom components.
- QA report: functional paths, target sizes, overflow/contrast and remaining issues.
Follow get_claude_design_prompt and read_design_skill(hifi-design) before writing, use finalize_plan and if_match etags, and create_support_js rather than inventing runtime contents. Render previews. Do not claim screenshots inspected if no browser tool is available. Codex can independently inspect your returned preview after generation.
Return the actual page-specific claude.ai/design links, files written, and QA limitations. Do not use put_conversation as a substitute for executing this request; imported conversations are read-only audit copies.

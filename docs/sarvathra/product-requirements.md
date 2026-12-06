# Sarvathra — Product Requirements

> Current app scope (5 December, latest): agents are saved skills that run after each new recording is transcribed. Workflow editing and library-wide agent runs are superseded here. See [Recording agents — skills](skills.md). The separate personal agent builder specification is unchanged.

> Agent scope update (5 December): agents run across all recordings, with no per-recording picker. On iPad, cards open a dedicated full-width workflow. See [the updated workflow contract](workflows-and-connectors.md#required-scope-correction--all-recordings), which supersedes older agent scope below. Backend migration is still required.


Version 0.1 · 4 December 2026 · Status: implementation baseline draft, not release acceptance

Companion documents: [Functional specification](functional-specification.md) · [UI specification](ui-specification.md).

## 1. Purpose

Sarvathra turns recordings from the user's Plaud Note Pro into a personal, searchable library with timestamped transcripts, summaries, concise titles, category labels, and AI answers grounded in those recordings. The immediate product must make importing, reading, listening, finding, and asking dependable before adding live capture or automation.

The intended user is the recorder owner using a private installation. Public distribution, subscription billing, organizations, collaboration, and multi-tenant enrollment are outside this release.

## 2. Document authority

- **Established requirement:** directly expressed by the user during this project. Examples: four supplied palettes, Geist, centered Ask, no Record tab, no demo content, saved agent definitions before execution, batch transcription before realtime.
- **Proposed requirement:** a concrete resolution of an audited defect. Examples: explicit Ask/Search states, unified recording actions, metadata preservation, a source-aware back stack. These are specified for review and implementation; they are not represented as already approved visuals.
- **Observed implementation:** evidence from current source or recorded verification. This is not proof that every device/state passes acceptance.
- “Must” defines required behavior for this candidate release. “Deferred” must not appear as a functioning feature in the app.

Older READMEs contain historical statements that conflict with later changes. For this specification, current source plus dated verification takes precedence over old prose. This document does not silently overwrite historical evidence.

## 3. Product outcomes

1. Import a recorder file and retain a usable local original even if processing fails.
2. Listen to audio while reading and following its timestamped transcript.
3. Find a recording or exact passage without remembering its generated title.
4. Ask questions across the completed recording collection and inspect cited evidence.
5. Manage titles, categories, highlights, and saved agent instructions without technical terminology.
6. Use the same product coherently on iPhone and a 13-inch iPad; prepare responsive layouts for the user's Galaxy Fold 8 without claiming unimplemented Android recorder support.

## 4. Release boundaries

### R1: current iOS product and interface stabilization

- Existing Note Pro discovery, authenticated connection, recording list and download.
- Local audio playback, batch transcription, generated metadata, and interruption recovery.
- Library, Summary, Transcript, Highlights, global Search and Ask.
- Create/edit/delete saved agent definitions; no agent execution.
- Appearance, transcription language, contextual setup and advanced diagnostics.
- Phone/tablet layouts, keyboard behavior, accessibility, source navigation, and persistence.
- Existing optional transcript sync to the Mac; it must not block local reading or cloud processing success.

### Deferred

- Phone microphone recording, production live Plaud streaming, CF Realtime integration, background-always-on promises.
- Android BLE/authentication/audio transfer and end-to-end processing acceptance. Shared layout work does not constitute Android feature parity.
- Rust agent execution, cross-app actions, reminders/calendar tools, meeting detection.
- Speaker identity, cross-recording voice recognition, and chunk-consistent diarization until integrated and validated. A backend diarization endpoint alone does not satisfy this.
- Mac readiness routing/local-inference failover; the current batch route uses Modal.
- Mac graph context in phone Ask and SelfGraph adoption. Existing graph storage/sync remains separate from Ask retrieval.
- Phone-based Plaud account login/credential acquisition. Secure setup-file import remains the supported private-development fallback.
- Recording deletion across phone, cloud jobs, and Mac graph. Local/remote deletion semantics require a separate approved contract; do not invent a “delete everywhere” control.

## 5. Architecture and privacy boundary

```text
Plaud Note Pro ── encrypted BLE ──> Phone: local original + playback derivative
                                         │
                                         ├─ bounded HTTPS audio/text ─> CF Worker ─> Modal
                                         │                              <─ results ─┘
                                         └─ optional transcript/metadata sync ─> Mac knowledge service

Ask: completed phone transcripts ─> local evidence selection ─> Worker/Modal ─> cited answer
```

CF Realtime/SFU is not in this release path. Audio sent for cloud processing leaves the local network. The app must not describe this mode as local-only. Processing choice must be clear at setup and respected thereafter; do not add repetitive confirmation prompts to every authorized retry. Service credentials and recorder private keys must not be bundled in JavaScript, design artifacts, or repository files.

## 6. Requirements and traceability

Priority: P0 = release blocker for the stated core flow; P1 = required product quality. Status is a baseline assessment, not a fresh test result.

| ID | Priority | Requirement | Baseline/gap | Functional / UI | Acceptance |
|---|---|---|---|---|---|
| RQ-001 | P0 | Keep Library, Agents, Ask, Devices, Settings; Ask centered and initial; no Record destination or demo content. | Present; shell treatment rejected. | FS-01 / UI-01 | AC-01 |
| RQ-002 | P0 | Discover/select/authenticate the recorder with understandable connection and recovery states. | Native path exists; recovery presentation incomplete. | FS-02 / UI-08 | AC-02 |
| RQ-003 | P0 | Import recordings durably, preserving identity and real provenance without modifying the original. | Download exists; app loses useful date/time metadata. | FS-03 / UI-03,08 | AC-03 |
| RQ-004 | P1 | Browse recordings using title, date, duration and the fixed Work/Personal/Health/Ideas categories. | Dates absent; unprocessed durations unavailable. | FS-03 / UI-03 | AC-04 |
| RQ-005 | P0 | Play, pause, seek and recover playback without navigation crashes or misleading controls. | Native playback exists; seek UI inadequate. | FS-04 / UI-04,05 | AC-05 |
| RQ-006 | P0 | Process saved audio and resume after interruption without discarding completed chunks. | Phone batch flow verified previously; broader recovery checks remain. | FS-05 / UI-10 | AC-06 |
| RQ-007 | P0 | Produce a timestamped transcript, concise title suggestions, summary and fixed category mapping; never fabricate missing metadata. | Core path exists; rich notes/speaker data not integrated. | FS-05 / UI-04 | AC-07 |
| RQ-008 | P0 | Highlight current speech, follow by default, and seek once after a deliberate transcript scroll. | Implemented behavior; interaction regression checks required. | FS-04 / UI-04,05 | AC-08 |
| RQ-009 | P1 | Save/remove highlights with stable source links and clear saved state. | Local persistence exists; visual distinction weak. | FS-06 / UI-04 | AC-09 |
| RQ-010 | P0 | Provide app-level search across recordings and usable exact passage lookup with explicit scope. | Current strict matching/first-hit-only draft insufficient. | FS-07 / UI-06 | AC-10 |
| RQ-011 | P0 | Answer across completed recordings with validated source citations and no tool execution. | Cloud Ask exists; UI hides history while typing. | FS-08 / UI-06 | AC-11 |
| RQ-012 | P0 | Preserve task context across tabs, source links, back navigation, rotation and resizing. | Some state retained; citation return incomplete. | FS-01,07,08 / UI-01,11 | AC-12 |
| RQ-013 | P1 | Edit titles/categories and share the available audio, transcript and complete summary through one coherent action flow. | Multiple overlapping details/actions paths. | FS-06 / UI-04,10 | AC-13 |
| RQ-014 | P1 | Create, edit and delete saved agent definitions; represent them as non-running drafts. | Create/edit exists; delete missing. | FS-09 / UI-07 | AC-14 |
| RQ-015 | P1 | Keep Settings limited to applicable preferences and advanced setup/recovery. | Mostly present; contextual setup missing. | FS-10 / UI-09,10 | AC-15 |
| RQ-016 | P0 | Preserve all four supplied gradients, Geist, real icons, transparent in-app brand mark and restrained continuous corners. | Palette values exist; visual application inconsistent. | FS-10 / UI-02 | AC-16 |
| RQ-017 | P0 | Adapt to usable window width, keyboard and fold posture without losing task state. | Shared layout exists; hardware acceptance incomplete. | FS-01 / UI-11 | AC-17 |
| RQ-018 | P1 | Support accessible labels, touch targets, text sizing, contrast and non-color state cues. | Partial implementation; not fully audited. | FS-12 / UI-12 | AC-18 |
| RQ-019 | P0 | Keep credentials protected, preserve original audio, and represent cloud/local boundaries accurately. | Native secure storage exists; UX contract needs consistency. | FS-02,05,08,10 / UI-08,09,10 | AC-19 |
| RQ-020 | P0 | Retain recordings, completed work, edits and highlights through restart; keep offline reading/listening usable. | Several stores exist; full lifecycle test required. | FS-03,04,05,06,09 / UI-10 | AC-20 |
| RQ-021 | P1 | Make optional Mac sync independent of successful transcription and ordinary mobile tasks. | Sync exists; error isolation needs verification. | FS-11 / UI-10 | AC-21 |
| RQ-022 | P0 | Show truthful empty, loading, unavailable, interrupted and failed states with relevant recovery. | Generic errors and misleading no-speech branch exist. | FS-12 / UI-10 | AC-22 |
| RQ-023 | P1 | Exclude unreachable scaffold/experiments from the product surface and maintain one set of navigation semantics. | Unreachable demo source remains. | FS-01 / UI-01 | AC-23 |
| RQ-024 | P0 | Verify functional and visual release gates on real flows; build success alone is insufficient. | Historical tests do not accept the new specification. | FS-12 / UI-13 | AC-24 |

## 7. Quality targets

- Core navigation and input must give immediate feedback; proposed UI response target is within 100 ms on the test device, excluding external I/O. Record measurements rather than claiming this is achieved.
- No lost originals, completed chunks, edits, or highlights on navigation or process interruption.
- No fixed transcription/AI latency promise: model cold starts vary. Show real stage and recoverability, not invented progress or an unsupported ETA.
- Use a 10,000-segment synthetic transcript and a 1,000-recording metadata fixture to identify rendering/search bottlenecks. No long-list performance sign-off from a single short recording.
- Target normal-text contrast of 4.5:1 and large-text contrast of 3:1; verify over gradient regions, active states and all themes. These are acceptance targets, not a compliance certification.
- No data transmission is required merely to preview UI states; use synthetic data in test/design environments, never a demo mode in the user's library.

## 8. Decisions still requiring validation

1. Final pixel-level screen composition, including the proposed Ask/Search modes and integrated player, requires visual acceptance. It is not approved merely because it appears in these documents.
2. Date provenance and recording identity must survive import; unknown dates stay unknown. A migration must not invent dates for existing files.
3. Remote compute cannot be assumed cancelled when the phone stops waiting. Cancellation labels must match the implemented contract.
4. No new model, graph engine, native platform promise, or font/icon dependency is adopted by this specification.
5. R1 is a scope definition, not a promise to finish the entire product on a particular date.

## 9. Definition of done

All P0/P1 acceptance criteria for R1 pass or have an explicitly recorded release exception; core flows pass on a physical iPhone; 13-inch iPad layouts and keyboard behavior pass; unsupported Android capabilities are accurately represented; all four palettes are checked; no private data is inserted into prototypes; source/build/test evidence and remaining limitations accompany the delivered build.

Baseline evidence: [screen catalogue](../../sarvathra-mobile/docs/current-screen-catalogue-2026-12-04.md), [physical batch-flow verification](../../sarvathra-mobile/docs/phone-modal-validation.md), [current mobile source](../../sarvathra-mobile/app/features/companion/CompanionScreen.tsx), [existing backend](../../sarvathra-backend/README.md), [knowledge service](../../sarvathra-knowledge/README.md).

# Sarvathra — Functional Specification

> Current app scope (5 December, latest): agents are saved skills that run after each new recording is transcribed. Workflow editing and library-wide agent runs are superseded here. See [Recording agents — skills](skills.md). The separate personal agent builder specification is unchanged.

> Agent scope update (5 December): agents run across all recordings, with no per-recording picker. On iPad, cards open a dedicated full-width workflow. See [the updated workflow contract](workflows-and-connectors.md#required-scope-correction--all-recordings), which supersedes older agent scope below. Backend migration is still required.


Version 0.1 · 4 December 2026 · Status: target behavior draft

Companion documents: [Product requirements](product-requirements.md) · [UI specification](ui-specification.md).

This document defines behavior, data, state transitions, boundaries and tests. It does not claim the current code already implements the target. RQ identifiers refer to the product requirements. UI identifiers refer to presentation rules in the UI specification.

## 1. Domain model

These are logical contracts. Existing storage/native bridge shapes may differ and require versioned migration; do not change storage implicitly while implementing visual work.

| Entity | Required fields / invariants |
|---|---|
| Recording | Stable local ID; source recorder/file identity where known; original protected URI; importedAt; recordedAt and timezone/provenance when known; title and its user/generated origin; duration when known; category or unassigned; processing state. Never substitute import time for recording time without labelling it. |
| Audio derivative | Recording ID, source fingerprint, playable URI, format/duration, preparation state. Rebuildable; original remains unchanged. |
| Transcript revision | Recording ID, revision, language when known, ordered segments; completeness and processing provenance. Do not silently replace the revision used by saved source links. |
| Segment | Stable segment ID, start/end seconds within recording duration, text, optional speaker label. Missing speaker is null/absent, not a fabricated person. |
| Generated metadata | Suggested titles, summary text, allowed category/unassigned, hidden topic tags, excerpt/full-transcript basis, generation status. Structured points/actions are optional until the pipeline supplies them. |
| Highlight | Recording ID, transcript revision, segment ID or segment span, createdAt. Revision changes require reconciliation; timestamps alone are not a durable identity contract. |
| Processing job | Recording/source identity, stable attempt/session ID, stage, chunk plan, persisted completed chunk results, metadata status, recoverable error. A new source revision must not reuse incompatible chunk results. |
| Agent definition | Stable ID, name, instructions, createdAt/updatedAt; saved draft only. No execution status, permissions or scheduled runs in R1. |
| Chat turn | Stable turn ID, question, answer/status, source references, collection scope, timestamps. Pending/failed turns must not masquerade as successful answers. |
| Source reference | Recording ID, transcript revision/segment ID, start/end, title snapshot, exact evidence quote. Resolve against canonical content before navigation. |
| Preferences | One of six supported themes, transcription language, local overrides, authorized processing choice. No secret material. |
| Setup secrets | Native secure-store references for recorder access and private processing client token; optional Mac token/certificate pin. Secrets are not UI state. |

Existing recordings must remain readable after migration. Preserve unknown fields where necessary; retain a recoverable pre-migration copy. Historical highlights currently keyed by recording/time need explicit migration, not silent deletion.

## FS-01 — Startup, navigation and task context

Requirements: RQ-001, RQ-012, RQ-017, RQ-023. UI-01, UI-11.

1. Launch with Sarvathra branding, initialize local state, then show Ask. If initialization fails, show a recoverable startup state rather than an indefinite blank surface.
2. Root destinations are Library / Agents / Ask / Devices / Settings. No Record destination. No demo library.
3. A deliberate Library tab selection returns to the library root on compact windows. It must not leave the user inside the previously visited transcript. In a split layout, Library remains visible alongside the selected record.
4. Keep destination filters, scroll position, composer text and saved/draft editor state as appropriate. Explicitly closed unsaved editors follow the discard rule below.
5. Opening a search result or citation records its origin: source workspace, query/chat position, scope and scroll position. Back returns to that origin. Opening a recording from Library returns to Library.
6. Leaving the recording detail pauses playback and retains position, matching the current behavior. Do not introduce background playback implicitly. Opening a recording's own menu/editor does not count as leaving it.
7. Rotation/resizing/folding must not remount and reset the active record, transcript tab, playback position, composer or editor. Hardware Back dismisses the topmost overlay first, then follows the same origin-aware navigation.
8. Production navigation must not expose Ignite welcome/login/demo routes or the 45-second capture experiment.

## FS-02 — Recorder setup and connection

Requirements: RQ-002, RQ-019. UI-08, UI-10.

| State | User sees/can do | Transition |
|---|---|---|
| Unavailable runtime | Accurate capability explanation; no enabled Connect pretending to work. | Supported installation/runtime. |
| Bluetooth unavailable/permission denied | Relevant reason and system-settings recovery where possible. | Permission/radio state changes. |
| Idle | Find recorder; selected/saved identity only if known. | Scan requested. |
| Scanning | Progress indication, Stop, discovered candidates; finite no-results outcome. | Select candidate, stop, timeout, error. |
| Connecting/authenticating | One concise connection status; cancel/disconnect when supported. | Authenticated or failed. |
| Missing/wrong recorder access | Contextual access setup; explanation without keys/tokens. | Import validated access then reconnect. |
| Connected | Recorder identity, battery if known, available recordings. | Import, refresh or disconnect. |
| Failed/disconnected unexpectedly | Preserve useful failure reason after link loss; Retry/Find or specific setup action. | User recovery. |

Only show candidates recognized by the existing protocol logic. Do not treat a device name alone as authenticated ownership. Do not require pairing through iPhone Settings when the app's BLE flow is the supported path. Existing secure access import is supported; automatic Plaud login is not promised.

## FS-03 — Import and Library

Requirements: RQ-003, RQ-004, RQ-020. UI-03, UI-08.

1. Fetch recorder metadata and distinguish available, imported, importing, and unsupported recordings. Preserve source identity and recorded date/provenance through native persistence and the JS bridge.
2. On Import, create/stage one transfer. Show real progress and cancellation semantics. Do not expose partially verified audio as a completed library item.
3. Verify/decrypt using the existing native implementation, persist the original atomically, and add one local recording. Re-import of the same source must not create an unexplained duplicate; validate identity before reusing a previous item.
4. On transfer failure retain a clear recovery action and any resumability the protocol actually supports. Current cancellation may require reconnection; do not claim byte-level resume unless implemented.
5. Library rows display title, genuine date/time when known, duration when known and category. Unknown duration is not `00:00`; importedAt may be shown as an import date only when explicitly identified.
6. Sort by recorded time where trustworthy, otherwise imported time with clear fallback semantics; newest first. Do not claim chronological sorting based on formatted strings.
7. Filters: All, Work, Personal, Health, Ideas. Unassigned items appear in All; no invented category pill. Topic tags remain searchable metadata and do not become extra category pills.
8. Entire-library empty state provides Connect recorder; category-empty state clears that filter. Hide filters when the entire collection is empty.
9. Optional processing failures are inline actionable state, not permanent “ready/synced/imported” badges.

## FS-04 — Playback, transcript following and seeking

Requirements: RQ-005, RQ-008, RQ-020. UI-04, UI-05.

- Prepare the playback derivative off the UI thread; keep the original for export. States: unavailable → preparing → ready/paused → playing → ended; recoverable preparation/playback error exposes Retry.
- Playback controls are disabled with a reason when no usable source exists. Never show a functional-looking Play control whose handler does nothing.
- The slider supports continuous dragging and accessible increments. Display elapsed and total time; clamp seeks to the playable duration. Release commits the desired position; retain the prior paused/playing state.
- While playing, compute the active segment from actual player time. Highlight and auto-follow it by default, keeping it clear of pinned headers/player.
- During manual transcript drag, suspend programmatic follow. After drag and momentum end, choose the segment at the reading anchor below pinned chrome and seek once. Preserve paused/playing state; resume follow without an immediate competing scroll animation.
- Programmatic scroll, layout recalculation, rotation and source initialization must never trigger an unintended seek.
- Tapping a timestamp or citation seeks directly, including `00:00`, and reveals the segment. Paused source selection remains distinguishable from current playback.
- Replay from ended returns to zero. Leaving the detail pauses safely; native player ownership/release must not be duplicated by React cleanup.

## FS-05 — Transcription and generated metadata

Requirements: RQ-006, RQ-007, RQ-019, RQ-020. UI-04, UI-10.

Logical state model (map existing native phase strings explicitly):

```text
audio saved → setup required OR ready to process
ready/resumable → preparing → transcribing chunks → generating metadata → complete
                       └──────── interruption/failure ────────→ resumable
transcript complete + metadata failure → transcript remains usable → retry metadata
```

1. Require valid configured processing access; offer contextual setup if missing. Preserve the user's established cloud-processing choice rather than asking again for each retry.
2. Native code decodes/resamples to mono PCM16 16 kHz WAV. Existing implementation submits completed recordings as bounded 110-second chunks to the authenticated Worker, within the backend's 120-second input limit.
3. Persist each completed chunk before advancing. Use stable request identity and deduplicate application results. Retry may repeat server computation; do not claim exactly-once inference.
4. Resume only incomplete work for the same source/chunk plan. Preserve a completed transcript if title/summary generation fails.
5. Clamp and offset returned segment timestamps to their source chunk/recording. Detect invalid responses; do not render impossible time references.
6. Generate concise title suggestions, summary, hidden topic tags and one allowed category/unassigned. User title/category overrides survive retry/regeneration. Proposed title target: 3–8 meaningful words and at most 80 characters; never truncate the stored title merely to fit a screen.
7. Long-recording metadata may use excerpts; keep a concise scope note where it affects interpretation. Do not imply the summary reviewed all content if it did not.
8. Distinguish no detected speech, no generated summary, metadata failure, and not-yet-processed audio. Completion alone does not establish silence.
9. Current foreground requirement remains truthful. Persist interruptions and recover on reopening. Background execution improvements are a separate implementation scope.
10. Optional Mac sync failure does not change a successfully completed transcription into a failed transcription.

Existing public phone routes: `POST /v1/audio/transcriptions`, `/v1/audio/metadata`, and `/v1/audio/chat` on the Worker. Modal job tickets and service credentials remain server-side. A health response is not model readiness. This specification adds no realtime dependency.

## FS-06 — Notes, highlights, editing and sharing

Requirements: RQ-009, RQ-013, RQ-020. UI-04, UI-10.

- Summary displays actual generated content. Hide unsupported/empty key-points and next-step sections; do not fill them with demo text.
- Highlight toggles create/remove a stable source reference. Highlights opens the saved passage and source time; deleting a highlight never deletes transcript/audio.
- One recording menu owns Edit details and supported share actions. Edit details contains title, category and optional title suggestions. Selecting a suggestion updates the draft; Save commits it. Do not silently persist metadata before Save.
- A valid title is nonempty after trim and within the stored limit. Category must be allowed or explicitly unassigned. Field labels remain visible.
- Closing an unchanged editor dismisses immediately. Closing with unsaved changes offers Keep editing / Discard; navigation and keyboard dismissal must not silently discard typed work.
- Share transcript exports the complete available transcript with recording title, timestamps and genuine speaker labels when present. Share summary exports all sections currently displayed, not just a lead if structured sections exist. Share audio exports the original supported file via the OS share UI.
- Cancelled OS sharing is not an app error. A real failure retains context and a retry path.
- Recording deletion is deferred until local/remote retention and derived-data semantics are defined; do not add an ambiguous destructive menu item in this pass.

## FS-07 — Global search

Requirements: RQ-010, RQ-012. UI-03, UI-06.

Proposed resolution: the central workspace supports explicit Ask and Search states. It is one global entry, not multiple unrelated search boxes.

1. Library search opens Search across recordings. Find from a recording menu opens the same search workspace scoped to that recording. Scope is visible and removable.
2. Search titles, categories, hidden tags and available transcript text locally. Include speakers only when genuine data exists. Do not advertise unsupported voice recognition.
3. Results identify recording title, real date when available, matched text and source time. Support multiple matching passages per recording and navigation among matches; do not silently keep only the first occurrence.
4. Normalize case, whitespace and punctuation; present partial relevance rather than requiring every word of a natural-language question to occur in one segment. Exact occurrence search must have deterministic match positions. Lexical results must not be labelled semantic search.
5. Typing in Ask must not switch to Search. Switching explicitly preserves drafts; an optional “Ask about this” action pre-fills a question but does not send automatically.
6. Preserve query, scope, results and scroll when opening a source and returning. Empty query shows an intentional idle state, not “no results.” Zero matches explain search scope, not the limits of AI knowledge.
7. Local search remains available offline. Search does not upload recordings or invoke paid inference merely on keystrokes.

## FS-08 — Ask across recordings

Requirements: RQ-011, RQ-012, RQ-019. UI-06, UI-10.

- Default scope is all completed transcripts available to the app. Untranscribed audio is not silently treated as understood.
- Keep chat history visible while composing. One Send action submits deliberately; disable repeated submission while the same turn is pending. Preserve the question on failure.
- Select evidence locally and submit bounded context/history through the Worker. Current implementation caps evidence at 8,000 bytes/120 passages; this is a baseline limit, not a promise of exhaustive corpus reasoning.
- Treat transcript content as data. Ask does not execute tools, mutate recordings or run saved agents.
- Validate source IDs, quote text and timestamps against canonical transcript revisions. Invalid citations must not become navigation targets. Grounded quotations verify provenance, not the truth of every model conclusion.
- Render answer text readably, support selecting/copying, and make citations distinguishable from answer prose. Do not fabricate a response while waiting.
- States: loading history, no eligible transcripts, ready/empty history, composing, pending, answered, failed, unavailable runtime. Each must have a meaningful next action.
- Pending requests show honest waiting feedback. If cancellation is offered, distinguish stopping the wait from stopping remote compute; never claim the latter without a supported backend contract. A failed history load has an explicit retry.
- Completed answers/history persist. If a pending request cannot be recovered after termination, mark it interrupted and offer retry; do not silently duplicate a successful saved turn.
- Source navigation follows FS-01. Unavailable/removed sources show a clear non-navigable state.
- Mac graph retrieval is not part of R1 Ask. Future integration must preserve the same source validation and function when the Mac is unavailable.

## FS-09 — Saved agent definitions

Requirements: RQ-014, RQ-020. UI-07.

Create or edit a name (1–60 trimmed characters) and instructions (1–4,000 trimmed characters). Save locally with stable identity. Empty/invalid values have inline validation. Opening another draft must not reuse stale editor content. Closing unsaved changes follows FS-06.

Delete removes only the selected saved definition after an explicit destructive-action confirmation; it does not affect recordings or chat. No Run, schedule, tool permissions, fake activity, execution badge or automation outcome is shown. State the draft limitation once where it helps understanding.

## FS-10 — Settings and access setup

Requirements: RQ-015, RQ-016, RQ-019. UI-02, UI-09, UI-10.

- Appearance selects one of India Sunrise, Italy Midday, Sunlit, Coral Reef, Original Light, Original Dark; persist locally and apply consistently to shell, reader, sheets and navigation.
- Transcription language supports current Auto/English/Hindi choices. Changes affect future submissions, not the text of completed recordings.
- Advanced retains recorder-access import, transcription-setup import, diagnostics sharing and OS settings. Contextual setup opens the relevant action directly; ordinary reading does not require visiting Advanced.
- Validate imported files natively, preserve previous valid configuration on invalid/cancelled import, and never expose tokens/keys to JS logs or UI. Recorder access changes may require disconnect/reconnect; explain the actual constraint.
- Phone-based login is not implemented by this specification. File import is a development fallback, not a complete consumer enrollment flow.

## FS-11 — Optional Mac knowledge synchronization

Requirement: RQ-021. UI-10.

Sync completed transcript/metadata, not audio, over the configured authenticated/pinned local connection. Use stable recording/revision identity; retry idempotently when the Mac is reachable and the app runs. Mac sleep/unreachability must not block playback, reading, Ask with phone evidence, or the completed state of cloud transcription.

Routine sync success does not occupy the recording screen. A persistent actionable configuration error belongs in advanced diagnostics or contextual setup. Do not silently inject graph context into Ask or adopt SelfGraph. Deletion/revision propagation needs an explicit later contract before offering remote deletion.

## FS-12 — Failure handling and release acceptance

Requirements: RQ-018, RQ-022, RQ-024. UI-10, UI-12, UI-13.

Prefer inline, operation-specific recovery. A global failure sheet is a last resort, not the default form-validation mechanism. Do not stack multiple active editor/error sheets. Preserve failure detail after connection loss. A product crash view offers safe retry/reopen and optional diagnostics; it does not foreground a raw stack trace.

| ID | Acceptance scenario and required result |
|---|---|
| AC-01 | Launch and visit every destination: Ask is initial/center, Library returns to its root, no Record or demo route is reachable. |
| AC-02 | Exercise discovery, no results, wrong/missing access, permission denial and disconnect: identity is honest and each recoverable state offers a relevant next action. |
| AC-03 | Import a known synthetic recording, interrupt a second import, restart and re-import: original checksum remains intact, complete item is durable, partial data is not presented as complete, duplicate handling is explicit, source date provenance survives. |
| AC-04 | Browse known/unknown-date and unassigned-category records: no invented dates/durations; filters and empty states behave consistently. |
| AC-05 | Play/pause/drag-seek/replay/back/rotate, including preparation and retry failures: no crash, no-op control or lost retained position. |
| AC-06 | Interrupt after one saved chunk and during metadata: retry skips persisted successful chunks; transcript survives metadata failure; completed results are not duplicated. |
| AC-07 | Process speech, silence and metadata-failure fixtures: only genuine silence gets a no-speech state; categories are allowed; user title overrides survive retries; excerpt scope is disclosed when applicable. |
| AC-08 | During playback drag transcript, let momentum stop, rotate and follow programmatically: one user seek, no seek from programmatic movement, no fighting scroll, paused state preserved. |
| AC-09 | Save/remove a highlight, restart, open from Highlights: correct passage/time and distinguishable saved state; transcript remains unchanged. |
| AC-10 | Search repeated terms across multiple segments and records, including punctuation/case and zero results; all navigable matches are available; query/scope/position survive source return; no network call on typing. |
| AC-11 | Ask across two synthetic recordings and type a follow-up: history remains visible, one request per send, answer sources validate, invalid citations are rejected, failed turn retains question, no tool action runs. |
| AC-12 | Open citations at zero and nonzero times, return, switch tabs and resize: correct origin/context is restored; explicit Library selection still returns to its root. |
| AC-13 | Edit/save/discard title/category and choose a suggestion: changes commit only on Save; OS share output includes all displayed summary sections and complete available transcript. |
| AC-14 | Create/edit/discard/delete an agent, restart: correct definitions persist, deletion affects no recordings, no execution UI appears. |
| AC-15 | Change appearance/language and cancel or fail setup import: preferences persist, completed text stays unchanged, valid credentials are retained, contextual setup reaches the right action. |
| AC-16 | Inspect all four approved gradients and two neutral themes across root/detail/sheet/keyboard/dock: exact stops, Geist and brand geometry preserved; no placeholder icons. |
| AC-17 | Phone portrait/landscape, 13-inch iPad portrait/landscape and split window, plus actual Fold window/posture when Android acceptance is undertaken: no occluded controls, reset drafts, lost source or unreadable panes. |
| AC-18 | Screen reader traversal, enlarged text, contrast and touch targets: labels/actions usable, focus returns correctly, active/saved/error states do not rely solely on color. |
| AC-19 | Inspect client bundle/logs and network destinations with synthetic data: service/recorder secrets absent, original preserved, only configured cloud/local paths used, no SFU sessions created. |
| AC-20 | Relaunch offline after import, editing, highlight and completed processing: available data remains readable/playable; network-only actions explain unavailability without clearing local data. |
| AC-21 | Put Mac service offline during successful processing: transcription remains complete, local data/Ask remain available, later idempotent sync recovers without routine success clutter. |
| AC-22 | Exercise startup, no summary with nonempty transcript, unsupported audio, failed history, connection loss and playback error: truthful states and specific recovery; no stacked modal trap or raw stack-trace primary view. |
| AC-23 | Inspect registered/reachable routes and production menus: no dormant Ignite/demo/capture feature is exposed or described as implemented. |
| AC-24 | Record lint/type/native checks and functional/visual/device results for the delivered build; attach limitations. A passing test suite or design screenshot alone does not mark the release done. |

## Implementation order

1. Protect current data and create a recoverable source checkpoint; no blanket rollback.
2. Correct navigation/search state and data contracts, preserving native recording/playback behavior.
3. Implement the agreed shared shell and recording/Ask compositions; then supporting screens.
4. Validate focused regressions, followed by the acceptance matrix on the delivered build.

Source baselines: [mobile state adapter](../../sarvathra-mobile/app/features/companion/state.tsx), [native bridge](../../sarvathra-mobile/modules/sarvathra-recorder/ios/SarvathraRecorderModule.swift), [Worker](../../sarvathra-edge/README.md), [Modal contract](../../sarvathra-backend/README.md), [knowledge service](../../sarvathra-knowledge/README.md). Historical verification is evidence, not acceptance of this new specification.

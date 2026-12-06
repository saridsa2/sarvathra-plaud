# Sarvathra: current screen catalogue and critical audit

Audit date: 4 December 2026. Scope: the current `sarvathra-mobile` application, including the unfinished global-search changes in its working tree. This is an audit, not an implementation or deletion instruction.

## Verdict

The app has useful recording, playback, transcription, and citation capabilities, but its interface does not yet form a consistent product. It mixes a recording library, a transcript reader, an AI conversation, a Bluetooth diagnostic utility, and a draft-instructions editor without giving each a clear place and interaction contract.

Do not ship the current search/chat interaction. Remove the floating translucent navigation treatment. Merge redundant recording controls. Stop presenting unsupported data and unfinished capabilities as if the interface is ready for them. Preserve the user's four gradient palettes, Geist typography, centered Ask destination, category pills, and working recording pipeline.

“Remove” below means a recommendation for the next scoped implementation, not that anything has been deleted.

## Evidence and limits

- Re-read the current navigation, all companion screen files, data mapping, shared controls, playback, search, native state bridge, startup, and error boundary.
- Used the phone/tablet screens and keyboard states inspected earlier in this session, plus the user's populated recording screenshots. These were not all re-exercised during this audit.
- Connected-recorder, transfer-failure, populated-chat, and interrupted-processing branches were reviewed in source; they were not all reproduced live. Fold hardware, full accessibility operation, and every theme/state combination remain unverified.
- The new Claude Design transcript draft is a separate artifact. It has not been integrated into this app and is not the source of these defects.
- The app has one registered native-stack screen, `Companion`, containing five custom destinations. Files named “Screen” elsewhere in the repository are not necessarily reachable.
- The repository has no commits. There is no verified Git checkpoint to which a blanket rollback can safely return.

Severity: **P1** blocks a coherent core experience or misrepresents state; **P2** creates recurring friction; **P3** is secondary polish or cleanup. These are product-review priorities, not claims of reproduced crashes.

## Complete reachable surface inventory

### Global shell and startup

| ID | Surface/state | What exists | Critical verdict |
|---|---|---|---|
| G01 | Launch/splash | Sarvathra splash asset configured; app waits for fonts and localization. | **KEEP brand; REWORK failure handling — P2.** Startup has no app-level recovery branch for localization initialization failure. Do not claim an observed startup failure; this is a code-path risk. |
| G02 | Phone navigation | Library, Agents, Ask, Devices, Settings; Ask initially selected. Floating rounded BlurView with border, translucent fill, and selected tile. | **REMOVE treatment — P1.** It consumes attention and stacks another substantial block below playback. Use one opaque, full-width navigation surface. Preserve centered Ask. |
| G03 | Wide-screen rail | Same destinations in an 88-point left rail; Settings pushed to bottom. | **REWORK — P2.** Responsive placement exists, but the floating translucent treatment remains. The rest of the page must align to the rail and content columns rather than simply expand. |
| G04 | Expanded/collapsed headers | Generic large title, an action row above it, and a second overlaid compact header on scroll. | **REWORK — P1.** The header imposes excessive vertical cost on small utility pages. Recording title collapse is useful; the same oversized composition is not justified everywhere. |
| G05 | Global search shortcut | Automatically injected into every ScrollPage, including Settings, Devices, and Agents; routes to Ask. | **REMOVE automatic injection — P1.** The icon's apparent local scope conflicts with its actual recording-search behavior. Global access already exists in navigation. Add intentional entry points only where discovery is the task. |
| G06 | Keyboard/overlay shell | Phone navigation hides when the keyboard appears; shared keyboard toolbar; sheets use keyboard avoidance. | **KEEP behavior; VERIFY — P2.** This is a useful foundation, not proof that all forms, floating keyboards, or accessibility sizes work. |
| G07 | “Needs attention” sheet | Generic error text and Dismiss, globally presented. | **REWORK — P1.** It often reports a problem without offering the action that resolves it. It can be requested while another editor sheet remains active. Recovery belongs near the failed operation; diagnostics belong behind disclosure. |
| G08 | Crash fallback | Ignite-style ladybug, error text/component stack, Reset button; boundary enabled in all builds. | **REPLACE product presentation — P1.** A development stack trace is not a finished recovery screen. Preserve diagnostic capture and reset capability, but separate them from normal user-facing recovery. |

### Library

| ID | Surface/state | What exists | Critical verdict |
|---|---|---|---|
| L01 | Populated Library | Large heading, count, five category filters, flat recording rows. | **KEEP destination; REWORK hierarchy — P1.** The first recording should arrive much sooner. The current hierarchy spends too much height announcing the library. |
| L02 | Recording row | Two-line title, duration when available, category pill, chevron; active/failed processing text. No date. | **REWORK — P1.** Similar meetings cannot be distinguished reliably. Restore real date/time provenance and duration. Keep summaries out of list rows. Avoid invented metadata. |
| L03 | Entire library empty | “0 recordings,” all category filters, “No recordings yet,” Connect recorder. | **REMOVE useless filters/count emphasis — P2.** Controls with nothing to filter make the empty state feel unfinished. One clear connection action is sufficient. |
| L04 | Category has no results | “No recordings found,” Clear filters. | **KEEP state; REWORD precisely — P2.** Say that this category is empty, rather than implying a failed global search. |
| L05 | Tablet list/detail | Library remains left; detail appears right; no selection shows an explanatory empty pane. | **KEEP pattern; REWORK proportions — P2.** A split layout must preserve a comfortable reading width. A technically fitting pair of panes is not sufficient. |
| L06 | Returning through Library tab | Selecting Library clears the phone detail view; wide layout retains selected detail. | **KEEP requested phone behavior.** State the wide-screen rule deliberately and verify it; do not accidentally restore the old last-visited-detail behavior. |

### Recording, reading, and playback

| ID | Surface/state | What exists | Critical verdict |
|---|---|---|---|
| R01 | Recording header | Back, global search, sliders, ellipsis; two-line 24/26-point title; optional voices; three content tabs. | **REWORK; MERGE actions — P1.** Four toolbar affordances plus title and tabs overload the entry to a reading task. Sliders are an obscure symbol for metadata. One recording menu should own editing/sharing. |
| R02 | Summary, populated | Large lead text; code supports key points/next steps; suggested-title buttons and category. | **REWORK — P1.** Readable notes are needed, not a presentation. Remove repeated title-selection controls from this document. The live data adapter currently populates only the lead, leaving points and next steps empty: those richer sections are not working product features today. |
| R03 | Summary, absent | “No summary yet”; if processing is complete, says no speech was detected. | **FIX state distinction — P1.** Missing summary is not proof of missing speech. That branch checks completion, not transcript content. A transcript with missing metadata must not be described as silent audio. |
| R04 | Transcript, populated | Each segment has a timestamp gutter, body, bookmark column, padding, and full-width divider. | **REWORK composition — P1.** It sacrifices reading width to repeated controls and makes continuous speech look like disconnected records. Move time/speaker metadata above text; simplify segment separation. Do not fabricate speakers. |
| R05 | Transcript, playing | Active segment tint/leading line; auto-follow enabled; manual scrolling seeks after the gesture. | **KEEP requested behavior; VERIFY — P1.** It must never fight the user's drag or seek on programmatic scrolling. Paused selection, highlighted passage, and playing passage must remain visually distinct. |
| R06 | Transcript, absent | “No transcript yet” plus processing guidance or no-speech message. | **REWORK state priority — P2.** Before transcription, the screen should make the available audio and next action primary. Avoid prominent empty Summary/Transcript/Highlights states all competing with the same processing action. |
| R07 | Highlights, populated | Saved transcript segments rendered with essentially the same row pattern. | **KEEP capability; REWORK saved state — P2.** Bookmark icon is the same in saved/unsaved rows; text background carries the distinction. Give saved passages an unmistakable state and direct source access. |
| R08 | Highlights, empty | Instruction to bookmark a transcript line. | **KEEP concise guidance.** Do not add illustrative demo highlights or fake activity. |
| R09 | Audio player, ready | 48-point play button; 42 equal progress blocks; elapsed/total labels. | **REPLACE seek control — P1.** It is a tappable segmented strip, not a continuously draggable slider. There is no visible thumb. A real seek control is more understandable and more precise. Join it visually to the opaque navigation surface. |
| R10 | Audio player, preparing/error | Preparation text; inline error and Retry playback. | **KEEP recovery; REWORK footprint — P2.** Recovery can expand the footer. Ensure it does not leave the transcript with a tiny viewport. Preserve retry; do not remove errors as “filler.” |
| R11 | Audio unavailable edge case | Conversation accepts an absent URI; player can still render, with decorative varying bars and a no-op toggle. | **REMOVE misleading affordance — P2.** Current saved-audio mapping normally supplies a URI, so this is a fallback-path defect, not a reproduced ordinary record failure. Show unavailable audio honestly. |
| R12 | Not yet transcribed/setup missing | Transcribe audio; disabled when setup missing; instructions point to Settings → Advanced. | **REWORK recovery path — P1.** A disabled primary action plus directions to another page is a dead end. Offer the relevant setup action where the user encounters it. |
| R13 | Processing/resume/failure | Native message, Processing/Resume processing button, keep-open notice. | **KEEP necessary state; REWORK presentation — P1.** Stage and retry information matter. Do not leak raw infrastructure vocabulary or make a failure resemble a blank content screen. Preserve foreground-execution constraints honestly until the implementation changes. |
| R14 | Recording details sheet / wide inspector | Repeats title, date/duration, category, suggested titles, Edit recording. | **MERGE into editing/menu — P1.** It is another stop between the user and a simple edit, with substantial duplication. A permanent 280-point inspector is especially expensive beside the existing library pane. |
| R15 | Recording actions sheet | Share transcript, Share summary, Share audio, Edit recording. | **KEEP one menu; REWORK form — P2.** Every item is currently a large outlined button. This is a short action list, not a dashboard of equally important calls to action. |
| R16 | Edit recording sheet | Underlined title input, category pills, Save changes. | **KEEP; REWORK — P2.** Give fields persistent labels, a deliberate save/cancel lifecycle, and a place for title suggestions. Closing currently dismisses without an unsaved-change decision. |

### Ask and global search

| ID | Surface/state | What exists | Critical verdict |
|---|---|---|---|
| A01 | Ask, no completed transcript | Logo/title, “All recordings,” passive empty text, composer, disabled send. | **REWORK — P1.** This is the initial destination yet provides no direct next step. Route users to available audio awaiting transcription or to recorder connection, depending on their actual state. |
| A02 | Ask, ready but no chat | Two generic prompt buttons and bottom composer. | **REWORK — P2.** The prompts are legitimate actions, but they should not dominate or imply knowledge beyond the available collection. Avoid repetitive Ask branding at several scales. |
| A03 | Ask conversation | Question bubbles, plain answers, source cards with quote/title/time. | **KEEP core; REWORK reading — P1.** Citations are valuable. The interface needs dependable source return, selectable/copyable answer text, and readable long-answer formatting. Current answer Text has no selectable setting or dedicated copy action. |
| A04 | Composer contains text | Entire conversation replaced by local search results whenever input is nonempty and no request is pending. | **REMOVE this behavior — P1.** It breaks follow-up composition: the conversation disappears precisely when the user needs to refer to it. This is the most serious interaction regression in the unfinished UI draft. |
| A05 | Search results | Up to 20 recordings, first matching segment per recording; title/excerpt/time; no date or matched-word emphasis. | **REWORK — P1.** It cannot function as full transcript Find: later occurrences disappear, there is no match navigation, and no explicit current-recording scope. Keep global discovery, but distinguish it from exhaustive passage lookup. |
| A06 | Search, no results | “No matching recordings”; can still offer Ask AI. | **REWORK semantics — P1.** Strict all-term keyword matching can fail on a normal question. That does not prove the AI has no relevant evidence. Separate search-result emptiness from answer availability. |
| A07 | AI request pending/error | “Thinking…”; input disabled; errors displayed; question retained. | **REWORK — P1.** Long waits lack a clear cancellation/recovery interaction. An error returns the user to the typing/search branch rather than simply retaining the conversation view. Do not invent progress percentages. |
| A08 | Citation/result opens recording | Switches to Library and opens the transcript at a source time. | **KEEP source navigation; FIX return context — P1.** The detail Back action returns to Library, not the originating chat/search. The Ask tab can return to the retained workspace, but this is not an intentional back stack. |
| A09 | Chat history loading/failure | Spinner; load failure text. | **REWORK — P2.** There is no explicit reload-history action. A persistent failure should not look like a permanently empty collection or prompt the user to start over unknowingly. |
| A10 | Unsupported platform/simulator | Generic iPhone/update guidance when ready; disabled submission. | **REWORK — P2.** Capability messaging must distinguish unsupported runtime from absent content. Do not misclassify an unavailable native module as an app-update problem without evidence. |

### Agents, Devices, and Settings

| ID | Surface/state | What exists | Critical verdict |
|---|---|---|---|
| S01 | Agents, empty | Large heading, New agent, empty message and instruction. | **KEEP requested draft feature; REWORK — P2.** As a current product it is a saved-instructions library, not functioning automation. Do not dress it up with activity or execution controls. Its top-level prominence should be reconsidered only with the navigation decision, not silently removed. |
| S02 | Agents, saved drafts | Bordered blocks with bolt, name, Draft, two-line instructions; tap to edit. | **REWORK — P2.** “Draft” on every item repeats a collection-wide limitation. No delete path exists. Saving unlimited drafts without basic cleanup is incomplete management. |
| S03 | New agent sheet | Name/instructions placeholders; autofocus; disabled Save until both present. | **REWORK — P2.** Placeholder-only visual labels vanish as users type. Keyboard appearance can scroll explanatory content out of view. Do not add execution settings the backend cannot support. |
| S04 | Edit agent sheet | Same form, replaces saved definition. | **REWORK — P2.** Add deliberate discard/delete behavior. Closing and reopening repopulates saved values, so unsaved edits are lost. |
| S05 | Devices, disconnected/scanning/results | Default Note Pro identity, status, Find/Stop scan, nearby name + Connect buttons. | **REWORK — P1.** Default identity can look selected before selection. Scanning needs a clear no-results/end state and relevant recovery. Use a recorder/device metaphor rather than a microphone. |
| S06 | Devices, connecting/authenticating/failed | Native status and some detail text, Disconnect where possible. | **FIX failure visibility — P1.** Detailed text is gated by `canDisconnect`; after the active link is gone, the useful failure reason can disappear, leaving “Connection needs attention.” Credential recovery is elsewhere. |
| S07 | Devices, connected recordings | Connected identity/battery; Refresh; dates and byte sizes; Import buttons. | **REWORK — P1.** It reads like a file utility. Distinguish available, already imported, and unsupported items explicitly. Disabled Import currently has no per-item explanation. No imported-state label is rendered. |
| S08 | Devices, transfer/saving/failure | Native status, progress bar, percentage, Cancel transfer. | **KEEP operation feedback; REWORK — P2.** Native status can already contain the percentage, producing duplicated progress text. After success, offer a clear path to the imported recording. Cancellation currently requires reconnection; communicate the actual consequence. |
| S09 | Devices, unavailable runtime | “Recorder connection is available on iPhone” with disabled Find. | **REWORK — P2.** On an iPhone simulator this is visibly confusing. Use accurate runtime-specific messaging; do not advertise Android readiness that is not implemented. |
| S10 | Settings | Six theme choices, three language buttons, Advanced link. | **KEEP small scope; REWORK controls — P2.** This page does not need more content. Language is a preference, not an action button. The northeast arrow incorrectly suggests an external destination. The four user palettes are requirements, not candidates for removal. |
| S11 | Advanced sheet | Import recorder access; import transcription setup; share diagnostics; open system settings. | **KEEP fallback tools; DEMOTE complexity — P1.** JSON file import is a technical bootstrap mechanism, not finished onboarding. Contextual setup must lead here when needed. Disabled actions need an understandable reason. |

## System-owned surfaces

These are real entry points, but not custom screens to redesign as if Sarvathra owned their chrome.

| Surface | Entry point | Verdict |
|---|---|---|
| Document picker | Two setup imports in Advanced | Keep OS picker; make purpose and accepted file understandable before opening. Cancel must leave state unchanged. |
| Share sheet: transcript | Recording actions | Keep; preserve timestamp/speaker content actually available. Do not advertise speaker labels that are blank in the current data. |
| Share sheet: summary | Recording actions | Currently exports `summary.lead` only. This equals the entire summary provided by today's adapter, which sets points/next empty. It becomes incomplete if structured sections are populated; fix the export contract before enabling them. Do not claim observed loss of existing key points. |
| Share sheet: audio | Recording actions | Keep; error should retain context and recovery. |
| Share sheet: diagnostics | Advanced | Keep as troubleshooting. It is not recording content and should not be a primary screen feature. |
| OS Settings | Advanced | Keep; connect relevant permission failures directly to this route rather than sending users hunting. |
| Bluetooth permission prompt | Recorder connection | Native responsibility; inspect real permission-denied recovery before release. No current end-to-end validation claimed. |
| Software keyboard | Ask and edit sheets | Keep OS behavior; verify safe area, navigation hiding, focused fields, and primary action visibility together. |

## Present in source but not reachable in current navigation

| File/surface | Verdict |
|---|---|
| `Recording.tsx`: 45-second live capture experiment | **REMOVE from product surface / isolate as developer tooling.** It is not mounted by the current app. Do not count it as an available recording feature or revive it to fill navigation. Preserve protocol research separately. |
| `WelcomeScreen.tsx` | **REMOVE unused scaffold after dependency verification.** It is not onboarding for Sarvathra. |
| `LoginScreen.tsx` | **REMOVE unused scaffold after dependency verification.** It is not a working Plaud/Google login flow. |
| `DemoShowroomScreen` and its component demos | **REMOVE unused demo route/source dependencies as a scoped cleanup.** Not reachable from the current AppNavigator. |
| `DemoCommunityScreen` | **REMOVE unused scaffold.** Ignite community links are unrelated to this product. |
| `DemoPodcastListScreen` | **REMOVE unused scaffold.** Not a recording-library implementation. |
| `DemoDebugScreen` / `DemoNavigator` | **REMOVE or isolate intentional developer tooling.** Do not ship a second accidental navigation model. |
| `SearchField.tsx` | Unused by the current companion screens after the latest draft. **Retain only if the chosen search design uses it; otherwise remove.** |
| Welcome/Login/Demo navigation type declarations | **REMOVE stale declarations with scaffold cleanup.** Types do not prove those routes are active. |

## What should be killed, concretely

1. **The current chat-to-search replacement on typing.** It actively disrupts the core Ask interaction.
2. **The translucent floating navigation container and selected tile treatment.** Preserve destinations and center Ask while replacing the treatment.
3. **Automatic recording-search icons on unrelated screens.** They create false scope expectations.
4. **The separate recording-details stop.** Merge useful metadata and title suggestions into editing; use one actions menu.
5. **Suggested-title buttons inside Summary.** Editing metadata should not interrupt reading notes.
6. **Timestamp/bookmark gutters and strong divider on every transcript segment.** Preserve source identity and bookmark access in a less intrusive composition.
7. **The decorative segmented seek strip.** Replace with an actual slider; never suggest waveform amplitude without amplitude data.
8. **Filters in a completely empty library.** They have no task to perform.
9. **Routine success copy that repeats obvious outcomes.** Preserve active work, failures, and necessary constraints.
10. **Product claims based on dead scaffold or unpopulated fields.** No working login, speaker recognition, agent execution, or structured next steps should be implied by a dormant component.
11. **Raw stack traces as the normal crash experience.** Retain diagnostics behind an intentional action.
12. **Unused demo routes and the capture experiment as product UI.** Their existence should not influence the redesign.

No recommendation here authorizes deleting recordings, saved agents, credentials, or protocol research.

## Data problems the visual redesign cannot conceal

- **Recording provenance is dropped.** Native saved-audio snapshots expose id/URI/size; the app maps the date to `Imported` and time to an empty string. A proper date label requires a data-path change, not a different card.
- **Speaker context is absent.** The adapter sets `voices: []` and every transcript `who: ""`. The interface cannot currently deliver voice-based navigation or meaningful speaker labels from this path.
- **Structured notes are absent.** Summary points and next steps are initialized to empty arrays. Existing JSX for those sections is not evidence that real recordings receive them.
- **“All recordings” is scope, not exhaustive model context.** Ask searches completed transcripts, then limits selected evidence to 8,000 bytes/120 passages for larger collections. Answer design must not imply exhaustive review of every word. Keep citations; do not bury users in implementation quotas.
- **Local search is not semantic retrieval.** It requires every query term to match and retains only one passage per recording. It is insufficient as a replacement for detailed in-transcript Find.
- **Collection management is incomplete.** No recording delete control or agent delete control is exposed in the reviewed screens. Design safe lifecycle behavior; do not delete anything during this audit.

## Acceptance gates before another “finished UI” claim

1. One populated recording flow demonstrates Library → Transcript → playback/seek → Highlight → edit/share → return, without competing overlays or lost navigation context.
2. Ask keeps conversation visible while composing; search is explicit; citations open the correct source and return predictably.
3. Date, duration, speaker, summary, processing, and empty states reflect actual data. Missing metadata must not be explained as missing speech.
4. All four supplied gradients are preserved. Opaque navigation is coordinated with each; the palette must not silently become a white page with a token colored header.
5. Phone and tablet layouts pass with long titles and actual transcript text. Fold posture is tested on the target device/window geometry, not inferred from a model name.
6. Keyboard, large text, VoiceOver focus, active/saved state distinction, contrast, and playback-follow gestures are verified. Source inspection and screenshots alone do not satisfy these checks.
7. No broad rollback, demo content injection, credential loss, or unreviewed redesign is used to disguise incomplete implementation.

## Source map

- [Registered navigation](../app/navigators/AppNavigator.tsx)
- [Shell, destinations, source navigation, dock and global errors](../app/features/companion/CompanionScreen.tsx)
- [Library](../app/features/companion/Library.tsx) and [recording rows](../app/features/companion/RecordingCard.tsx)
- [Recording tabs, player, processing, details, editing and exports](../app/features/companion/Conversation.tsx)
- [Ask and typing/search transition](../app/features/companion/Ask.tsx)
- [Local search](../app/features/companion/globalSearch.ts) and [AI evidence selection](../app/features/companion/libraryChatContext.ts)
- [Agents](../app/features/companion/Agents.tsx), [Devices](../app/features/companion/Devices.tsx), [Settings](../app/features/companion/Settings.tsx)
- [Shared headers, fields and sheets](../app/features/companion/ui.tsx)
- [Recording data adapter and colors](../app/features/companion/state.tsx), [approved palette values](../app/theme/palettes.ts)
- [Native saved-audio snapshot](../modules/sarvathra-recorder/ios/SarvathraRecorderModule.swift)
- [Playback lifecycle](../app/features/companion/useRecordingPlayback.ts)
- [Startup](../app/app.tsx), [crash fallback](../app/screens/ErrorScreen/ErrorDetails.tsx)

Audit deliverable only. No application source, settings, recordings, builds, deployments, or Claude projects were changed.

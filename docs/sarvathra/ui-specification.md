# Sarvathra — UI Specification

> Current app scope (5 December, latest): agents are saved skills that run after each new recording is transcribed. Workflow editing and library-wide agent runs are superseded here. See [Recording agents — skills](skills.md). The separate personal agent builder specification is unchanged.

> Agent scope update (5 December): agents run across all recordings, with no per-recording picker. On iPad, cards open a dedicated full-width workflow. See [the updated workflow contract](workflows-and-connectors.md#required-scope-correction--all-recordings), which supersedes older agent scope below. Backend migration is still required.


Version 0.1 · 4 December 2026 · Status: proposed visual/interaction contract

Companion documents: [Product requirements](product-requirements.md) · [Functional specification](functional-specification.md).

This specification preserves established brand/product requirements and proposes one consistent layout system. It is not a claim that a mockup or implementation has been visually approved. The stopped Claude Design draft is not the visual authority: it flattened the gradient, used a placeholder Ask mark and had unlinked navigation.

## UI-01 — Information architecture and navigation

Requirements: RQ-001, RQ-012, RQ-023.

```text
Library ── Recording ── Summary | Transcript | Highlights
              └─ More ── Edit details | Find | Share available content
Agents ── New/Edit saved definition
Ask ── Ask conversation | Search results ── Source recording ── Return to origin
Devices ── Connect ── Available recordings ── Import ── Open imported recording
Settings ── Appearance | Language | Advanced
```

- Five phone destinations, in order: Library / Agents / Ask / Devices / Settings. Ask is central and initial.
- Opaque, full-width bottom navigation. Remove blur, floating outer rectangle, shadow and large selected tile. Content height target: 56–60 logical points plus bottom safe area. Do not clip enlarged labels to preserve this target.
- Icons use a consistent optical box around 22–24 points; Ask uses the real brand geometry around 28 points, optically aligned. All taps have at least a 48-point target. Use FontAwesome Pro from the authorized local subset; no Unicode bullets or substitute waveform for Ask.
- Selected destination uses stronger ink/weight and a clearly identifiable state; inactive items remain legible. Brand mark remains crisp in both states.
- On wide windows use a solid 80–88-point left rail. Keep destination order; Settings may anchor below. No floating Record/Ask action competes with the rail.
- Recording source return follows the originating task, not a hard-coded Library back destination. Explicit Library tab selection remains root navigation.
- Global Search is intentionally reachable from Library and the Ask workspace. Find in a recording uses that same workspace with explicit scope. Do not inject recording-search icons into Settings, Devices or Agents.

## UI-02 — Brand, palette and component tokens

Requirement: RQ-016. Established palette values must not be replaced by a designer's preferred neutral scheme.

| Theme | 0% | 33% | 67% | 100% |
|---|---|---|---|---|
| India Sunrise | `#72C3F1` | `#8CD0F1` | `#BCD9EA` | `#FEE7C9` |
| Italy Midday | `#7084D7` | `#8291DA` | `#A59EDC` | `#FDC192` |
| Sunlit | `#F0FCDE` | `#D6FCE3` | `#A7EECB` | `#95EDD8` |
| Coral Reef | `#48EEFD` | `#35E7FD` | `#14C1EF` | `#15BAF1` |

Gradient runs vertically top-to-bottom, using these stops. Preserve the visible gradient across the page, including reading areas; do not reduce it to an accent header above an unapproved white canvas. Legibility comes first from spacing, typography, ink contrast and fewer controls. Any additional reading wash is a proposed change requiring visual review; it must not erase the supplied theme.

Opaque navigation/player surface should coordinate with the selected theme. Proposed initial value is the theme's final stop, with verified ink contrast. A pinned header must align with the background behind its screen position; no mismatched flat rectangle that looks pasted over the page. Navigation opacity does not imply removing the rest of the gradient.

Original Light and Original Dark remain neutral alternatives. Dark uses appropriate inverse ink/surfaces, not a cream dock forced into a dark page.

| Token | Target |
|---|---|
| Font | Bundled Geist; Geist Mono for timestamps where useful. No replacement serif or unrelated system. |
| Root heading | 28/34, medium or semibold. |
| Recording heading | 22/28, up to two lines expanded; 17/22 collapsed. Full title accessible through editing/details. |
| Body / transcript | 16/23 regular, adapting to user text scaling. |
| Metadata / label | 12–13/18, never made illegible to fit. |
| Navigation label | 11–12, with accessible scaling. |
| Margins | 20 compact; 24 comfortable/wide. |
| Spacing | 4/8-point base; use 8, 12, 16, 24, 32 intentionally. |
| Corners | Continuous corners: 8 controls, 12 sheets; category pills fully rounded; circular playback control. Avoid rounded bordered containers everywhere. |
| Lines | One quiet separator where grouping needs it; no rule after every transcript segment. |
| Ink | Existing dark navy `#101B35` on light gradients; verify every secondary tint against actual region. |

Continuous/G2-like corner geometry is a requirement for the intended visual treatment. Verify platform implementation; do not claim mathematical or visual equivalence from a circular Android fallback. Prefer a shared tested shape where required, and record temporary platform deviations.

Use the existing transparent vector brand geometry for Ask. The launcher icon may require an opaque platform canvas; that does not justify a background rectangle around the in-app mark. Splash must use Sarvathra branding, never Ignite.

## UI-03 — Library

Requirements: RQ-003, RQ-004, RQ-010.

Composition: compact Library heading with search entry → category pills when content exists → chronological flat rows. No summary previews, “On this phone” heading, routine sync labels or decorative cards.

Each row:

```text
Concise recording title                               ›
Recorded date/time · duration             [Category]
[Actionable processing/failure state only when needed]
```

- Two-line title maximum in the list; stored title remains complete.
- Date and duration use genuine data. Unknown values are omitted or explicitly unavailable; no invented date and no zero-duration fiction.
- Static category pills are smaller than interactive filter pills but use the same typography/color logic. Only Work, Personal, Health, Ideas appear as categories.
- Unassigned recordings remain in All. Model topic tags do not become a second row of unrelated pills.
- Entire-library empty state: one short statement and Connect recorder. No filter row, empty count banner or fake recording.
- Category-empty state: name the empty category and offer Clear filter.
- Wide layout keeps the list compact and independently scrollable; selection uses a restrained state, not a large decorative card.

## UI-04 — Recording reader

Requirements: RQ-007, RQ-008, RQ-009, RQ-013.

Proposed compact-window layout:

```text
System safe area
44–48 toolbar       Back / source return                       More
22/28 title         Concise recording title (up to 2 lines)
Metadata            Genuine date · duration                 [Category]
44–48 tabs          Summary      Transcript      Highlights
-------------------------------------------------------------------
Scrollable content over the approved page gradient

Speaker, if genuinely known                                    00:00
Full-width transcript paragraph. Keep source identity without
dedicating permanent text gutters to time and bookmark controls.

                                                              00:05
Next paragraph. Active speech has a restrained tint plus a short
leading indicator; saved passage has an identifiable bookmark.

-------------------------------------------------------------------
Compact opaque player, coordinated with bottom navigation
Opaque navigation: Library   Agents   Ask   Devices   Settings
Bottom safe area
```

The expanded title/metadata scroll away. A compact one-line title replaces them in the toolbar; tabs remain pinned beneath it. Do not stack both expanded and compact headings visibly. Keep the first content block close to tabs, without an oversized blank band.

**Summary:** body-scale readable prose, optional real key points/next steps. A short lead may be slightly stronger, but not a large display paragraph. No decorative numbering unless sequence matters. Title suggestions belong in Edit details. If summary is absent but transcript exists, offer the appropriate metadata recovery and preserve transcript access; never call it silence automatically.

**Transcript:** timestamp above or alongside paragraph metadata rather than a fixed left gutter. Repeat speaker label only when useful/changed and actually supplied. Paragraphs use modest spacing rather than cards and full-width rules. Adjacent segments may be visually grouped only if source seek/highlight mappings remain exact.

**Highlights:** saved excerpts with source times, visible saved icon and direct playback/source action. Empty state explains bookmarking once. A passage menu can expose Highlight/Remove highlight and Copy; do not rely solely on hover or long press for essential accessible actions.

Separate three states: playing passage, paused source selection, saved highlight. Use shape/icon/weight as well as tint. Bookmark saved state uses an explicit filled or otherwise distinct icon.

One More menu contains supported recording actions. Remove the separate sliders/details sheet and wide inspector as competing access points. Edit details is a bounded form with persistent Title and Category labels, optional suggested titles, Save and discard behavior.

## UI-05 — Player and transcript interaction

Requirements: RQ-005, RQ-008.

- Player sits directly above navigation with the same opaque theme-coordinated surface. No floating card, extra rounded enclosure or unrelated cream patch.
- Proposed player height is approximately 64–72 points before text scaling. Play/Pause target is at least 48 points. The slider has a continuous track, visible thumb and generous hit area; elapsed/total labels are quiet but readable.
- Do not present fabricated waveform amplitude. A progress slider is sufficient when no waveform is derived from audio.
- The reader ends above the player; text must not disappear underneath controls without scroll padding.
- Manual transcript scroll follows FS-04: suspend follow during gesture, seek once at rest, preserve playing/paused state. No permanent extra Follow button in the default state. If following is deliberately suspended for another reason, expose a compact, meaningful resume affordance.
- Preparing/error states keep the audio location stable; recovery may expand the footer only within a defined limit. Long errors belong inline with concise recovery, not a footer that consumes the entire reader.
- Do not add playback speed/skip controls until implemented and required; leave layout room for later without rendering placeholders.

## UI-06 — Ask and Search workspace

Requirements: RQ-010, RQ-011, RQ-012.

Proposed explicit modes: **Ask / Search**, sharing the central destination and corpus. This is a Sarvathra design decision for review, not a claim that Otter implements the exact same arrangement.

**Ask composition**

- Compact Ask header and readable scope. Brand appears once in the header; it need not accompany every paragraph.
- Persistent conversation area with a bottom composer. One Send action; no duplicate “Ask AI about this” button inside the same compose state.
- Questions and answers have a clear hierarchy without heavy borders. Long answers support readable lists/paragraphs and selection/copy.
- Sources are compact recording-title/time references with expandable evidence or short excerpts. Tapping preserves a return path to the question and scroll position.
- Typing never replaces conversation history. Pending state remains in the conversation. Failure retains the question and provides retry.
- No-transcript state gives the relevant action: Open library for saved audio awaiting processing, or Connect recorder when no recordings exist. Do not show generic prompt suggestions before usable content exists.

**Search composition**

- Explicit search field with magnifier, clear action, scope and return/cancel behavior. Do not disguise a search field as an underline with no affordance.
- Global scope by default; recording Find enters an explicit removable recording scope.
- Results include title, date when known, excerpt, source time and visible matched words. Multiple passages in one recording remain discoverable.
- Keep empty query, no results, unavailable transcript and AI failure distinct.
- Switching to Ask can retain/pre-fill the query but does not send automatically. Preserve both chat and search state independently.

**Keyboard:** composer follows keyboard; conversation stays visible and scrollable. Phone navigation leaves the editing area while the keyboard is visible. Do not position the composer above an additional empty footer. Handle multiline input without consuming the entire screen.

## UI-07 — Agents

Requirement: RQ-014.

Flat saved-definition list with name and a short instruction excerpt. One New agent action. Keep it recognizably an instructions collection while execution is unavailable; no fake activity, progress, scheduling or tool icons.

New/Edit form has persistent Name and Instructions labels, inline validation and Save. The instructions area grows/scrolls appropriately. Keyboard must not hide Save or the focused line. Explain the draft limitation once, rather than repeat a Draft badge on every row. Delete is a secondary action with a clear destructive confirmation. Closing unsaved work offers Keep editing / Discard.

The user requested agent creation before execution. This specification does not remove that capability or silently demote its navigation destination.

## UI-08 — Devices

Requirements: RQ-002, RQ-003.

One recorder identity/status region → one connection/recovery action → recordings available to import. Use a recorder/device icon, not a phone-microphone metaphor. Show battery only when known.

- Disconnected: Find recorder and a short relevant instruction. Do not show an apparently selected default device without indicating its status.
- Scanning: real progress, Stop, results and finite no-results recovery.
- Authenticating: concise status; technical handshake phases remain diagnostics.
- Failed: preserve reason after link loss, with a specific recovery action.
- Connected: recordings identified by real date/time and available metadata; imported/unsupported states explicit.
- Importing: one percentage/progress presentation, cancel semantics, then Open recording. Avoid repeating percentage in native status and another label.
- Access setup appears contextually when needed; routine credential strings and serial details do not occupy the main screen.

## UI-09 — Settings

Requirements: RQ-015, RQ-016.

Compact list: Appearance, Transcription language, Advanced. A small settings page is acceptable; do not add infrastructure controls to fill space.

- Appearance opens six named previews with clear selected checkmark. All four supplied gradients must be previewed faithfully.
- Language opens a selection list with current value; not a row of primary-action buttons.
- Internal navigation uses a chevron, not an external-link arrow.
- Advanced groups access/setup separately from diagnostics. It remains a fallback location, not the only path to resolve an error encountered elsewhere.
- No primary labels such as Modal, signal path, Mac knowledge library, SFU, or provider endpoint. Necessary cloud/local processing disclosure remains truthful and concise.

## UI-10 — Sheets and state catalogue

Requirements: RQ-006, RQ-013, RQ-015, RQ-021, RQ-022.

Sheets use a solid theme surface, consistent title/close placement, bounded height and scrollable body. Center bounded forms on tablets. Only one task sheet is active at a time. Retain draft content on keyboard dismissal; use explicit discard behavior on closing. Prefer action lists over a stack of large outlined buttons.

| State | Required treatment | Prohibited treatment |
|---|---|---|
| Empty library | Short explanation + Connect recorder | Demo records, useless filters |
| Audio awaiting processing | Play available audio + Transcribe/setup action | Three dominant empty content panels |
| Working | Actual stage; real bounded progress where known | Fake percentages, unsupported time promises |
| Interrupted | Saved progress and Resume | Restarting all completed chunks silently |
| Transcript ready, metadata failed | Transcript remains readable + metadata retry | Entire recording labelled failed or silent |
| No speech detected | Honest no-speech result + playable audio | Invented transcript/summary |
| Connection failed | Specific reason + recovery | Reason disappearing after disconnect |
| Setup invalid | Inline explanation, previous setup retained | Silent credential replacement |
| Offline | Local reading/listening available; network action explained | Clearing local content |
| Mac unavailable | Sync deferred outside ordinary reader | Blocking successful transcription with Mac status |
| Ask unavailable/pending/failed | Preserve history/question and relevant retry | Disappearing conversation or fake answer |
| App error | Safe recovery, optional diagnostics | Raw stack trace as the main product screen |

Routine “Imported,” “Transcript ready,” “Synced to Mac,” and “On this phone” labels do not consume dedicated success panels. A genuine error or processing constraint is not filler and must not be hidden.

## UI-11 — Adaptive layouts and keyboard

Requirement: RQ-017.

Layout is based on usable logical width after safe areas, fold occlusion and font scaling—not guessed physical dimensions for “Fold 8 Ultra.” The target device is the user's Fold 8.

- Compact: bottom navigation, one content pane.
- Medium: rail only when a usable content column remains; otherwise retain compact navigation.
- Wide Library: list/detail split only when each pane retains enough width after the rail/gap. Proposed minimums: list 280, reader 360 logical points; prefer one pane below the combined requirement. These replace blind dependence on a device name or an arbitrary 760-point split threshold.
- Reading/Ask column maximum target: about 680 points. Wider space may support source preview later; do not add an empty inspector solely to occupy it.
- Settings/Agent forms stay bounded, normally single-column. Do not spread a few controls across the width of a 13-inch iPad.
- Preserve component/task identity on resize. Fold occlusion must not cover controls; tabletop-specific split is deferred unless independently specified and tested.
- Test phone landscape, floating/split tablet keyboard, split-window resizing and enlarged text. Safe-area plus keyboard offsets must not be applied twice.

## UI-12 — Accessibility and motion

Requirement: RQ-018.

- At least 48-point interactive targets in the proposed shared system, even where icon graphics are smaller.
- Screen reader labels identify action and object; selected/saved/disabled states are exposed. Headings/tabs have appropriate semantics. Hidden duplicated collapsing headers must not be read twice.
- Playback slider supports accessible increment/decrement and announces value meaningfully. Transcript source controls announce timestamp; bookmark controls announce Add/Remove highlight.
- Body text scales without clipping; layouts collapse or scroll instead of shrinking content to illegibility. Validate the largest supported accessibility text configuration and document any unavoidable limitation.
- Confirm contrast against every gradient region and surface. Active passage, category selection and errors use non-color cues.
- Respect reduced motion. Collapsing and auto-follow transitions must not produce large jumps, flicker or focus loss.
- Sheet focus enters the form, remains within the active modal where appropriate, and returns to its trigger on close. Keyboard-only tablet navigation receives visible focus.

## UI-13 — Required design/implementation review set

Requirement: RQ-024.

Review one coherent connected prototype/build, not unrelated screens selected from different design versions. Use synthetic content only in isolated design/test fixtures.

| Group | Required views |
|---|---|
| Library | Populated, completely empty, empty category, processing/failure row, long title |
| Recording | Summary, expanded/collapsed Transcript, playing/paused/source-selected, Highlights populated/empty, unavailable/preparing/error player |
| Actions | Recording menu, edit title/category/suggestions, keyboard, unsaved discard, OS share handoff |
| Ask/Search | No eligible content, answered with multiple sources, typing follow-up, pending/error, global/scoped results, zero results, return from citation |
| Agents | Empty/list, new/edit, keyboard/validation/discard/delete |
| Devices | Disconnected/scanning/results, access-required, connected/list, importing, failed/recovery |
| Settings | Appearance with all four approved gradients and neutral themes, language, Advanced |
| Platforms | Compact phone, phone landscape, 13-inch iPad portrait/landscape and split window; actual Fold acceptance when Android native support is in scope |

Compare the same recording flow across themes, rather than showing a different screen for each palette. Visual approval must include controls and content together: header, reader, player and navigation are one composition.

## Reference provenance

Prior Mobbin review inspected [Otter conversations](https://mobbin.com/flows/64b1d5fb-d76e-4403-8ff3-40e897f8d7e6?tab=screens), [source/transcript navigation](https://mobbin.com/flows/182901dd-d7b7-4d93-8a9d-f1f93e5190bb?tab=screens), [global AI chat](https://mobbin.com/flows/e4615cf6-34f1-4733-abc9-463c5c9d95bb?tab=screens), [chat with keyboard](https://mobbin.com/flows/2e6b5103-8126-4bf7-85a7-b765616a0bab?tab=screens), and [search](https://mobbin.com/flows/f414753f-1de2-454e-9436-05c4c415171b?tab=screens).

Those references inform density, source context and composition. They do not override Sarvathra's palettes, navigation requirements, supported functionality or accessibility. Captures show differing Otter designs; do not combine incompatible variants into another patchwork. No new Mobbin inspection or screen approval is claimed by creating this specification.

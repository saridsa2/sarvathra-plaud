> Historical prototypes: these are design explorations, not the current application. Generate the ignored licensed icons with the root `scripts/prepare-icons.py` before viewing them.

# Sarvathra design prototype

## Category filters and Ask revision (7)

The Library now has horizontally scrollable category filters with Font Awesome icons. Settings → Categories supports creating and editing a category name and description; descriptions define which transcripts the classification agent should include or exclude. The proposed automatic classification runs after transcription. These preview edits do not classify actual recordings or call a backend.

New categories immediately appear in the Library filters. Duplicate names and the reserved All label are rejected; empty filters show a relevant empty state. Ask places its welcome title beside the brand icon on phone and iPad. This revision preserves the approved palette treatment.

Verified in Safari: Personal returns one matching fixture, creating Learning saves its description and adds its filter, and Learning shows an empty state. Visually checked Library and Ask on phone and Ask on iPad. JavaScript syntax passed. All edits are in-memory preview fixtures, reset on reload; the installed app is unchanged.

## Current review: recordings and skills (revision 6)

Open [the recording preview](http://127.0.0.1:8451/?state=recording&v=6), [Skills settings](http://127.0.0.1:8451/?state=skills&v=6), or [the iPad layout](http://127.0.0.1:8451/?state=recording&size=tablet&v=6).

This proposed direction replaces the Agents destination with **Settings → Skills**. Library, Ask, and Devices form the main navigation; Ask stays centered. Each recording's Summary contains expandable skill outputs and timestamp citations that open the supporting transcript. Skills have a name, instructions, and an enabled switch. There is no separate recent-results feed, workflow canvas, recording picker, or Run control.

`index.html`, `skills-review.css`, and `skills-review.js` implement this isolated prototype. The former Agents review is preserved at `agents-review-v5.html`. The historical sections below describe earlier revisions and do not override this proposal.

All recordings and results are fictional. Edits and switches affect only in-memory preview state. Playback, AI answers, retries, and the displayed keyboard are illustrative; no production requests are made. The installed mobile application and backend are unchanged by this design review.

Validation: JavaScript syntax passed. Safari visual review covered the India phone recording, Skills list and keyboard-open editor, plus the Sunlit iPad recording layout. Timestamp navigation opened the corresponding transcript and updated the displayed player position; the enabled switch changed state; Escape dismissed the editor. Native keyboard and audio behavior require implementation testing later.

Local UI design work for the private audio companion. This is a separate design repository; it does not replace the working SwiftUI recorder client or the Mac transcription experiments.

## Current Ask review (4 December, revision 02)

The main URL `http://127.0.0.1:8451/` now opens the revised Ask design. This is a design-only review; no mobile source or installed build changes are made by this prototype. Use the left controls for conversation, new chat, keyboard, recording sources and retry states; switch between four supplied themes and phone/iPad views. The state board is `http://127.0.0.1:8451/?view=board`.

`review.js`, `review.css`, `review-icons.js` and `review-brand.js` contain the current design. Chat surfaces use opaque colours blended from the active palette, including the composer, questions and sources. Search is absent. Connectors are backend-owned; this preview does not authorize or execute provider requests. All response text and recording sources are fictional. Keyboard controls illustrate layout and are not a native keyboard test.

The old entry point is preserved as `previous.html`. The responsive and library-card explorations below are historical; their Search/Record controls and translucent navigation are superseded. They are retained for reference, not implementation guidance.

## Preview

```sh
python3 -m http.server 8451 --bind 127.0.0.1
```

Open `http://127.0.0.1:8451`. The prototype uses fictional content and simulated interactions. It does not start a physical recording, connect to a recorder, transcribe audio or execute agents.

### Foldable and 13-inch iPad exploration

The separate [adaptive preview](http://127.0.0.1:8451/responsive/) preserves the
five destinations and adapts the dock, rail, library/detail panes and forms to
available window width. The [review board](http://127.0.0.1:8451/responsive/board.html)
compares cover, unfolded, split-window and iPad portrait/landscape layouts.
Use the preview controls to resize, fold/unfold, simulate a keyboard or select a
palette. See [implementation handoff](responsive/HANDOFF.md) and
[independent QA](responsive/QA.md). These are design prototypes; the native
fold/posture and iPad adaptations have not been shipped to the mobile app.

## Resources

- `DESIGN_BRIEF.md`: product scope, Mobbin references, native implementation boundary and acceptance criteria. Its original remote-delivery instructions are superseded by this local prototype because the old Claude Design connector reports the project has migrated and refuses writes.
- `icons.js`: selected Font Awesome Pro Regular vector paths from the user's installed licensed package. Keep licensing in mind when distributing the prototype; no registry credentials are included.
- `assets/acoustic-ring.webp`: original Fal-generated artwork, 1024 × 1024 WebP, visually inspected. It depicts layered ivory acoustic ribbons with warm metallic edges on graphite. Optional cover treatment, not a picture of the Plaud hardware.

The intended implementation is React Native for app UI, with native Swift/Kotlin handling BLE, encryption, protected storage and audio. Charts and waveform data should use actual session measurements in production. Chartkit Pro assets have not been supplied or integrated.

## Design provenance

Claude Code was asked to author the local HTML/CSS/JS prototype after the remote Design project became uneditable. Codex supplied the brief and licensed icon subset, generated the artwork through Fal, and performs browser QA and corrections. This local delivery is not a completed native app migration.

Artwork source: https://v3b.fal.media/files/b/0ab4f522/JmmJq0Og1-7IDvM-9zaob_bLwEgAnP.webp

Fal model: `google/nano-banana-2.1`, one 1K square generation. Keep private recording and account data out of this repository.

## Color themes

Choose a palette in the review sidebar or the app’s Settings. Selection persists in this browser; India Sunrise is the default for a fresh preview. The screen grid follows the selected palette, with one original dark comparison frame.

| Theme | Gradient stops (0%, 33%, 67%, 100%) |
| --- | --- |
| India Sunrise | `#72C3F1`, `#8CD0F1`, `#BCD9EA`, `#FEE7C9` |
| Italy Midday | `#7084D7`, `#8291DA`, `#A59EDC`, `#FDC192` |
| Sunlit | `#F0FCDE`, `#D6FCE3`, `#A7EECB`, `#95EDD8` |
| Coral Reef | `#48EEFD`, `#35E7FD`, `#14C1EF`, `#15BAF1` |

These user-supplied references supersede the initial brief’s gradient restriction. Each uses a vertical gradient, navy text and controls, and solid pale surfaces for sheets and navigation. Original Light and Original Dark remain available. Photography from the references is not included.

## Interaction behavior

- Navigation uses an inset translucent dock. Pointer hover adds a subtle tint; touch feedback appears only while pressed.
- Library, conversation, agents and device headings collapse to a pinned title as content scrolls. Conversation tabs remain below the compact header. Tap the compact title to return to the top.
- On narrow screens, text entry hides navigation and shows a Done control. The layout follows `VisualViewport` height; forms scroll above the keyboard, and search moves up to leave room for results.
- Keyboard layouts were checked with resized mobile browser viewports for search, title, Mac address and draft editing. Physical iOS/Android keyboard behavior still needs device verification during native implementation.

## Typography and mobile foundation

Geist and Geist Mono are bundled locally in `assets/fonts/`, from Vercel's `geist` package version 1.9.2; the SIL Open Font License is included. UI text uses Geist, and technical labels use Geist Mono. This supersedes the original Helvetica direction.

The React Native foundation is the separate `../sarvathra-mobile` repository, generated with Infinite Red Ignite 11.5.0. Its font families and palette tokens match this preview.

## Corner treatments

Use 16px for the navigation dock, 10px for its tab highlights, 12px for sheet corners, and 6px for row hover states and the transcript follow action. Circular media controls stay circular. The mobile theme exposes the same values through `theme.radius`.

Mobbin references: [Evernote navigation](https://mobbin.com/screens/c5fa25d2-4859-4c6f-9d5b-115774c244e6) for restrained row and navigation framing, and [Fabric sheet](https://mobbin.com/screens/7123c0a7-4c1b-45f4-a107-b8cd400833c0) for separating the sheet container from flat action rows. The pixel values above are Sarvathra’s choices, not measurements of those references.

### Continuous corners

The preview uses `corner-shape: superellipse(1.5)` on rectangular surfaces. This profile (exponent 2^1.5, approximately 2.83) has zero curvature where the corner meets a straight edge (G2 continuity), unlike a circular arc. Radius tokens stay unchanged. Borders, shadows and clipping use the browser’s corner geometry. Circular media controls and indicators retain circular outlines. Browsers without `corner-shape` support fall back to the existing rounded rectangles.

The Ignite foundation’s `cornerStyle()` helper applies iOS `borderCurve: "continuous"` to its Button, Card and TextField components. This is Apple’s native continuous profile, not a pixel-identical implementation of the CSS superellipse. Android currently uses the native circular fallback; a shared custom path renderer is needed for matching continuous corners there.

References: [CSS superellipse](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/superellipse), [React Native borderCurve](https://reactnative.dev/docs/view-style-props#bordercurve).

## Agents review — 5 December

Open `http://127.0.0.1:8451/?state=agents` for the updated Agents direction, inspired by [affectUI Agent / Agents](https://www.affectui.com/screens/agents). Original composition using existing licensed Font Awesome icons and local Geist fonts; no affectUI Pro source was downloaded.

- Compact theme-derived cards show agent identity, instructions, actions, latest status, and Run.
- One column on phones; two columns when the available content width exceeds 600px.
- Open a card for workflow details; review a proposed Notion page in a sheet. The recording picker from the earlier draft has been removed.
- All agents, runs and recording content here are design fixtures. Buttons do not execute backend actions. New/edit screens are illustrative; the working native workflow editor is unchanged.
- Safari visual review covered phone cards, tablet cards with Sunlit, detail navigation, review dialog, and Escape dismissal. JavaScript syntax checks passed. This pass does not modify the installed mobile app.

### Palette and visual workflow revision

`/?state=agents&v=3` opens the revised phone list; `/?state=agents&size=tablet&v=3` opens the iPad workspace. Cards, icon tiles, buttons, sheets, and the instruction composer now blend only the active palette stops. Icons and titles share a row. Versioned asset URLs prevent cached earlier cards appearing after a reload.

The iPad preview keeps a compact agent list beside a selectable workflow canvas. Curved connections show the ordered recording, generation, approval, and destination steps. Selecting a node changes the inspector; Generate exposes an editable instruction composer. New/edit agent forms and instruction saves update only in-memory preview fixtures. No AI generation, drag-to-connect graph editing, or backend writes are implied. Phones open the workflow separately.

References visually inspected: [Agents](https://www.affectui.com/screens/agents), [Skills](https://www.affectui.com/screens/agent-skills), [Chat Composer](https://www.affectui.com/components/chat-composer), and [Workflow Builder](https://www.affectui.com/screens/workflow-builder). This remains an original preview composition, not an installation of the Pro components.

Revision validation: Safari visual inspection covered India and Italy iPad workspaces, Sunlit and Coral Reef phone cards, and theme-derived CTA surfaces. Workflow node selection switched the inspector; the approval sheet opened and dismissed with Escape. The New agent form accepted a name and instructions and opened the new preview-only agent. JavaScript syntax checks passed.

### iPad navigation correction

Revision 4 (`/?state=agents&size=tablet&v=4`) introduced the following navigation change. This supersedes the split list/canvas direction above: agents appear as cards with latest recording, run time, and status. Tapping a card opens a dedicated full-width workflow with Back navigation. The directory is not retained alongside the workflow. The recording picker in this revision is superseded by the library-wide scope below. Verified in Safari: card-body navigation, full workflow visibility, Back, and the Run picker. Preview only; no installed-app changes.

### All-recordings scope correction

The current preview is `/?state=agents&size=tablet&v=5` (or omit `size=tablet` for phone). Every agent operates across the recording library. Cards show **All recordings**, latest run time, and status. The full-width workflow begins with **All recordings**; Run goes directly to Activity without a recording picker and disables repeat runs while Running.

Safari verification covered card-to-workflow navigation, full canvas visibility, the library input, and Run opening Activity with **All recordings / Running**. JavaScript syntax checks passed. Runs are simulated and make no backend request. Product, functional, UI, and workflow specifications record this requirement; the deployed single-recording run contract still needs migration.

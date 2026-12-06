# Sarvathra Mobile Design Principles

This document records the visual and interaction decisions developed for Sarvathra on iOS and Android. It is the reference for extending the current recording companion without repeating earlier design regressions.

**Baseline:** the React Native companion app, reviewed on 6 December 2026. Values described as *current implementation* come from its source. Rules and review criteria describe the intended experience; they are not claims that every device, accessibility setting, or interaction has been verified.

## 1. Product character and scope

Sarvathra should feel calm, personal, and useful. Its identity comes from a softly colored environment, confident typography, and precise controls. Content should carry the screen; decoration should not compete with it.

The current app has three primary destinations: **Library, Ask, and Devices**. Ask works across recordings. Categories organize the library. Skills perform configured work after recording processing, with results attached to the relevant recording.

The separate personal-agent-builder concept is not the navigation model for this app. Do not reintroduce a workflow canvas, connector dashboard, or a permanent Agents tab simply because underlying code supports related concepts.

Our core principles are:

- **Content first:** recordings, answers, and transcripts deserve more space than status labels.
- **One coherent surface:** headers, navigation, and playback should belong to the same themed screen.
- **Progressive disclosure:** expose technical details when needed to resolve a problem, not as permanent screen furniture.
- **Native interaction quality:** typing, scrolling, seeking, folding, and navigating must work predictably.
- **Shared identity, adaptive composition:** iPhone, Android cover screens, unfolded phones, and iPads use the same system with layouts suited to their available space.

## 2. Color and theme system

### Approved reference palettes

The four palettes came from the supplied landscape and underwater references. Their colors establish direction; the app deliberately softens them for reading.

| Theme | Top · 0% | 33% | 67% | Bottom · 100% |
| --- | --- | --- | --- | --- |
| India Sunrise | `#72C3F1` | `#8CD0F1` | `#BCD9EA` | `#FEE7C9` |
| Italy Midday | `#7084D7` | `#8291DA` | `#A59EDC` | `#FDC192` |
| Sunlit | `#F0FCDE` | `#D6FCE3` | `#A7EECB` | `#95EDD8` |
| Coral Reef | `#48EEFD` | `#35E7FD` | `#14C1EF` | `#15BAF1` |

India Sunrise is the default. Original Light and Original Dark provide neutral alternatives.

### Use a softened gradient, not saturated full-screen color

The current canvas blends each reference stop with paper `#FAFAF7`. Theme contributions are **26%, 32%, 50%, and 72%**, respectively, from top to bottom. Stops remain at `0`, `0.33`, `0.67`, and `1` on a vertical gradient.

The blend is an opaque RGB interpolation, not a translucent overlay:

```text
channel = round(paper × (1 − themeAmount) + reference × themeAmount)
```

This keeps the upper reading area quiet while retaining the warmer or richer color toward the bottom. Do not substitute the raw reference stops directly into every screen background.

### Semantic color roles

| Role | Colored themes / light | Original Dark |
| --- | --- | --- |
| Primary ink | `#101B35` | `#F2EEE6` |
| Secondary ink | `#34455D`; Italy uses `#101B35` | `#B9B3A8` |
| Hairline | `#101B3526` | `#FFFFFF24` |
| Press / hover wash | `#101B3510` | `#FFFFFF12` |
| Selected wash | `#101B3519` | `#FFFFFF21` |
| Neutral canvas | Light: `#F4F1EA` | `#141413` |

For colored themes, the general surface uses the third reference stop at 22% strength, the chat composer uses that stop at 34%, and the user-message bubble uses the second stop at 25%. All blend against the same paper color.

Use the semantic roles from `colorsFor`; do not scatter palette hex values across components. The older Ignite color file and historical prototype surfaces are not the authority for the current companion UI.

### Surface continuity

- A sticky header must match the gradient at its actual screen position. Restarting a gradient inside the header creates the “patched-on” strip we rejected.
- Playback controls should share the surrounding canvas, with separation supplied by spacing or a hairline.
- The composer must inherit the selected theme. An unrelated white panel breaks the composition.
- The navigation background is visually integrated with the canvas. Current code uses transparency over the parent gradient, **without blur or a frosted-glass effect**.
- Avoid large shadows, arbitrary cream panels, and saturated colored blocks behind ordinary text.

## 3. Typography and hierarchy

Use locally bundled **Geist** for interface text and **Geist Mono** for timestamps and technical values. Fonts must not depend on a network download. Available Geist weights include Light, Regular, Medium, SemiBold, and Bold; use weight intentionally rather than making every label bold.

Current reference sizes are React Native logical units:

| Element | Size / treatment |
| --- | --- |
| Main screen title | 28, SemiBold |
| Header title with a back action | 22, SemiBold |
| Collapsed header | 17, SemiBold, one line |
| Ask header | 24, SemiBold |
| Recording row title | 17, SemiBold; 22 line height; up to two lines |
| Body and input text | 16, Regular; generous line height |
| Secondary metadata | Typically 12–13 |
| Navigation label | 11; selected SemiBold |
| Eyebrow | 10, Medium, uppercase with restrained tracking |
| Sheet title | 22, Medium |

The shared text primitive defaults to 16 with a 1.4 line-height multiplier. Ask answers use more generous spacing for sustained reading.

### Titles are labels, not summaries

Prefer short, recognizable noun phrases. As an editorial target, aim for roughly three to six words when that preserves meaning: **“Connector policy”** is easier to scan than **“Clarification on Connector Policy.”** This is a writing guideline, not a claim about a universal code-enforced word limit.

Do not enlarge a long title until it dominates the screen. Allow sensible wrapping, preserve body readability, and put the explanation in the summary. Do not repeat the summary beneath the same title in the library.

Respect font scaling. When text becomes larger, adapt the layout before reducing its size to force a fit.

## 4. Icons and the brand mark

Use **Font Awesome Pro** icons through the shared `Glyph` component. Keep stroke character and optical weight consistent. Most interface icons use the regular family; selected solid assets are explicit choices in the icon manifest.

The Sarvathra **S** is a separate transparent vector brand mark. Render it in full-strength semantic ink. It should remain recognizable in the center navigation position, including when Ask is not selected. Do not put an image background behind it or lower its opacity until it looks washed out.

| Purpose | Current icon convention |
| --- | --- |
| Library | `faLayerGroup` |
| Devices | `faLink` |
| Settings | `faGear` |
| Back | `faChevronLeft` |
| More actions | `faEllipsis` |
| New chat | `faPenToSquare` |
| Send | `faPaperPlaneTop` |
| Work / Personal / Health / Ideas | Briefcase / User / Heart / Lightbulb |

Use actual icons, never ASCII bullets, emoji, or text characters masquerading as controls. Category icons must come from the same system as navigation icons.

Icon-only actions require accessible labels and generous hit areas. The shared icon button is 48 × 48; the chat send control is 44 × 44. Visual glyphs can remain smaller than their touch targets.

Font Awesome Pro geometry is a licensed asset. The public source keeps its manifest and generation script; contributors supply their own licensed files. Do not replace missing licensed assets with inconsistent ad hoc symbols.

## 5. Geometry, spacing, and continuous curves

Use curves selectively. A calm interface does not require every region to become a rounded card.

Prominent shaped surfaces use `ContinuousSurface`, whose SVG outline is produced by `continuousRect`. Its cubic corners meet the straight edges with continuous curvature—the intended **G2** treatment. This is different from applying an ordinary circular `borderRadius`.

Current examples include:

- Chat composer: radius 20.
- User message: radius 16.
- Send control: radius 12.
- Category pill: requested radius 24, clamped to the available geometry.

Small row feedback and navigation feedback use much tighter shapes. Avoid the oversized pill containers and heavily rounded dock from earlier versions.

**Implementation boundary:** not every rounded element currently uses the SVG treatment. The shared `curve` helper uses native continuous corners where supported, with platform fallbacks. Ordinary Android rounding should not be described as guaranteed G2. The SVG surface draws a background and border; it is not a universal child-content clipping mask.

Use spacing to express grouping: closer within a control, more space between sections. Common current anchors include 16–20 horizontal screen padding, 16 vertical recording-row padding, and 32 between major content columns. Keep reading columns bounded rather than stretching text edge to edge on a tablet.

## 6. Bottom navigation and tablet rail

### Phone navigation

The bottom navigation contains **Library — Ask — Devices**, with Ask in the center. Settings is a contextual header action. Recording is not a primary tab in the current scope.

The navigation is part of the screen, not a floating translucent capsule. Avoid a detached rounded outline, broad shadow, glass blur, or large selected tile. Selection is expressed through ink, label weight, and a short underline.

Current measurements:

- Three equally distributed targets.
- Item minimum height 64; minimum width 44.
- Standard glyph 22; brand mark 28.
- Label 11, separated from the icon by a small gap.
- Selected underline 16 × 2.
- Press and hover feedback use a subtle theme wash.

Measure the occupied navigation height and reserve it in scrollable content. Never let the last transcript line or button disappear beneath the navigation.

Selecting Library returns to the library view rather than unexpectedly reopening a previously visited recording detail. Preserve useful data and draft state without confusing destination navigation with navigation history.

### Larger-window rail

At suitable widths, navigation moves to an **88-unit left rail**. Its background must remain visually continuous with the screen, avoiding the abrupt cream slab rejected in earlier previews. Settings sits toward the bottom of the rail.

The rail does not justify adding extra destinations. Maintain the same information architecture across platforms.

## 7. Headers and scrolling

Use a horizontal structure:

```text
[ Back ]  Concise title                         [ Icon action ]
```

Back, title, and the primary contextual action must align as one header. CTAs in this row are icon-only, with accessible names. Keep long text buttons out of compact headers.

Scrolling collapses the larger heading into a compact title while content continues underneath. Preserve contextual tabs where needed. The collapsed header must not look like a differently colored rectangle pasted over the screen.

Use the same gradient coordinates for the header and canvas. Keep only the active header accessible, so expanded and collapsed versions do not create duplicate screen-reader targets. In the shared implementation, tapping the collapsed title returns to the top.

## 8. Responsive behavior: phones, Fold, and iPad

Layout decisions use **available window space**, safe-area insets, font scale, and fold geometry—not the device name or screenshot dimensions. A Galaxy Fold cover screen should behave like a narrow phone. An unfolded device may use a rail or split layout if its usable space permits it.

Current layout thresholds are:

| Condition | Behavior |
| --- | --- |
| Effective width below 600 | Bottom navigation; compact composition |
| Effective width at least 600 | Left navigation rail |
| Effective width at least 760 | Split layout available |
| Effective width at least 1200 | Wide-layout flag |
| Usable height below 520 | Short-window flag |

Effective width is `width / max(1, min(fontScale, 1.8))`. The split library pane is bounded between 300 and 380 units. Individual content columns also evaluate their own pane width; the shared column component switches at `paneWidth / fontScale >= 740`.

Most reading pages cap content around 680 units; Ask uses 674. More screen area should improve context and navigation, not create excessively long lines. Ask can disclose sources alongside the conversation when its width permits; otherwise sources appear in a sheet.

For iPad 13-inch layouts, test portrait, landscape, and narrowed multitasking windows. Do not force three columns or treat the iPad as an enlarged phone screenshot.

For foldables, avoid placing controls across an occluding or separating hinge. Current window geometry can select the larger usable side of a separating fold; it does not promise a dual-pane layout spanning every posture. Flat, non-separating folds do not automatically divide the UI.

Keep component hosts stable during resize and rotation. A fold transition must not clear an Ask draft, restart audio, or remount the active screen unnecessarily.

## 9. Keyboard and chat composition

Keyboard behavior is part of the design, not a later implementation detail.

- Tapping the composer must focus a real editable input and open the keyboard.
- Lift the composer above the keyboard and preserve a useful reading area.
- Hide phone bottom navigation while typing; the tablet rail may remain.
- Keep the input and send action reachable with safe areas applied.
- Preserve the draft during navigation and window changes.
- Let the reader dismiss the keyboard by interacting naturally with the scroll view.

The current Ask screen uses keyboard avoidance with iOS padding and Android height behavior. The multiline input is 16-unit type, grows within a bounded 38–120 height range, and accepts up to 2,000 characters.

The composer is a theme-colored continuous surface with a restrained border. “Your recordings” communicates the current source scope. It must not become a collection of backend settings or connector buttons.

Use the chosen paper-plane icon for send. New chat is a separate action that actually starts a fresh conversation, rather than only reopening the same keyboard.

Assistant answers sit directly on the canvas; user messages use a subtle themed bubble. Citations link to real source recordings and timestamps. Source lists are disclosed when useful instead of permanently occupying the conversation.

Follow new chat output when the reader is near the bottom. Respect deliberate upward scrolling; do not continually pull the reader away from an earlier answer.

## 10. Screen-specific principles

### Library and categories

Use compact recording rows with a clear title, useful date/duration metadata, and category pills. The current `RecordingCard` is visually a row with restrained separation, not a raised white dashboard card.

Category filters belong near the top of Library. Categories are defined in Settings; their descriptions tell classification how to map a transcript. Do not invent arbitrary generated tags that bypass the defined category model.

Use icon-and-label pills. Interactive category controls need a full touch target; decorative metadata pills can be smaller. Show unfamiliar or absent classification honestly as Uncategorized.

Standalone search was deliberately removed. Ask is the current cross-recording retrieval entry point. Do not restore an oversized search field without reconsidering the product decision.

### Recording detail and playback

Keep the concise header, duration/category metadata, and Summary / Transcript / Highlights tabs legible without pushing the actual content far down the screen.

Playback belongs to the page. Use a compact play/pause action, seek control, and elapsed/total timestamps. Avoid a contrasting boxed player that appears bolted on.

Highlight the transcript segment corresponding to playback. Following the transcript is the default. Manual transcript scrolling used for seeking must be distinguished from playback-driven scrolling so the two behaviors do not form a feedback loop. Explicit segment selection should seek to the corresponding time.

Do not repeat Imported, Transcript ready, and Synced to Mac as a permanent stack of statuses. Keep only information that helps the user decide what to do next.

### Ask

The empty-state brand mark and introductory title belong in a coherent horizontal group where space permits. Suggested questions should be few, relevant, and easy to tap. Avoid decorative filler paragraphs.

Answers should be readable, grounded in recordings, and navigable through citations. Pending, failed, and retry states must explain the actual state without exposing orchestration terminology.

### Devices

Call the screen **Devices**, not Signal Path. Show recognizable devices, battery information when available, and truthful connection/import state. A connected device must not continue presenting Connect as its primary action.

Keep multiple owned devices discoverable and selectable. Import progress, pause/resume, and completion deserve clear feedback. Put raw BLE diagnostics, credential details, and service configuration behind explicit secondary actions.

### Settings and skills

Settings should contain meaningful preferences and management tasks: themes, categories, and applicable skill configuration. Do not use it as a dumping ground for implementation details such as model-host names or redundant recorder-access controls.

In this app, skills are configured instructions applied after processing. Keep management compact and results connected to recordings. Do not recreate the rejected agents dashboard through a different label.

## 11. Language, states, and accessibility

Write short, concrete labels. Prefer **Devices**, **Import**, **Retry**, and **New chat** over architecture vocabulary. Show progress when work is occurring, a useful recovery action on failure, and a meaningful empty state when content is absent.

Never ship fictional recordings as if they were the user's data. Demonstration content belongs in isolated previews or fixtures.

Accessibility review must include:

- Named icon actions and selected-state semantics for navigation and tabs.
- At least 44-unit interactive targets where practical.
- Text scaling, wrapping, and narrow-window behavior.
- Contrast at every relevant gradient position, including muted text and disabled controls.
- State communicated with text or shape as well as color.
- Predictable focus order, keyboard access where applicable, and no duplicated collapsed-header content.
- Motion that explains a transition, respects reduced-motion preferences, and does not obstruct interaction.

These are acceptance criteria, not a certification of the current app. In particular, continuous-corner coverage, contrast across all combinations, and device-specific keyboard behavior require ongoing verification.

## 12. Review checklist and regression guardrails

Before approving a screen, inspect it with real content in all six themes, on a narrow phone, a Fold cover display, an unfolded window, and an iPad-sized window. Include large text, keyboard open, long titles, empty data, loading, errors, and active playback where applicable.

Reject changes that introduce:

- A floating glass dock, oversized selected navigation tile, or a return to five primary tabs.
- Unrelated white cards or a solid sidebar that cuts across the theme.
- Giant recording headlines, repeated summaries, or redundant success statuses.
- ASCII icons, washed-out branding, or mismatched category symbols.
- A new standalone search field without an explicit product decision.
- Device-model-specific sizing instead of available-window adaptation.
- A composer hidden by the keyboard or content hidden under the player/navigation.
- Backend terminology in ordinary user flows.
- A claim of G2 geometry based solely on a circular border radius.

Use working previews to judge the design. Static screenshots cannot establish whether keyboard focus, scroll following, navigation resets, or fold transitions behave correctly.

## 13. Implementation references

Paths below are the current source of truth; historical browser prototypes explain earlier exploration, not final behavior.

| Concern | Source |
| --- | --- |
| Reference palettes | [palettes.ts](../../sarvathra-mobile/app/theme/palettes.ts) |
| Active theme derivation | [state.tsx — colorsFor](../../sarvathra-mobile/app/features/companion/state.tsx) |
| Fonts | [typography.ts](../../sarvathra-mobile/app/theme/typography.ts) |
| Shared text, headers, actions | [ui.tsx](../../sarvathra-mobile/app/features/companion/ui.tsx) |
| Navigation and screen hosts | [CompanionScreen.tsx](../../sarvathra-mobile/app/features/companion/CompanionScreen.tsx) |
| Responsive thresholds | [layout.tsx](../../sarvathra-mobile/app/features/companion/layout.tsx) |
| Fold handling | [windowGeometry.ts](../../sarvathra-mobile/app/features/companion/windowGeometry.ts) |
| Continuous geometry | [continuousShape.ts](../../sarvathra-mobile/app/features/companion/continuousShape.ts), [ContinuousSurface.tsx](../../sarvathra-mobile/app/features/companion/ContinuousSurface.tsx) |
| Brand and licensed icon inventory | [BrandMark.tsx](../../sarvathra-mobile/app/features/companion/BrandMark.tsx), [icon-manifest.json](../../scripts/icon-manifest.json) |
| Recording rows and categories | [RecordingCard.tsx](../../sarvathra-mobile/app/features/companion/RecordingCard.tsx), [CategoryPill.tsx](../../sarvathra-mobile/app/features/companion/CategoryPill.tsx) |
| Chat and keyboard behavior | [Ask.tsx](../../sarvathra-mobile/app/features/companion/Ask.tsx) |
| Detail and playback behavior | [Conversation.tsx](../../sarvathra-mobile/app/features/companion/Conversation.tsx), [transcriptPlayback.ts](../../sarvathra-mobile/app/features/companion/transcriptPlayback.ts) |

Update this document alongside deliberate design changes. When code and an intended rule diverge, identify the gap rather than silently treating an incidental implementation as the new design principle.

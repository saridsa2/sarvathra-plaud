# Sarvathra adaptive layout: handoff

A design exploration for foldables and tablets, for approval. It does not replace the shipped iPhone UI and changes nothing in the native, mobile or backend repositories. The original prototype files one level up are untouched.

## Preview

From the `sarvathra-design` folder:

```sh
python3 -m http.server 8451 --bind 127.0.0.1
```

- Interactive preview: `http://127.0.0.1:8451/responsive/`
- Review board (eighteen live frames at half scale): `http://127.0.0.1:8451/responsive/board.html`
- Chrome-less app for device or automated checks: add `?bare=1`. Optional parameters: `sel` (`c0`–`c5` or `none`), `stack=detail`, `tab` (`summary`, `transcript`, `highlights`), `dest` (`library`, `agents`, `record`, `devices`, `settings`), `ag` (`a1`–`a3`, opens a proposal), `rec` (elapsed seconds on Record), `recorder=off`, `theme`, `mac` (`awake`, `asleep`, `unset`), `lib` (`sample`, `one`, `empty`), `insp` (`0`, `1`), `hinge=1`, `kb=1`, `pos` (seconds), `q`, `tq`, `filter`, `edit=tags`, `sheet` (`mac`, `details`), `hold=0`.

No build step and no network requests. Fonts and icons load from `../assets/fonts` and `../icons.js`.

| File | Purpose |
| --- | --- |
| `index.html` | Preview harness and app mount |
| `styles.css` | Reused tokens, harness, adaptive layout |
| `app.js` | Sample data, state, rendering, simulated processing and sync |
| `board.html` | Side-by-side review board |
| `HANDOFF.md` | This document |

The preview bar sits outside the product UI. It sets the window size, a hinge guide, a keyboard placeholder, library and Mac states, simulated processing (hold, run, fail next step) and the theme. The theme is also in the app's Settings.

## Product scope shown

Plaud or import puts audio on the phone. The user opens saved audio and taps **Transcribe audio**. Progress has three steps: upload, transcribe, then title, tags and summary. A failed step keeps what finished and offers **Resume upload** or **Try again**. The transcript becomes readable before the title, tags and summary arrive. One to three suggested titles can be picked or replaced; tags can be added and removed. Processing and Mac sync are always two separate statuses. Mac sync waits while the Mac is asleep.

The five primary destinations of the existing app are kept: Library, Agents, Record, Devices, Settings.

- **Agents** shows the existing proposal review flow (review, edit, save, dismiss, restore, open the source line) plus a short read-only configuration list. Agents are intended to run on the phone. The screen is marked Preview and nothing is sent or carried out.
- **Record** is a saved-audio recording screen with a simulated clock and level meter, mark, pause (still labelled proposed) and stop. Stop opens Save, Keep recording or Discard. A saved recording lands in the library as "Not transcribed". There is no live transcript, no realtime integration and no microphone access.
- **Devices** shows three separate roles in one path: recorder connection, transcription availability, and the Mac that keeps knowledge notes. The Mac sync list (waiting, on your Mac) is a section of this screen, and the library's Mac status opens it. Mac sync is not a primary tab.

Left out on purpose: live captions and realtime transcription, executed agent actions, speaker names (no diarization), export. Infrastructure names appear only in Settings.

"Related notes on your Mac" in the inspector is a proposed use of the context the Mac knowledge service can return. It is sample data and needs a product decision before build.

## Window classes

Layout follows the width available to the app window, never the device model. `app.js` measures the window with a `ResizeObserver` and sets `data-wc`; CSS keys off that attribute.

| Class | Available width | Navigation | Panes | Details |
| --- | --- | --- | --- | --- |
| compact | under 600 | Bottom dock, five tabs | One: library, then recording pushed on top | Bottom sheet |
| medium | 600–759 | Left rail | One, with a Back control | Side sheet over the pane |
| expanded | 760–1199 | Left rail | Library and recording side by side | Side sheet over the recording |
| wide | 1200 and up | Left rail | Library and recording side by side | Docked inspector, 300 wide, toggled |

A separate height flag, `data-hc="short"`, applies under 520 of height (landscape cover screen, or a keyboard covering much of the window). Large titles shrink, the count line hides and the dock tightens.

The target is Galaxy Z Fold 8, not Fold 8 Ultra. Samsung lists a 1248 × 1972 cover panel and 2448 × 1848 main panel: a much shorter cover and a landscape unfolded canvas. The Fold 8 presets below divide those resolutions by an illustrative scale of 3 (cover height rounded). This preserves panel proportions; it does **not** establish actual Android dp, display zoom, system bars or keyboard insets. Read those from the device before native sign-off.

Source: [Samsung Fold 8 comparison](https://www.samsung.com/uk/support/mobile-devices/what-is-the-difference-between-the-galaxy-z-fold8-ultra-and-z-fold8/), checked 4 December 2026. Physical chassis: folded 123.9 × 81.9 × 9.7 mm; unfolded 123.9 × 161.4 × 4.5 mm. Chassis millimetres must not determine UI breakpoints.

| Preview | Size | Class |
| --- | --- | --- |
| Fold 8 cover | 416 × 657 | compact |
| Narrow window | 600 × 900 | medium |
| iPad split window | 683 × 1024 | medium |
| Fold 8 unfolded | 816 × 616 | expanded |
| Fold 8 rotated | 616 × 816 | medium |
| iPad 13-inch portrait | 1024 × 1366 | expanded |
| iPad 13-inch landscape | 1366 × 1024 | wide |

Stage Manager and Android freeform windows resolve by whatever width they have. A one-third iPad split lands in compact and gets the phone layout with the dock.

## Pane sizing

- Rail: 88 wide including its 8 inset. It is the dock's inset translucent surface turned vertical, with Settings pinned to the bottom.
- Library pane: `clamp(300, 34% of window − 30, 380)`. That gives 300 at 760–900, about 318 at 1024 and 380 at 1366.
- Recording pane: the remaining width, drawn as a solid `surface` panel with an 8 inset and the 12 sheet radius. Reading sits on a solid surface; the palette gradient stays visible behind the rail and library.
- Reading column: 720 maximum, centred in the pane. Transcript lines cap at 66 characters, summary at 60–64.
- Inspector: 300, docked inside the recording panel at wide only.
- Agents, Devices and Settings: one centred column on compact, becoming two columns (1040 maximum) when the pane fits two 330 columns. Agents puts proposals in the wider column and configuration beside it; Devices puts the role path left and the Mac sync list right.
- Record: one column up to 560 on compact and medium. On expanded and wide it is two bounded columns (980 maximum): clock, levels and controls on the left, status on the right in a 300 column.
- Each pane scrolls on its own. The player is pinned to the bottom of the recording pane and the tabs stick under its top bar.

## Navigation behaviour

- Destinations: Library, Agents, Record, Devices, Settings, in the existing order with Record in the centre. Agents carries a count of proposals to review; Devices carries a count of recordings waiting to sync to the Mac.
- At 320 wide the five dock tabs are about 54 wide and 56 tall, above the 44 minimum.
- Record: choosing the tab starts a simulated recording. It keeps counting if the user moves to another destination on rail layouts, and the Record button pulses. On compact the dock hides while the Record screen is open, as in the existing app; Stop is the way out.
- Compact: opening a recording pushes it over the library and hides the dock; the player takes the bottom edge. Back returns to the library at its previous scroll position.
- Medium: same push model, with the rail always visible and a labelled Back control.
- Expanded and wide: choosing a row updates the recording pane in place and marks the row. Esc clears the selection and shows the empty state.
- Collapsing headers: the large title scales and fades as the pane scrolls. In the library the search and filter row then pins to the top. In a recording the title appears in the top bar; tapping it returns to the top.

## State preservation

One state object outlives every layout change. Resizing or folding only changes `data-wc` and re-renders from that state.

| Preserved | How |
| --- | --- |
| Selected recording | `sel` |
| Whether the recording is on top in one-pane layouts | `stackDetail`, set when a recording is opened in any layout |
| Tab | `dtab` |
| Library search and filter, transcript search | `q`, `filter`, `tq` |
| Playback position, per recording | `pos[id]`; playing continues across a resize |
| Title being edited, tag being typed, Mac address being typed | `titleDraft`, `tagDraft`, `macTmp`, mirrored on every keystroke; focus and caret are restored after re-render |
| Agent draft being edited, open proposal and filter | `agTmp`, `agEdit`, `agOpen`, `agFilter` |
| Recording in progress, its marks and the title typed in the save sheet | `rec` |
| Scroll position of each pane | Kept per pane and per recording |
| Details | The overlay sheet becomes the docked inspector on reaching wide; the docked preference is remembered on the way back |

Rules worth keeping in the native build:

- Folding with a recording open lands on the recording, not the library. Folding after pressing Back lands on the library with the selection remembered, so unfolding shows it again.
- A resize never commits or discards an edit. The title commits on Return or blur, tags on Return, comma or Done. Esc cancels.
- Editing a title or tags after a sync marks the recording as waiting to sync again.

## Hinge and occlusion

The prototype draws an illustrative band down the centre and, at the expanded class, moves the split so the rail and library end at the band's left edge and the recording panel starts at its right edge. HTML has no posture or hinge information; nothing here reads hardware state.

Guidance for the build:

- Vertical fold, separating hinge or reported occlusion: place the pane divider on the fold bounds, as shown. Nothing interactive and no text inside the bounds.
- Vertical fold, continuous display with no reported occlusion: use the normal pane sizes. Do not force a 50/50 split.
- Single-pane window spanning a separating fold (medium class): keep the reading column to one side of the fold instead of centring it across.
- Horizontal fold, half-opened (tabletop): transcript in the top half; player, tabs and actions in the bottom half. Not drawn in this prototype.
- Sheets and dialogs: centre within one side of a separating fold, never across it.

## Keyboard and safe areas

- Compact, while typing: the dock and player hide, a Done bar sits on the keyboard, sheets rise above it, and the focused field scrolls into the visible area. Search results stay visible under the search field.
- Medium and wider: forms open as a centred dialog (480 maximum) that re-centres in the area left above a software keyboard. A hardware keyboard changes nothing.
- The Mac address form validates on save and keeps the typed value on error.
- Safe areas come from four variables, `--sa-t`, `--sa-r`, `--sa-b`, `--sa-l`, defaulting to `env(safe-area-inset-*)`. The dock pads the bottom inset, the rail pads the left, and the recording panel and side sheet add the inset to their 8 margin. In React Native, feed these from `useSafeAreaInsets()`.
- Touch targets are at least 44 in both directions, including tag removal, timestamps, bookmarks and filter chips.
- Hover appears only for fine pointers. Focus is a 2 outline in the accent colour. Reduced motion removes transitions and the title scaling.

## Pointer and keyboard shortcuts

Implemented in the prototype when focus is outside a text field, and listed in Settings. Suggested native bindings use the Command key through `UIKeyCommand` on iPadOS and key events on Android.

| Action | Prototype | Suggested native |
| --- | --- | --- |
| Search the library | `/` | ⌘F with the library focused |
| Find in transcript | `F` | ⌘F with a recording focused |
| Previous or next recording | `↑` `↓` or `K` `J` | `↑` `↓` |
| Play or pause | `Space` | `Space` |
| Skip 15 seconds | `←` `→` | `←` `→` |
| Summary, Transcript, Highlights | `1` `2` `3` | ⌘1 ⌘2 ⌘3 |
| Show or hide details | `I` | ⌘I |
| Close, cancel or go back | `Esc` | `Esc` |
| Save a title | `Return` | `Return` |

The waveform is a slider: arrow keys move 15 seconds when it has focus.

## React Native and native integration

- Compute the window class from `useWindowDimensions().width` in one hook and provide it by context. Do not use device type, idiom or orientation checks.
- Keep selection, tab, search, playback and drafts in a store above the layout components so a class change re-lays out without remounting them. Avoid keying the navigator on the window class.
- Navigation: one navigator, two presentations. Compact and medium push the recording; expanded and wide render library and recording as siblings. The route params carry the selected recording so either presentation can restore it.
- Android: declare `configChanges` for `screenSize`, `smallestScreenSize`, `screenLayout` and `orientation` so folding does not recreate the activity, and set `resizeableActivity`. Read fold state through Jetpack WindowManager (`WindowInfoTracker`, `FoldingFeature`: bounds, `isSeparating`, `occlusionType`, `state`, `orientation`) in a small Kotlin module that emits the fold bounds in dp to JavaScript. No such module exists yet.
- iPadOS: support all orientations and multitasking sizes; React Native reports the scene size on Split View and Stage Manager resizes. Register key commands natively. Check that the audio session is not interrupted by a scene resize.
- Keyboard: `KeyboardAvoidingView` or keyboard-controller insets on sheets and forms; on Android use `adjustResize`.
- Corners: iOS uses `borderCurve: "continuous"` through the existing `cornerStyle()` helper. Android still falls back to circular corners, as the main README records.
- Audio, BLE, encryption and storage stay native. The layout only needs playback position and duration events.

## Reused, adapted, unavailable

Reused unchanged:

- Geist and Geist Mono from `../assets/fonts`.
- Font Awesome Pro paths from `../icons.js` through `window.SARVATHRA_ICONS`. Twenty-two of the twenty-seven are used. A missing name logs a console error instead of leaving a gap.
- From the original Agents, Recording and Devices screens: the proposal card, source quote, draft and draft editor; the timer, level meter, status row, link-lost notice and stop control; the node-and-hop path with the phone glyph. Agent proposals reuse the original sample content, with the third now pointing at a transcribed sample recording.
- All six palettes with their token values, navy ink and four-stop gradients.
- Radius scale (3, 6, 12, dock 16, tab 10) and the `superellipse(1.5)` corner profile with its circular fallback.
- Buttons, search field, filter chips, library rows, transcript lines, bookmarks, tabs, status dots, theme picker, toast, bottom sheet, and the eyebrow and display type styles.

Adapted:

- Dock: the same five-tab surface as a bottom dock or a vertical rail.
- Recording: the live transcript, tentative text and "Jump to live" are removed. The third status is where the audio is saved, not transcript state. Highlight becomes Mark, shown later on the saved recording's waveform.
- Devices: the Mac node changes role from transcription to knowledge notes, and a Transcription node is added between phone and Mac. Model and language pickers and the diagnostics disclosure are dropped; the Mac sync list is added.
- Agents: a read-only configuration list is added beside the proposals.
- Player: moved from the scrolling header to a bar pinned at the bottom of the recording pane, with 15-second skips on wider classes.
- Library rows: selected state for two-pane layouts, a status segment, an upload meter, two-line title clamp. The category marker is replaced by tags.
- Sheets: the bottom sheet gains side-sheet and centred-dialog presentations.
- Collapsing header: generalised per pane.
- Transcript lines: speaker label removed.

New in this exploration: window classes, split panes, recording panel, inspector, processing steps, suggested titles, tag editor, paired status line, Mac sync list inside Devices, Settings as a page.

Unavailable:

- Icons for retry, tag, sidebar toggle, skip and a phone are not in the licensed subset. Those controls use text labels, the nearest existing icon (`faSliders` for Details) or the original CSS phone glyph. Add icons to `icons.js` if dedicated glyphs are wanted.
- `../assets/acoustic-ring.webp` is not used.
- Chartkit Pro assets were never supplied.

## Remote Claude Design project

Project `f61f6d2e-40eb-4e54-a66d-3a958200bdc6` answered read calls on 4 December 2026. It holds the original `DESIGN_BRIEF.md` and a bound design system named Broadsheet, both from the earlier monochrome direction. Nothing was written to it for this work, so whether it still refuses writes was not tested. Its sharing, members and conversations were not touched. The connector's own notice says the standalone Claude Design server stops working no later than 14 December 2026.

## QA limits

Codex subsequently completed the independent browser pass and corrected the
preview overflow, recorder Back control, metadata tab switching and keyboard
tap handling. See [QA.md](QA.md) for measured checks and remaining device limits.
The notes below describe Claude's authoring session before that pass.

- The authoring session had no shell or browser. The first pass (library, recording detail, Settings) was checked independently with Playwright at widths 320, 390, 600, 683, 760, 840, 1024 and 1366. The restored Agents, Record and Devices screens and the five-tab navigation were written afterwards and have not been loaded or syntax-checked by the author; treat them as intended design until the next browser pass.
- Transcription availability on Devices has only an "Available" and a "Checking" state. An unavailable state is not drawn.
- Nothing ran on a Samsung foldable or an iPad. Sizes are representative windows in a desktop browser.
- Hinge, posture, occlusion, real safe-area insets and software keyboards are placeholders or CSS variables, not device behaviour.
- `corner-shape` renders only in browsers that support it; others show circular corners.
- Playback, upload progress, transcription, title generation and Mac sync are timers. No audio plays and no request leaves the page.
- Screen readers were not tested. Roles, labels and focus restoration are in place; modal sheets mark the background inert but do not trap Tab beyond that.
- Contrast was not measured for the new status and meter treatments. Italy Midday maps the ok and warn colours to navy, so the ok and warn dots look the same there and status relies on the text label.
- Dates, names and content are fictional. No recordings, credentials or identifiers are included.

# Recording card and search field: implementation handoff

Local design prototype for two components: `RecordingCard` and `SearchField`.
It is not a navigation redesign and contains no agent-creation UI. Nothing was
written to the remote Claude Design project, the mobile app or the backend.

## Preview

```sh
# from sarvathra-design/
python3 -m http.server 8451 --bind 127.0.0.1
```

Open `http://127.0.0.1:8451/library-cards/`. Optional deep links:
`?ctx=pane|phone|tablet` and `?theme=india|italy|sunlit|reef|light|dark`.

Files: `index.html`, `styles.css`, `app.js`, `HANDOFF.md`. No external
dependencies; fonts and icons load from the parent directory.

Everything with a `pv-` class (top bar, "Component preview" tag, context and
palette buttons, state board) is the preview harness and is not product UI.
Product classes are `rc-*` (card), `sf-*` (search field) and the small amount of
surrounding library/detail context.

### Specimen content

`SPECIMENS` in `app.js` exists only to exercise the components. Do not ship it,
and do not add a demo-content setting. One fictional title is used ("Project
handover", with four fictional transcript lines so transcript search can be
shown). The other titles describe the state they demonstrate. Durations and tags
are specimen values, not measurements.

## What was removed from the card

- No "On this phone / iPhone" section label.
- No summary paragraph under the title. The summary is shown in the detail only.
- No imported / transcript-ready / synced-to-Mac status. A completed recording
  has no badge at all.
- No waveform, no category dot duplicating a tag, no leading time column.

## RecordingCard

Content, in order: title, duration, up to two tags with `+N`, optional
bookmark glyph, optional chevron. A status line appears only for in-progress or
failed recordings. The whole card is one pressable that opens the recording;
there are no nested controls.

### Layout

| Property | Value |
| --- | --- |
| Min height | 64 (resting one-line card is 72) |
| Padding | 12 top, 12 right, 12 bottom, 14 left |
| Corner | 10, continuous (`borderCurve: "continuous"`; CSS `superellipse(1.5)`) |
| Border | 1, ink at 10% |
| Background | surface at 62% opacity (translucent over the gradient) |
| Gap between cards | 6 |
| List side inset | 12 in a 300 pane and in split view, 16 on a 390 phone |
| Columns | content (flex 1, min width 0), 10 gap, chevron (auto) |
| Title to meta row | 6 |
| Meta row height | 20, items centred, 8 gap |
| Meta to status line | 6 |

### Type

| Element | Size / line | Weight | Tracking | Colour |
| --- | --- | --- | --- | --- |
| Title | 17 / 22 | 600 | -0.015em (-0.255) | ink |
| Duration | 12 / 16 | 500, tabular figures | 0 | ink2 |
| Tag | 12 / 20 | 500 | 0 | ink2 |
| `+N` | 12 / 16 | 500, tabular | 0 | ink3 |
| Status line | 12 / 16 | 500 | 0 | ink2, or warn when failed |
| "Found in transcript" | 12 / 16 | 400 | 0 | ink3 |

Title: Geist, two lines maximum, ellipsis tail. Duration is `m:ss` under an
hour and `h:mm:ss` from an hour up, from the actual recording length.

### Tags

Height 20, horizontal padding 7, corner 6 continuous, background ink at 7%, no
border. Each tag is one line, truncates with an ellipsis, max width 104, and may
shrink. 4 gap between tags. Show the first two tags, then `+N` for the rest.
Zero tags renders nothing (no placeholder).

### Bookmark and chevron

- Bookmark: 12px Font Awesome `bookmark`, ink, pushed to the right end of the
  meta row. Rendered only when the recording is bookmarked. It is an indicator,
  not a button.
- Chevron: 11px, ink3, vertically centred. Show it in stacked (phone)
  navigation only. In split view the selected state does that job, so omit it.

### Status line (only when applicable)

| State | Glyph | Label | Colour |
| --- | --- | --- | --- |
| In progress | 6px dot, opacity pulse 1.4s (static with reduced motion) | "Transcribing" | ink2 |
| Failed | 12px `circle-exclamation` | "Transcription failed" | warn |
| Completed | none | none | none |

Retry lives in the detail, not on the card.

### Interaction states

Formulas use theme tokens; resolve them per theme in React Native.

| State | Background | Border | Other |
| --- | --- | --- | --- |
| Rest | surface α 0.62 | ink α 0.10 | |
| Hover (pointer only) | surface α 0.84 | ink α 0.20 | chevron turns ink and moves 2px right |
| Pressed | surface mixed with 9% ink, opaque | ink α 0.20 | scale 0.99 |
| Focus-visible | as rest | as rest | 2px accent outline, 2px offset, 10 corner |
| Selected (split view) | surface, opaque | ink α 0.32 (`line2`) | shadow 0 1 2, ink α 0.08 |

Transitions: 140ms ease on background, border and transform; none under
reduced motion. India Sunrise resolved values: surface `#fff7ed`, ink `#101b35`,
so rest is `rgba(255,247,237,0.62)` with border `rgba(16,27,53,0.10)`, and
pressed is approximately `#eae3dc`.

### Suggested React Native props

```ts
type RecordingCardProps = {
  title: string
  durationSeconds: number
  tags?: string[]                       // card shows the first 2, then +N
  bookmarked?: boolean
  status?: "processing" | "failed"      // omit for completed recordings
  selected?: boolean                    // split view only
  showChevron?: boolean                 // stacked navigation only
  highlight?: string[]                  // search tokens to mark in title and tags
  matchedInTranscript?: boolean         // shows "Found in transcript"
  onPress: () => void
}
```

- `Pressable` with `accessibilityRole="button"`; style from `pressed`.
- `accessibilityState={{ selected }}` (the prototype uses `aria-current`).
- `accessibilityLabel` is composed, in this order: title, spoken duration
  ("32 minutes 4 seconds"), "Tags: a, b, c" (all tags, not only the visible
  two), "Bookmarked", status label, "Found in transcript". Children are hidden
  from the accessibility tree.
- Title `numberOfLines={2}`, tags `numberOfLines={1}`.
- The card is at least 64 tall, so it clears the 44 touch target without
  `hitSlop`.

## SearchField

One component, used twice in the preview: "Search recordings" above the list
and "Search transcript" inside the recording. Only the label, the placeholder
and the optional accessory text differ.

### Layout and colour

| Property | Value |
| --- | --- |
| Height | 44 |
| Corner | 10, continuous |
| Border | 1, `line` (ink α 0.16 on gradient themes) |
| Background | surface α 0.70 |
| Left padding | 12 |
| Magnifier | 14px Font Awesome `magnifying-glass`, ink2, 10 gap to text |
| Text | Geist 16 / regular, ink (16 avoids iOS zoom) |
| Placeholder | ink3 |
| Clear button | 44 wide hit area, 20px circle of ink α 0.10, 10px `xmark`, ink2 |
| Right padding when empty | 12 |
| Accessory (optional) | Geist Mono 11.5, ink3, tabular, 8 before the clear button |

States:

| State | Treatment |
| --- | --- |
| Hover (pointer only) | border `line2` |
| Focused | border accent, background surface (opaque), 3px ring of accent α 0.22 |
| Has text | clear button shown; hidden when empty |
| Clear pressed | circle ink α 0.22 |
| Clear focus-visible | 2px accent outline inset 6 |

There are no other icons: no filter, microphone or scan glyph.

### Behaviour

- Typing filters live. Library search matches every whitespace-separated token,
  case-insensitively, against title, all tags and transcript text. Transcript
  text is searched but never displayed on a card.
- Matches in title and tags are marked. If a recording matched only through its
  transcript, the card adds "Found in transcript" so the result is explained
  without a summary.
- A result count ("2 recordings" / "No recordings found") sits under the field
  while a query is active and is announced politely. Its row height is fixed at
  28 so the list does not jump.
- Clear button: empties the query, restores the full list, keeps focus in the
  field.
- Escape: clears the text if there is any; if already empty, blurs the field.
- Enter (library): results are already filtered, so the prototype moves focus
  to the first result. In the native app, dismiss the keyboard instead
  (`onSubmitEditing` then `Keyboard.dismiss()`).
- Enter (transcript): next match. Shift+Enter: previous match. The accessory
  shows `1/2`; the current match is inverted (ink background, surface text) and
  scrolled into view. A polite status reads "Match 1 of 2" or "No matches in
  this transcript".
- Arrow Down/Up moves between cards; Arrow Up from the first card returns to
  the field. This is a desktop and hardware-keyboard nicety.
- IME composition is respected: Enter and Escape are ignored while composing.

### Empty states

- No results: title `No recordings match “query”` (17 / 22, 600), body "Search
  looks at titles, tags and transcripts." (13.5, ink2), and a "Clear search"
  button (44 high, 6 corner, `line2` border). The query is rendered as text,
  never as markup.
- Empty library: "No recordings yet" / "Recordings you make appear here." No
  demo content and no button to add any.

### Suggested React Native props

```ts
type SearchFieldProps = {
  value: string
  onChangeText: (text: string) => void
  placeholder: string                   // "Search recordings" | "Search transcript"
  accessibilityLabel: string            // same wording as the placeholder
  onSubmit?: (text: string) => void     // library: dismiss keyboard; transcript: next match
  onClear?: () => void
  accessory?: string                    // e.g. "1/2"; hidden from screen readers
}
```

- `TextInput` with `returnKeyType="search"`, `autoCorrect={false}`,
  `autoCapitalize="none"`, `clearButtonMode="never"` (the component draws its
  own clear button so iOS and Android match).
- Clear button: `accessibilityRole="button"`, `accessibilityLabel="Clear
  search"`. Visual size is 20; give it a 44 × 44 hit area.
- Announce result counts with `AccessibilityInfo.announceForAccessibility` or a
  live region (`accessibilityLiveRegion="polite"` on Android).
- Focus ring: React Native has no outline. Use a 1px accent border plus a 3px
  outer ring view at accent α 0.22.

## Contexts covered

| Context | Frame | Notes |
| --- | --- | --- |
| List pane | 300 wide | 12 inset, no chevron, selection shown |
| Phone | 390 wide | 16 inset, chevron, card pushes the recording; Back returns focus to the card |
| Tablet | 834 wide | 300 list beside the detail surface (12 corner, existing pattern) |

At 300 wide the card content is 248: a duration, two tags that can shrink, `+N`
and the bookmark fit on one row by design; tags truncate before anything wraps.

## Reused and adapted resources

Reused unchanged:

- Palette tokens and the four gradients from `../styles.css` (India Sunrise,
  Italy Midday, Sunlit, Coral Reef, plus Light and Dark).
- Geist and Geist Mono from `../assets/fonts/`.
- Font Awesome Pro Regular paths from `../icons.js`: `faMagnifyingGlass`,
  `faXmark`, `faBookmark`, `faCircleExclamation`, `faChevronLeft`.
- `corner-shape: superellipse(1.5)` with rounded-rectangle fallback.
- Existing radii 6 (`--r-m`) for buttons and 12 (`--r-l`) for the detail
  surface; 44 touch targets; `.btn`, `.iconbtn`, `.eyebrow` patterns.

Adapted or new:

- New radii: card 10, search field 10, tag 6.
- The forward chevron is `faChevronLeft` mirrored, because `icons.js` has no
  `faChevronRight`. Use the real `chevron-right` in the app.
- The bookmark is the Regular (outline) glyph, the only weight in `icons.js`.
  Since it appears only when bookmarked, consider the Solid glyph in the app.
- `--mark` on the four gradient themes is changed here from white α 0.6 to ink
  α 0.14, because white marks disappear on pale translucent cards. This is
  local to `library-cards/styles.css`; the shared stylesheets are untouched.
- The search field replaces the existing underline `.search` with a bordered
  44 field. The underline version in `../styles.css` and
  `../responsive/styles.css` is left as is.

## Open points for implementation

- The card carries no date. If the library needs dates, put them in list group
  headers rather than on the card.
- "Found in transcript" is a proposal. Drop `matchedInTranscript` if it is not
  wanted; nothing else depends on it.
- Android has no continuous corner curve; it falls back to circular corners, as
  noted in the parent README.

## Verification status

Not run in a browser. In this session the shell refused to start the preview
server, `curl`, and `node --check`, so the page has not been loaded, rendered
or syntax-checked by a tool. The code was reviewed by reading only. Before
relying on it, load the URL above and check at least:

- the page renders with no console errors, in all three contexts and six
  palettes;
- typing "hand", "work", "checklist" and a non-matching word in the library
  field (title match, tag match, transcript-only match, empty state);
- clear button, Escape, Enter and arrow keys;
- opening "Project handover", transcript search with Enter / Shift+Enter;
- tag truncation and the two-line title at 300 wide;
- contrast of ink3 text and the focus ring on Coral Reef and Dark.

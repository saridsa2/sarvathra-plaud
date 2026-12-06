# Independent prototype QA

Checked by Codex on 4 December 2026 after Claude authored the adaptive prototype.
The remote Claude Design project was inspected, but these files were produced
locally through authenticated Claude Code with the Design bridge.

## Browser checks

Playwright with an isolated Chromium profile; local fictional data only.

- Available widths: 320, 390, 600, 683, 760, 840, 1024 and 1366 pixels. No app or
  preview-shell horizontal overflow.
- All five destinations at 320, 390, 840, 1024 and 1366. Visible dock/rail targets
  measure at least 44 × 44 pixels. Record hides the compact dock and has an
  explicit Back control that preserves the simulated recording.
- Selection, transcript tab, playback position and title drafts survive resizing.
- Library and detail scroll independently; compact headers activate on scroll.
- Title and agent-draft editing survive a keyboard-height viewport and resizing.
- Simulated recording: mark, stop, enter title, resize and save to library.
- Simulated agent: review, edit and save a draft; no external action executes.
- Simulated device: disconnect and reconnect.
- Processing: resume failed upload, read transcript before metadata, choose a
  suggested title, edit tags and complete Mac sync after changing Mac to awake.
- All six themes render; all referenced Font Awesome icons load locally.
- JavaScript syntax, browser exceptions and missing assets checked.

Visually inspected the cover library, unfolded library/detail, scrolled
transcript, keyboard-height title editor, iPad Record/Devices and unfolded
Agents layouts. The original review board contained eighteen live example frames; the Fold 8 correction adds a nineteenth rotated frame.

## Corrections from QA

- Constrained the preview shell's grid so its controls cannot widen a phone view.
- Added a recorder Back control without stopping its simulated timer.
- Kept the transcript tab selected when metadata finishes.
- Deferred keyboard-layout changes until a pointer gesture finishes. Previously
  blurring the title field moved the sheet before pointer-up, losing the Save tap.
- Added inline empty favicons to avoid irrelevant missing-resource errors.

## Fold 8 geometry correction

Rechecked all five destinations at 416 × 657 (cover), 816 × 616 (unfolded),
616 × 816 (rotated main) and 657 × 416 (rotated cover). No horizontal overflow
or browser exceptions; visible navigation targets remain at least 44 × 44.
Recording save, draft edit/save, reconnect and resize checks passed again.
These are panel-proportional browser fixtures at illustrative 3× scaling.

## Limits

These checks verify the browser prototype, not native hardware behavior. The original pass used generic frames; the Fold 8 correction uses published panel proportions with illustrative scaling, not measured Android dp. Real hinge/posture events, safe areas, software
keyboards, screen-reader operation, background recording and the native iPad/
Android integrations require device testing. Recording, inference, playback,
agent drafts and device sync in this preview are simulations.

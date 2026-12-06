# UI recovery implementation — 4 December 2026

This pass implements the mobile UI recovery described in the workspace [requirements](../../docs/sarvathra/product-requirements.md), [functional specification](../../docs/sarvathra/functional-specification.md), and [UI specification](../../docs/sarvathra/ui-specification.md). It is not a claim that every release acceptance criterion has been certified.

## Superseding chat revision

The subsequent [Ask and connectors revision](ask-chat-and-connectors-2026-12-04.md) removes all Search UI and routes. It replaces Ask with a single chat timeline and paper-plane composer, and adds an honest integration catalogue. Google Calendar and Notion authorization and execution belong on the backend; no mobile OAuth or live provider connection is implemented. The sections below record the earlier recovery pass.

## Delivered

- **Navigation:** flat opaque bottom bar and wide-screen rail, centered Ask destination, no Record destination. Library selection returns to the list. Sources return to Ask or Devices; successful contextual setup returns to its originating recording or device flow.
- **Library:** flat recording rows, known dates and durations only, defined category pills, explicit global search, useful empty states. No demo records are included.
- **Reader:** 22-point recording title, compact opaque collapsing header, full-width selectable transcript paragraphs, timestamp/speaker metadata above text, passage actions and visible saved highlights. Removed repeated completion/sync messages and the second details inspector.
- **Playback:** compact solid player with a continuous adjustable scrubber. A gesture commits one seek; cancellation restores following. Playback highlights and follows the current passage. Completed manual transcript scrolling seeks once; programmatic following does not.
- **Recording edits:** one action sheet and one staged editor. Suggested titles change the draft; Save commits title/category together. Dirty dismissal asks before discarding. Summary sharing includes all available sections.
- **Ask/Search:** explicit modes, retained draft/history/query/scroll, multiple timestamped matches, local scoped search, source return, selectable answers, recoverable errors, and interrupted-question reconciliation without automatic resubmission.
- **Agents:** create, edit and delete saved instruction drafts. Execution remains deferred.
- **Settings/Devices:** short settings rows and bounded sheets; setup is contextual. Devices preserves actionable failures, distinguishes selected identity, shows one transfer progress indicator, and opens verified imported recordings.
- **Recovery/data:** bounded startup retry; release crash recovery without raw stack traces; protected provenance for new verified imports; verified duplicate reuse; optional Mac sync failure cannot turn completed transcription into failure. Invalid credential imports reject instead of reporting success.

The four supplied gradients, Geist, Font Awesome Pro subset and transparent vector brand mark remain. No Claude Design output was imported. No new realtime path or cloud provider was added.

## Verification

- `pnpm compile`: passed.
- Scoped ESLint across companion, startup and recovery code: passed.
- `pnpm exec jest --runInBand`: 22 suites, 108 tests passed. A subsequent test-only timer cleanup removed Ask's asynchronous act warnings; its 13 tests passed again.
- `sh scripts/check-recorder.sh`: native protocol/authentication/transfer/live/PCM and provenance/preservation checks passed.
- Signed iPhone Debug, simulator Debug and signed iPhone Release builds succeeded. Release includes `main.jsbundle` and passed code-signing verification.
- iPhone simulator: library, reader, timestamp search, return to retained results, playback highlighting, continuous seek, keyboard search, agent sheet, Devices and Settings inspected.
- iPad 13-inch simulator: solid rail, split library/reader, bounded reading column and player inspected; manual transcript swipe changed the audio position.
- Synthetic audio/transcript files were used only in isolated simulator containers and removed after inspection. No test recording was added to the physical phone or shipped app.
- Release installed over `dev.sarvathra.mobile` on the connected iPhone and launched. Existing recording and saved theme remained visible after the upgrade. Its audio advanced to 00:41, with the corresponding transcript passage highlighted and followed in the compact reader.

## Remaining release verification

Real-device Bluetooth reconnect/transfer, a fresh Modal round trip, interruption during a live request, full VoiceOver/Dynamic Type coverage, all palette/width combinations and the long-library performance benchmark have not been re-certified in this pass. Android/Fold native integration, live streaming, agent execution and graph-backed Ask remain outside this UI implementation. Historical recordings retain unknown provenance rather than inferred dates.

## Recovery checkpoint

Pre-change source was copied outside the repository to the task's temporary `sarvathra-before-ui-*` checkpoint. The workspace has no Git baseline; no blanket rollback or commit was performed. Installation updated the existing bundle without uninstalling its data.

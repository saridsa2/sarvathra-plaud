# Adaptive app layouts

## Current navigation: iOS and Android

The approved recordings/skills direction and category revision apply to both platforms through the shared React Native components. These are implemented in the shared app. The iPhone release is installed; Android UI is packaged separately, with the native integration gaps below.

- Main navigation: Library, Ask, Devices; Ask remains centered on compact screens. Settings is a utility destination. Larger windows use a navigation rail.
- Library: horizontally scrollable category filters with icons, category pills on recordings, and appropriate empty states.
- Settings: Skills configuration and category creation/editing. Category descriptions guide automatic transcript classification; the edge service supplies the saved catalog to the model during metadata generation.
- Recording: skill results appear within Summary, with citations linking to transcript passages.
- Ask: the welcome title sits beside the brand icon; composer, type, and palette treatments are shared.

Android acceptance includes cover and unfolded windows on the user's Galaxy Z Fold 8, rotation and multi-window resizing, keyboard/IME insets, system Back (dismiss keyboard, then sheet, then navigate), gesture-navigation safe areas, and preserved filters/drafts/playback state across folding. Use measured available window dimensions and WindowManager fold features, not assumed model dimensions. Category tabs must scroll horizontally without clipping or reducing touch targets. Continuous corners must be checked on Android, not inferred from iOS rendering.

The native recorder/processing bridge currently contains only an iOS implementation. Shared UI support does not establish Android BLE, audio-transfer, transcription submission, skill dispatch, or notification parity. These require Android implementation and device validation before Android can be called functionally complete.

The shared React Native app now implements the approved responsive design. It uses
available window dimensions and font scaling, not phone model names, millimetres,
or panel pixels. Galaxy Z Fold 8 cover/unfolded proportions are preview fixtures;
they are not hard-coded Android dp values.

## Layout behavior

- Below 600 usable points: three-destination bottom navigation; one library or detail pane.
- 600–759: left navigation rail with one content pane.
- 760–1199: independently scrolling library and conversation panes.
- 1200+: optional recording inspector beside the conversation. Details use a modal
  sheet on smaller windows. Long reading columns and forms have maximum widths.
- Settings forms and reading columns remain bounded on larger windows.
- Short windows reduce header/timer sizes. Safe-area insets and keyboard-aware
  scrolling keep controls accessible. Forms are centered and bounded on tablets.

Pane hosts retain their identities across resizing. Transcript tab,
playback position, library filters, editor drafts and recorder state survive
folding and rotation. Leaving a conversation pauses audio while retaining position.
Native playback cleanup still
belongs to Expo; no released player is accessed during unmount.

## Platform configuration

`orientation: default`, tablet support and `requireFullScreen: false` allow iPad
rotation and multitasking. `withAdaptiveWindows` makes Android activities resizable
and handles screen/layout/density changes without recreation.

The local `sarvathra-window` Android module observes Jetpack WindowManager. Flat,
continuous panels use the full window. A reported separating or occluding fold
conservatively confines the UI and dialogs to the larger unobstructed panel.
A dedicated tabletop transcript/player split and a divider aligned across a
separating hinge remain future refinements; no fold dimensions are guessed.

The Plaud BLE, audio-transfer and cloud-processing native module remains iOS-only.
Android has the shared UI, demo interactions and native fold-state integration;
this change does not port the recorder transport or enable realtime inference.

## Validation

- `pnpm compile`, `pnpm exec eslint app/features/companion plugins/withAdaptiveWindows.js`
- `pnpm test --runInBand`: 30 tests passed, including geometry/hinge and native playback lifecycle checks.
- `pnpm exec expo export --platform web` exercises the actual React Native UI.
- Browser coverage: 416×657, 816×616, 616×816, 657×416, 683×1024,
  1024×1366 and 1366×1024. All destinations, transcript/search persistence,
  keyboard-height draft editing, inspector/sheet transition, navigation targets.
- iPad Pro 13-inch simulator: native build, portrait/landscape, selected transcript
  survives rotation, title edit/save with the software keyboard visible.

Physical Fold 8 posture, display zoom, Android keyboard and iPad split-window
acceptance still require device testing. Browser fixtures do not replace these.

Build verification: iOS simulator and signed device builds succeeded; the updated
iPhone build was installed and launched. Android ARM64 `assembleDebug` succeeded,
including `sarvathra-window:compileDebugKotlin`. The development APK is at
`android/app/build/outputs/apk/debug/app-debug.apk` and requires Metro. No physical
Android device was connected during validation.

## Categories and skill outputs

`GET /v1/categories` returns the installation's category catalog. `POST /v1/categories`
creates or updates a category with `id`, `name`, `description`, `icon`, and `revision`.
Edits use optimistic revision checks. Names must be unique; All and Uncategorized
are reserved. Up to 32 categories are supported. The app caches the catalog for
filtering offline. The edge service injects authoritative category descriptions
into metadata requests; the model returns a catalog ID or `other`. Existing
recordings keep their assigned ID when descriptions change.

Settings → Skills uses enable switches and a name/instructions editor. Turning a
skill off preserves its definition and historical results. Summary loads only runs
for the open recording and caches completed outputs locally. Citations are checked
against the current transcript before seeking. A pending completion can be submitted
again from that recording without choosing a recording or creating a manual run.

Headers place Back, title, and an icon-only action in one horizontal row. Creation
uses a plus icon with an accessible name; touch targets remain at least 48 points.

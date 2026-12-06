# UI implementation check — 2026-12-03

Implemented in the separate Ignite/Expo mobile repository. The approved static prototype remains unchanged.

## Verified

- TypeScript compilation and repository ESLint checks pass.
- Existing Jest suite: 4 suites, 20 tests pass.
- Native recorder checks pass for advertisements/framing, credential validation, RSA/encrypted handshake/replay rejection, recording list/download boundaries, ChaCha20/Ogg fixtures and bounded live capture commands. <!-- gitleaks:allow: validation prose, not a credential -->
- Browser interaction checks pass without console errors: rename/reload persistence, transcript highlighting, draft edit/save, appearance selection, Mac address entry and demo capture/save.
- Signed iPhone Debug build and iOS simulator build pass.
- Final native Library screen visually inspected on iPhone 17 Pro Max simulator after scene lifecycle migration.
- New bundle `dev.sarvathra.mobile` installed on the connected iPhone; original SwiftUI app retained.

## Outstanding device acceptance

The new app remains running on the physical phone after fixing the scene lifecycle startup crash. Loading the Metro bundle requires the phone to reach this Mac and grant Local Network access. The native credential-import receipt has not yet appeared, so credential provisioning and a new recorder round trip are not verified in this build. The explicit Debug importer will consume and remove the staged private file when the native recorder is initialized.

Native keyboard interaction, scrolling transitions on physical hardware, background/reconnection behavior through the new bridge, Android builds and Mac streaming remain to be tested. Mac transport/transcription/agent controls are not represented as connected. The browser/simulator demo contains fictional examples only.

## Native compatibility

Expo 55's generated AppDelegate uses a legacy window lifecycle. On the connected newer iOS runtime the app trapped in `UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`. The reproducible `withSceneLifecycle` config plugin moves window creation into a scene delegate and forwards lifecycle/deep-link events to Expo. Both native targets compile after the fix, and the simulator renders the app. Review this adapter when upgrading Expo to built-in scene support.

Reference: [Apple scene lifecycle migration](https://developer.apple.com/documentation/uikit/transitioning-to-the-uikit-scene-based-life-cycle).

## Playback fixes — 2026-12-04

The reported back-button failure was reproduced in Metro logs: Conversation's cleanup called `pause()` after Expo released its shared player. Player lifecycle now belongs solely to `useAudioPlayer`; regression tests cover unmount, late conversion completion and retry.

The physical phone's downloaded Ogg contains a vendor metadata stream, a nonzero granule origin and zero pre-skip. The new native playback adapter converts it locally to PCM WAV without altering the source. A 47.5175-second derivative loaded successfully in Expo Audio on the physical iPhone; a muted verification advanced to 21.17 seconds with `playing=true`. The verification player was then released. No recording was sent to a cloud service.

Validation: TypeScript and ESLint pass; 23 Jest tests pass; five synthetic decoder comparisons and malformed-input rejection pass. The updated signed Debug build is installed. Physical back-button interaction still benefits from user confirmation, while the exact released-player cleanup failure has a passing regression test.

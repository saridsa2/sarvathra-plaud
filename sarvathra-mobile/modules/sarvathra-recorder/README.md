# Sarvathra recorder bridge

Local Expo module exposing native Note Pro connections to React Native on iOS and Android. The Apple implementation uses the existing Swift recorder implementation. `expo-module.config.json` registers `SarvathraRecorderModule`; the podspec compiles its sources during prebuild.

## Provenance

The seven `ios/Core/*.swift` files were copied unchanged from `sarvathra-ios/Sarvathra/Bluetooth/` on 2026-12-03. That working tree has no committed revision to pin. `CORE_SHA256SUMS` records the imported files. The protocol tests and fixture generator were copied from the same repository into `tests/recorder/`.

Verify the snapshot from this directory with `shasum -a 256 -c CORE_SHA256SUMS`. To update, review changes from the SwiftUI reference, copy the selected core files, regenerate the hashes, run `sh scripts/check-recorder.sh` from the mobile root, and rebuild iOS. Do not maintain silent, divergent protocol changes in both repositories.

## Contract

Commands and snapshots run on the main queue. The bridge publishes throttled `onState` events and a `getState` snapshot. It exposes discovery, connect/disconnect, credential import, list/download/cancel, live experiment start/stop, and diagnostics. The native core owns cryptography, session lifecycle, timeouts, file protection and Keychain storage. No tokens, private keys or cookies cross the bridge.

Credential import reads a user-selected security-scoped URL and validates it before storing it in Keychain. Debug builds retain the reference implementation’s explicit `--import-recorder-credentials` launch hook: it consumes `tmp/RecorderSetup.credentials.json`, verifies Keychain storage, deletes the temporary credential file and writes a non-secret result. No credential file is bundled.

The live experiment is limited to 45 seconds by the core. It does not yet stream to the Mac. The live experiment remains iOS-only; Android reports it as unavailable.

## Playback adapter

`RecorderPlayback.swift` is a mobile-specific adapter outside the unchanged core snapshot. It validates/demuxes the audio stream, handles the Note Pro's granule origin, applies header gain and pre-skip, decodes with AVAudioConverter, and publishes a WAV derivative atomically in the protected app cache. Conversion is serialized by an actor. Only recording IDs from the native store are accepted. Files with zero pre-skip can lose Core Audio's 120-frame codec priming (2.5 ms); duration reflects the actual playable output. Tests compare mono, stereo, short-frame, low-bitrate and vendor-stream fixtures against FFmpeg and reject truncated files.


## Android recorder connection

`android/src/main/java/dev/sarvathra/recorder/` ports the protocol-20 path from the Swift reference. It implements:

- Runtime Nearby devices permissions (location permission only on Android 11 and earlier), foreground scanning and manufacturer-advertisement parsing for Note Pro and the NotePin S compact format.
- GATT service discovery, MTU negotiation, CCCD subscription and serialized writes with deadlines.
- RSA session unwrapping, ChaCha20-Poly1305 ownership verification and incoming sequence checks. The fixed nonce is a firmware compatibility requirement, not a recommended design for new transports.
- Version-1 credential import through Android's document picker. An Android Keystore AES-GCM key protects separate per-serial bundles in `noBackupFilesDir`, with fallback to the original single-recorder bundle. Credentials are never sent through JavaScript or included in the APK. Each recorder needs its own ownership signature. One recorder connection is active at a time.
- Recording listing, bounded 64 MB downloads, exact-byte/order checks, file decryption and Ogg integrity validation. Playback uses a separate Opus-only Ogg derivative with corrected granule origin; original audio and provenance are retained.
- Disconnect/cancel/background cleanup and guarded callbacks from stale GATT connections. Incomplete downloads are discarded and must be retried. Active imports use a connected-device foreground service and bounded wake lock, so they continue when the app is backgrounded. Idle connections still close when leaving the app. A local notification is posted only after validation and atomic publication, and tapping it opens the recording; notification permission is requested when importing. Permission denial does not prevent importing. Process force-stop is not resumable.

Transcription upload, Ask transport, remote push notifications and computer sync are still unavailable on Android. This connection module does not claim those capabilities.

Run `sh scripts/check-android-recorder.sh` from the mobile repository with `JAVA_HOME` (JDK 17) and `ANDROID_HOME` configured. Requires OpenSSL and FFmpeg. Tests generate disposable synthetic recordings outside the repository and cover advertisements, fragment ordering, ownership authentication, replay rejection, list pagination, transfer bounds and independent encrypted audio fixtures.

Build the connected device's standalone APK with `./android/gradlew -p android assembleRelease -PreactNativeArchitectures=arm64-v8a`. Physical validation should cover permission grant/denial, access import, discovery, authentication, listing, download/playback, cancellation, Bluetooth off and reconnect. Never put access files in the app bundle or commit them.

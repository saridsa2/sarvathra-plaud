# Android recorder validation — 2026-12-05

## Saved device inventory and switching — verification interrupted

The Android Devices list now includes every recorder with saved credentials,
merged with scan results by serial. The active recorder shows its live battery
and Disconnect; other saved recorders offer Switch. A switch discovers the target
before releasing the current link. Imports and recording-list operations block
switching. Discovery failures retain the existing connection and show a notice.
Only one recorder is connected at a time.

Validation: 25 supporting-screen Jest tests, TypeScript compilation, targeted
ESLint and the arm64 Release build passed. The 32 native module tests passed
before the final scan-error handling adjustments; the release build includes
those adjustments. The APK was installed on the Fold. Physical switching and
final visual verification remain pending: macOS WindowServer became unresponsive
around 15:40 and the Mac rebooted at 15:42. The panic report identifies a
120-second WindowServer watchdog timeout; it does not establish the cause.
After reboot the Fold was absent from ADB. No Android crash conclusion can be
drawn without its exit/crash logs.

## Saved connection restoration — latest build

Android previously kept recorder credentials but restored only a single unexpected
link loss within the current process. It did not rediscover a saved recorder on
cold launch or after returning with no active connection.

The updated controller scans automatically once per foreground visit when access
is saved and Bluetooth permission is granted. It prefers the last authenticated
serial, allowing a fresh Bluetooth address. If that recorder is absent after the
12-second scan, it can use another discovered, supported recorder with saved
credentials. Only one recorder connects at a time. Ownership is verified before
recordings are listed.

The preferred serial and explicit Disconnect choice persist in private, non-backup
storage. Lifecycle cleanup and radio loss do not overwrite that choice. Reopening
does not interrupt an active import, restart an interrupted import, or launch an
unbounded scan/reconnect loop. An unavailable recorder may still need waking.
Manual connection re-enables restoration after successful authentication.

Validation: 32 Android module tests passed, including five new restoration-policy
cases; TypeScript compilation, targeted ESLint and the arm64 Release build passed.
Installed on the physical Fold at 15:26 IST with no import service active.
At 15:28, opening Sarvathra automatically discovered and authenticated Note Pro
in 3.6 seconds, returned 86% battery and listed four recordings without a Connect
tap. Backgrounding for about 32 seconds retained the connection and the returning
app refreshed the battery successfully.

A forced process stop confirmed the old PID was gone. Reopening at 15:29:51
started a new process, discovered NotePin S first, waited for the preferred Note
Pro, and authenticated it at 15:29:58 without a Connect tap. The Devices screen
showed Connected, 86% battery and the recording list. This verifies persistence
across process death as well as normal background return. NotePin S discovery was
observed; fallback selection, explicit-disconnect persistence and unavailable-
recorder behavior are unit-tested but were not separately exercised on hardware
in this pass.

Implemented in the local `sarvathra-recorder` Expo module: Note Pro protocol-20 scanning, permission request, MTU/service/notification setup, credential import with Android Keystore encryption, ownership authentication, recording listing, download, validated decryption and local Opus playback preparation. No firmware writes, account binding changes or recorder deletion commands are used.

The Ask empty-state heading now shares a horizontal row with the S icon, matching the existing ready state. Physical cover-display screenshot: `~/Downloads/Sarvathra-Android-Screenshots/05-ask-aligned.png`.

## Completed checks

- Eight Kotlin protocol tests passed via `sh scripts/check-android-recorder.sh`, using generated RSA keys and FFmpeg/OpenSSL synthetic audio.
- 41 targeted Ask, supporting-screen and Conversation Jest tests passed initially; the supporting-screen suite now has 20 passing tests, including connected-state recovery after a library timeout; 10 navigation tests pass, including opening a recording from its import notification.
- TypeScript check passed (`npx tsc --noEmit --pretty false`).
- Standalone arm64 release APK build passed (development signing key).
- First build installed on the connected Fold 8 (`SM_F971B`); installed SHA-256 verified against the local APK. Ask alignment visually verified.
- Existing version-1 access bundle imported successfully using Android's document picker. The temporary Downloads copy was removed after import. The Nearby devices permission dialog appeared and was allowed.

## Physical Note Pro validation

On the connected Fold 8 (`SM_F971B`), protocol-20 ownership authentication completed successfully with negotiated MTU 247. The app listed four recordings and downloaded, decrypted and verified one 69 KB recording. Its 16-second playback reached the end without a player error. The imported library entry survived app replacement. Screenshots are outside the repository at `~/Downloads/Sarvathra-Android-Screenshots/06-imported-playback.png` and `07-recorder-connected.png`.

The temporary ADB transport failure was resolved after the debugging toggle. macOS continued to enumerate the phone throughout; the user reported the USB cable remained connected.

## Latest installed build

The latest build adds NotePin S compact-advertisement parsing, separate per-recorder encrypted credentials, and candidate-specific setup availability. Both Note Pro and NotePin S were physically discovered and authenticated. A serial-specific signature was retrieved through the existing Plaud Web session; the browser login token stayed in the browser. The NotePin access bundle reuses the verified account RSA pair and is stored separately from Note Pro access. Note Pro reconnected and listed four recordings after this import. Only one GATT connection is active at a time.

APK: `android/app/build/outputs/apk/release/app-release.apk`

SHA-256 of latest installed build: `9d7611d725c7660cf93fac0d6c14d3afaa7b7e0ab0695d221785e9476289d7f9` (NotePin import-format/retry update; installed APK checksum matched on the Fold).

## NotePin library initialization

The NotePin authenticated repeatedly but did not answer an immediate command-26 library request, including with a 750 ms post-authentication delay. The delay was removed. Sending read-only command 3 (device state), as part of post-authentication initialization, followed by command 26 produced both responses and listed five recordings. The same state-read initialization succeeded again after reinstall/reconnect. No recording-start or configuration command was sent. A library timeout now clears only the list operation and offers Refresh while retaining authentication; protocol/authentication and GATT failures still disconnect.

The 53.7 MB NotePin recording reached 100% transfer at 12:07:38 IST, then failed verification/save. This is not a successful import; decryption and playback remain unverified. Four other recordings display approximately 68.7 MB and exceed the current 64 MiB import limit.

## Remaining checks and limits

Finish NotePin large-file download/playback; verify permission denial, cancellation and Bluetooth-off recovery. The inner display has not been visually checked in this pass. NotePin discovery, authentication and library listing are physically validated; audio validation is still pending.

Android cloud transcription, Ask transport, remote push notifications, live capture and computer sync remain outside this implementation. Active imports use a connected-device foreground service with a bounded wake lock; backgrounding preserves the transfer. The latest installed build preserves idle connections on background; short background/foreground validation passed on both recorders as described below. Local notification permission was granted on the Fold, the foreground service is confirmed active, and progress continued after pressing Home. Completion notification and tapping through to playback remain under physical validation. Force-stop/process death does not resume an incomplete transfer. The overall transfer deadline is two hours, with a separate 20-second inactivity deadline.

## Process-exit check

At the user’s report of apparent repeated crashes, Android exit-info identified app replacement (PACKAGE UPDATED), associated package-manager force stops and one INVALID START during replacement. No Sarvathra exception, ANR or out-of-memory exit was found. The current process remained alive during the background transfer. At 20% progress the same process remained alive (PID 19054), Java heap PSS was approximately 23 MiB, total PSS approximately 138 MiB, and the device heap-growth limit was 512 MiB. The foreground service and partial wake lock were active. No further installs are planned until this import test completes.

## Incoming-call transfer check

An incoming cellular call rang at 11:50:20 IST, became active at 11:50:25 and returned to idle at 11:50:56. The same app process logged 40% transfer progress at 11:50:31 during the active call, then 45% at 11:52:12. Notification progress reached 46% at 11:52:43. No Bluetooth disconnect or app restart was observed across this call. This verifies continued transfer during this short call; final file integrity, completion notification and playback of the large import remain pending.

## Connection and battery fix — installed and physically checked

The user reported Bluetooth status 147 on the Fold. Android defines this as `GATT_CONNECTION_TIMEOUT` (0x93); it is not a recorder sleep flag or proof of authentication rejection. No device was visible through ADB during this investigation, so the callback phase and actual battery percentages could not be collected.

Source changes preserve an existing GATT connection when the activity backgrounds or React detaches, within the current process. An unexpected link loss after authentication can trigger one reconnect attempt, deferred until foreground if necessary. Manual disconnect, scanning, failed authentication, and interrupted imports do not trigger recovery. An automatically recovered connection cannot start another recovery loop. OS process death remains outside this guarantee.

Battery reporting is grounded in the supplied 4.5.0 APK, decompiled using JADX 1.5.6:

- `defpackage/ok3.java`: `isNewBatteryService()` selects protocol versions >= 5; `getBattStatus()` uses `le3` and response type 9.
- `defpackage/le3.java` and `qa3.java`: request bytes `01 09 00`.
- `ai/plaud/devicesdk/entity/bean/blepkg/response/BattStatusRsp.java`: byte 3 is charging (1 = true), byte 4 is battery level. `defpackage/jj3.java` stores that level directly.
- Android now requests this over the authenticated command channel during library initialization/refresh and foreground return when idle, throttled to once per 30 seconds. Valid 0–100 values populate the existing Devices percentage; charging is included in diagnostics. Malformed/unknown values are ignored and disconnect clears stale values. Battery responses cannot extend an audio-transfer timeout.
- `ok3.getIBeaconWakeup` / `setIBeaconWakeup` use common-settings READ/SETTING with `IBEACON_WAKEUP` (49) and an on/off value. This establishes a configurable feature, not a verified immediate wake command. No wake-setting write was added.

All 14 Kotlin tests pass: eight protocol/transfer tests, four reconnect-policy tests and two battery-response tests. The arm64 release APK built successfully and was installed after USB debugging recovered. No import service was active before replacement. A physical scan at 13:25 IST discovered both recorders. The phone switched to another app before connection testing, so UI automation was paused. The physical battery and background checks were subsequently completed below; induced link-loss recovery remains unverified on hardware.

### Physical battery and lifecycle results

On the Fold with the verified build above, 2026-12-05 IST:

- Note Pro authenticated at 13:27:20, reported **86%**, charging=false, and listed four recordings. Backgrounded at 13:27:28; returned at 13:28:00 still connected. A fresh command-9 response confirmed 86%.
- Manually disconnected Note Pro to test the second recorder (the app supports one active GATT link). NotePin S authenticated at 13:28:20, reported **98%**, charging=false, and listed six recordings, including the new 992 KB sample. Backgrounded at 13:28:26; returned at 13:28:59 still connected. A fresh response confirmed 98%.
- Both percentages and Connected states were verified in the Android UI. Screenshots are outside the repository at `/tmp/sarvathra-note-pro-battery.png` and `/tmp/sarvathra-notepin-battery.png`. NotePin S was left connected; no import was started.
- No status-147 callback occurred in these checks. The roughly 32-second background tests validate removal of the forced background disconnect, not indefinite connection retention. Unexpected-link-loss recovery is unit-tested but was not induced on the physical devices.

## NotePin import failure resolved for sample — 2026-12-05

The 992 KB sample reached 100% twice, at 13:30:26 and 13:31:14 IST, but failed before publication. The original importer rejected any nonzero value at encrypted-header offset 144. Instrumentation established that this sample has a version-1, 512-byte PLAUD header and segment size **80**, with a total encrypted length of 1,015,712 bytes. This was a supported SDK format missing from Sarvathra, not a completed import with a stale label.

RE references in the supplied APK:

- `E2eeAudioHeader.Companion.parse` (JADX fallback output): offset 48 = file type, 50 = channel count, 144 = segment size.
- `E2eeStreamCipher.segmentedRun`: restart ChaCha20 at counter zero for every segment.
- `OpusFrameScanner` and `sci`: raw Opus uses fixed 80-byte, 20 ms frames; B9 marks a hardware bookmark and normalizes to B8 for playback; output is 16 kHz.
- `E2eeKeyResolver`: narrowly scoped fallback for the firmware key-block anomaly (leading 00 02 and byte 223 = 00); unrelated RSA failures remain rejected.

Android now handles continuous encryption and the observed 80-byte segmented format. Mono raw Opus is packaged into validated Ogg pages; unknown segment sizes/channel layouts and malformed frames fail explicitly. Encrypted originals remain private on the phone. This does not establish support for every recorder format or successful import of the earlier 53.7 MB file.

Completed downloads are retained under private `RecorderAudio/PendingImports` before decryption. Retry matches recorder serial, recording ID and size and reuses the retained data, including after app replacement. Verification remains visibly busy; retained but unverified downloads offer Retry, while only verified saved identities offer Open. Incomplete transfers are not treated as completed cached downloads.

Physical result: retained sample retried at 13:42:50.398 and verified at 13:42:50.489 without another command-28 download. UI showed `992 KB · Imported` and Open. Open produced a 04:13 recording; Android playback advanced to 01:00 without a player error and was paused. Screenshots: `/tmp/sarvathra-notepin-imported.png`, `/tmp/sarvathra-notepin-playing.png`.

Validation: 17 Kotlin tests pass (including independent OpenSSL segmented fixtures and FFmpeg decoding of generated Ogg, bookmark normalization, key-anomaly signature handling, malformed-frame rejection and retained-download identity tests). All 22 supporting-screen Jest tests and TypeScript checking pass; arm64 release build and installed APK checksum verification pass.

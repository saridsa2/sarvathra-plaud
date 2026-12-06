# Bluetooth implementation and device check

## Implemented

`RecorderBluetooth` owns a main-queue CoreBluetooth central. Bluetooth permission is requested when the user taps **Find recorder**, not at launch. A foreground scan runs for 15 seconds; results are deduplicated by iOS peripheral identifier. The default list shows name/service candidates, with an explicit toggle for other devices when a recorder is renamed or does not advertise its service.

Selecting a device stops the scan and starts a 20-second connection attempt. Once connected, the app discovers GATT services/characteristics with a 15-second deadline. It checks the observed Android SDK identifiers: service `1910`, writable characteristic `2BB1`, and notifying/indicating characteristic `2BB0`. Name/service matches are hints, not authenticated identities.

The app also reads manufacturer, model, hardware, and firmware strings from standard Device Information service `180A`, retaining the last observed values after disconnect. It logs the iOS error domain/code, link duration, and whether cancellation was app-initiated. These observations distinguish a generic timeout from a protocol-level authentication rejection.

The app reads standard battery characteristic `180F/2A19` only when it exists and is readable. Missing battery information is not a failed connection. It handles permission denial, disabled/unsupported Bluetooth, cancellation, timeouts, discovery errors, and disconnects. Setup ends when the app enters the background; background capture is not implemented.

The Bluetooth delegate conformances use `@preconcurrency`: CoreBluetooth is explicitly configured to deliver callbacks on the main queue, while its protocol declarations do not express that isolation.

## Protocol-20 authentication

The app now imports a validated local credential bundle into Keychain, loads only credentials matching the advertised serial, and sends the real signature after notification subscription. It supports both direct `FE12` session replies and `FE11` public-key requests, RSA PKCS#1 v1.5 session decryption, marker verification, ChaCha20-Poly1305 packet authentication, sequence checking, and the optional second ownership handshake. Only a successful encrypted ownership response marks the connection authenticated.

A 20-second authentication deadline does not extend on incoming packets. Writes respect CoreBluetooth backpressure/acknowledgments and maximum write length. Backgrounding, radio loss, cancellation, errors, and disconnect discard the authentication object and pending writes. Diagnostics contain no packet bodies or credentials. Unsupported protocols are not written to.

Account binding, production streaming, and Mac transport remain unimplemented. A bounded [live-audio probe](LIVE-AUDIO-PROBE.md) adds normal-recording start/stop and concurrent transfer requests for hardware validation. File listing/download and local decryption are described in [Recording transfer](RECORDING-TRANSFER.md). No reset/unbind command is sent. See [credential setup](RECORDER-SETUP.md) for the Mac helper, import format, and hardware checks.

## Physical-device walkthrough

1. In Xcode, open `Sarvathra.xcodeproj`, select the Sarvathra target, choose your team in Signing & Capabilities, select the connected iPhone, and Run. Trust this Mac and enable Developer Mode on the phone if Xcode requests it.
2. Disconnect the official Plaud app and turn off Bluetooth on the Android phone. Keep iPhone Bluetooth enabled and wake the Note Pro.
3. Import the recorder credentials using [the setup guide](RECORDER-SETUP.md), then open **Connect → Find recorder** and allow Bluetooth access.
4. Choose the recorder; inspect the resulting Bluetooth status and authentication status separately. If no candidate appears, reveal other Bluetooth devices and identify the recorder before selecting anything.
5. Expand **Connection diagnostics** to inspect/share the selected device's advertisement and service inventory. Check the authentication stage and any reported rejection separately from the transport status.
6. Try manual disconnect, scan again, switch Bluetooth off, deny/re-enable permission, and move the app into the background. Verify controls recover and stale callbacks do not show an authenticated/ready state.

The in-memory report includes the selected device's name, iOS identifier, and raw manufacturer advertisement (which may contain its serial number). Sharing requires a user action. The app does not upload the report. Diagnostics v4 persist a bounded report locally in the app cache for USB retrieval; credentials and packet bodies are excluded.

## Validation

Run `sh scripts/check-bluetooth.sh` for UUID normalization, candidate classification, malformed battery values, transport checks, advertisement decoding, protocol-20 fragmentation/reassembly, RSA credential validation, encrypted session setup, both ownership paths, malformed packets, and replay/tamper rejection. Run the unsigned simulator build from the README for compilation. Neither check proves live authentication; CoreBluetooth requires physical-device validation.

On 2026-12-03, the agent's command-line deployment check could not connect to CoreDeviceService and found no signing identities. The Xcode UI tool also failed to initialize. The user subsequently installed a build and provided the physical-device reports below. After the environment permissions changed, the signed protocol-20 build was installed and its Keychain provisioning verified. The user then supplied the successful authentication report below.

## First physical-device report and correction

The user's report on 2026-12-03 showed a device named `P3_…`, service `1910`, writable `FFF2` (properties `0x0c`), and notifying `FFF4` (`0x10`). It also exposed standard battery/device-information services and a vendor-specific 128-bit service. Two connections ended with an iOS timeout about six seconds after link establishment. Device identity remains unverified; this could be a different peripheral or a different firmware/protocol, and a common service UUID is not proof of Plaud identity. No authentication rejection packet was observed.

The first implementation also had the SDK command/response roles reversed. `gp3.java` defines the IDs but does not name their roles; `d34.java:1245–1280` establishes writes through `gp3.c` (`2BB1`) and notification subscription through `gp3.b` (`2BB0`). That mapping is now corrected and tested against both the SDK layout and the user's unmatched `FFF2/FFF4` report. It does not by itself make the reported device compatible.

`gj3.java` shows protocol-specific continuation after notifications: version 20 starts an RSA handshake, version 30 waits for device `FE30`, version 22 sends `FE36` before waiting for `FE30`, and older paths send a token-based handshake. At that stage, none could be selected reliably from the initial P3 advertisement without establishing its layout and identity. The app does not infer a protocol version from an arbitrary byte.

## Confirmed Note Pro report and protocol-20 prerequisite

A subsequent physical-device report named **Plaud Note Pro** exposes writable `1910/2BB1` and notifying `1910/2BB0`. Its manufacturer payload decodes to project **881**, protocol **20**, and the user-confirmed serial ending **0001** (synthetic). The serial is an eight-byte binary field rendered as hexadecimal, not ASCII text. The two manufacturer/company bytes are included by CoreBluetooth and excluded from Android's manufacturer-specific payload. The decoder now handles this compact Note Pro layout with bounds and project/serial consistency checks; unknown layouts return no result rather than a guessed version.

The observed link closes after roughly 15 seconds with `CBErrorDomain` code 7, after notifications are enabled. That is consistent with an uncompleted handshake, but no protocol rejection response was captured. The generic Device Information firmware string `1.0.0` is not used as the BLE protocol version.

Android protocol-20 sequence, based on `ok3.t`, `puj`, `pj3`, `d34`, and `kkm`:

1. Obtain the account's serial-specific signature (`POST /device-app/device/sn-sign`, body containing `sns`) before opening the time-limited BLE session.
2. Load the account RSA key pair. The app uses cached keys or its `/device-app/e2ee/gen_key` API (`nmm` and `emm`). Do not invent a new unrelated key pair or silently rotate account keys.
3. Enable `2BB0` notifications, then write the real signature through `2BB1` as `FE10` fragments: little-endian command, one-byte fragment count, zero-based index, up to 100 payload bytes.
4. A device `FE11` response requests the public key; send its textual representation using `FE12` fragments. Reassemble device `FE12` response fragments. The SDK also handles a direct `FE12` result without the intermediate key request.
5. Decrypt the assembled result with the matching RSA private key (PKCS#1 v1.5). The decoded envelope contains a 32-byte session key, 12-byte nonce, 12-byte associated-data field, and a ChaCha20-Poly1305 ciphertext. Validate its `PLAUD.AI` marker.
6. Complete the token-based application handshake inside the encrypted session, then synchronize time and inspect the authenticated result before declaring the recorder usable. Established packet handling includes sequence numbers; authentication failure, replay, disconnect, and session replacement must clear session state.

The protocol-20 implementation now includes secure local credential import, session cryptography, the ownership handshake, and BLE writes. Synthetic checks and the signed iPhone build pass. Real account credentials were retrieved and provisioned into the physical iPhone’s Keychain; the user confirmed the successful handshake with the report below. Device authentication remains distinct from the subsequent recording download and live audio work.

## First successful authentication — 2026-12-03

User-supplied diagnostics v3, generated at 13:48:21 UTC (19:18:21 IST), show the confirmed Note Pro (serial suffix redacted), project 881, protocol 20, and firmware information string 1.0.0:

- 19:18:17 IST: BLE connected and service discovery began.
- 19:18:18: six services discovered; recorder endpoints found.
- 19:18:19: notifications enabled; waiting for recorder session → checking ownership → authenticated.
- 19:18:21: report still shows Recorder authenticated, with no intervening disconnect event.

The implementation reaches this state only after RSA session decryption, verification of the ChaCha20-Poly1305 `PLAUD.AI` marker, and a decrypted command-1 ownership response with status zero and protocol 20. This establishes a working Sarvathra authentication exchange using saved account credentials on this recorder. No second-handshake stage appears in this report; the events do not distinguish direct FE12 from an intermediate FE11 public-key request.

The report covers only about two seconds after authentication, so it does not establish sustained stability or resolution of the earlier 15-second disconnect. Empty standard manufacturer/model/hardware strings did not block authentication. Recording listing/download, audio decryption, live streaming, independent enrollment, and indefinite offline credential reuse are not established by this result.

## First recording-list result — 2026-12-03

The signed transfer build reauthenticated on the physical iPhone at 19:29:59 IST. A decrypted command-26 response passed the timestamp and page checks and reported zero recordings. Diagnostics v4 were retrieved over USB from the app cache. No recording could be downloaded in this run; the real-file transfer test awaits a completed short recording on the device. See `RECORDING-TRANSFER.md` for implementation limits and test coverage.

## First real-file transfer — 2026-12-03

The completed test recording transferred all 80,896 bytes. The initial end-marker parser incorrectly treated byte 9 as a data length and reported success code 1 as refusal. After fixing that, the initial Ogg validator rejected the file because it interleaves audio and metadata streams. The corrected validator checks CRC, sequence, and EOS per stream. Local verification produced 80,384 Ogg bytes / 18.74 seconds of mono Opus, and FFmpeg decoded the full recording successfully. See `RECORDING-TRANSFER.md` for the format evidence, regression checks, and remaining limits.

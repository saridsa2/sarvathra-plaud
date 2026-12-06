# Local recording transfer

## Workflow

After protocol-20 authentication, Sarvathra automatically requests the recorder library. In **Connect → Recorder library**, refresh the list or download a selected recording. Keep the app in the foreground during transfer. Saved Ogg Opus files appear below the list with a Share audio action for local transfer to the Mac.

The recorder's original files remain intact. The app sends only list (`26`) and download-start (`28`) commands for this workflow; it does not send deletion or recording-control commands. Cancel ends the Bluetooth connection and removes the incomplete local file. Interrupted downloads restart from the beginning.

## Format and validation

- List responses must echo the request timestamp, maintain consistent totals and page offsets, and contain ten-byte protocol-20 entries. Exact duplicate pages are tolerated; gaps, conflicting entries, and duplicate session IDs fail.
- Downloads require an accepted file header, matching session ID, contiguous offsets, correct packet lengths, the exact advertised byte count, and a successful end marker or tail. No file is published merely because a byte count was reached. Stalls time out after 20 seconds; transfers have a 30-minute overall limit.
- Each BLE message passes the existing session AEAD and monotonic-sequence checks. The firmware's tail CRC can be `0xFFFF`; it is not treated as an integrity guarantee.
- Supported files have a 512-byte `PLAUD.AI` version-1 header, RSA-wrapped content key, and unsegmented ChaCha20-encrypted Ogg Opus payload. Segmented/raw-Opus recordings, ECDH version-2 files, and recordings above 64 MB are rejected explicitly.
- Decryption runs away from the UI thread. Every Ogg page must pass CRC and per-stream order/continuation checks. One Opus audio stream and additional metadata streams are supported, each with its own sequence and EOS page. The metadata is preserved without interpreting its contents. CRC detects corruption; it does not provide cryptographic authenticity for the legacy file container.

The complete encrypted `.plaud` is retained even if format validation fails; only validated audio is published as `.ogg`. Both are kept in the app's `Library/Application Support/RecorderAudio/`, excluded from backup and protected with iOS complete file protection. Credentials remain in Keychain. Temporary partial files are removed on normal cancellation/failure. There is no automatic cloud export or Mac network connection, and no built-in Ogg playback yet.

## Diagnostics and development check

Diagnostics v4 persist the latest bounded report to `Library/Caches/RecorderDiagnostics.txt`. It contains device identifiers, session IDs, byte counts, stages, and errors, but no audio, keys, tokens, or packet bodies. It can be retrieved over the development USB connection using `devicectl device copy from` with the app-data-container domain and `dev.sarvathra.ios` bundle ID.

A Debug launch with `--recorder-transfer-smoke-test` scans for the exact serial in Keychain, connects once, lists recordings, and downloads the smallest eligible file up to 8 MB. This is explicit development automation, not normal-launch behavior. A normal launch leaves device selection and downloading to the user.

## Evidence

`sh scripts/check-bluetooth.sh` now requires OpenSSL and FFmpeg. It checks list paging, malformed/foreign packets, refusal, gaps, premature completion, size limits, and corrupted recording files. ChaCha20 is checked against [RFC 8439 §2.3.2](https://www.rfc-editor.org/rfc/rfc8439.html#section-2.3.2) and independent OpenSSL output. Ogg/container decryption is checked against a synthetic one-second recording generated with FFmpeg. These fixtures contain no personal audio and are deleted after testing.

The signed build was installed on the physical iPhone on 2026-12-03. Its development check reauthenticated at 19:29:59 IST and received a valid empty recording list. Download/decryption on this Note Pro awaits a completed test recording; an empty list does not validate audio transfer. Protocol layouts were cross-checked against Android 4.5.0 `GetRecSessionsRsp`, `SyncFileHeadRsp`, `SyncFileTailRsp`, and `bk3`, plus the independent `plaude-archiver` implementation.

## First real recording and parser corrections — 2026-12-03

The recorder listed a short test file and transferred all 80,896 encrypted bytes in roughly two seconds. Two assumptions in the initial implementation were corrected:

1. A terminal data packet with offset `0xFFFFFFFF` has a status code at byte 10; byte 9 is not the ordinary data-payload length. Code 1 denotes successful completion. Exact byte-count checks remain mandatory. The first implementation falsely reported this successful marker as refusal.
2. This Note Pro file multiplexes two logical Ogg streams: Opus audio and a separate metadata stream. Sequence numbers, BOS/EOS, and continuation state must be validated independently per stream. Assuming a single stream falsely rejected otherwise valid audio.

After correction, all 107 pages in the captured file pass CRC checks. Local decryption yields 80,384 bytes of Ogg containing 18.74 seconds of mono Opus audio at 48 kHz, plus the metadata stream. FFmpeg decoded the complete audio stream without errors. A 16 kHz mono PCM WAV was also generated locally on the Mac for convenient playback and future transcription. No transcription or upload was performed. Tests now include synthetic multiplexed Ogg, CRC-valid metadata sequence gaps/missing EOS, and terminal markers with non-length byte-9 values.

The earlier idle authenticated connection ended after about 150 seconds with CBError 7. This is a separate idle-connection observation, not the cause of the completed download's parser errors; keepalive behavior is still unimplemented.

The corrected signed build was installed and rerun on the iPhone. Its diagnostics generated at 2026-12-03T14:10:20Z show one recorder file, one local Ogg file, and `Audio decrypted and saved on this iPhone.` At 19:40:20 IST the app verified all 80,384 Ogg bytes and retained the original on the recorder. USB file inventory independently confirmed the saved `.ogg` and encrypted `.plaud` in the app container.

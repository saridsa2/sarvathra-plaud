# Live-audio experiment

The Connect screen includes a bounded hardware probe for the SDK's unused normal-recording-plus-transfer path. This is an experiment, not the demo Live session screen or a transcription service.

## Run

1. Authenticate with the Note Pro and leave Sarvathra in the foreground.
2. Choose **Start 45-second test** in Connect. The app queries device state and proceeds only for state 0 or 1 with an explicit zero session ID. The SDK distinguishes ready/record mode (1) from active recording (4099).
3. Speak several phrases after the recording indicator turns on. The app starts a normal recording (command 20, type 1), then requests that new session's bytes immediately (command 28, offset from the start response, end zero).
4. Observe the byte count. The app requests recording state every five seconds and saves capture snapshots at 15 and 30 seconds.
5. At 45 seconds it sends normal-recording stop (command 23). Confirm the stop acknowledgement in diagnostics. If the connection fails or acknowledgement is missing, check the recorder and stop it manually if needed.

The Stop test recording button ends the experiment early. Existing recordings are not deleted. An active session, unknown state, or missing session field aborts the test without starting a recording. A transfer refusal stops the test recording. The probe does not restart an ended transfer, so growing-file polling cannot be mistaken for a continuous stream.

Debug builds can scan, reconnect to the provisioned recorder and run this sequence using `--recorder-live-smoke-test`. This argument starts a recording; use it only for an intended hardware test.

## Evidence and limits

Protected, backup-excluded app storage contains `RecorderAudio/live-<UUID>/before-stop.bin`, available timed snapshots, and `result.json`. Diagnostics record session IDs, state responses, byte counts and stop acknowledgement, without logging audio or credentials. Capture is capped at 4 MiB; packets must match the session and contiguous offsets. Bytes arriving after the stop request are excluded.

Command acceptance and incoming bytes alone do not establish usable live audio. Verify that timed snapshots contain decodable audio from the new recording while state responses identify that same session as recording. Preserve partial captures separately from validated complete recordings; incomplete Ogg streams need inspection without weakening the complete-file validator.

Immediate-recording mode, incremental decoding, phone-to-Mac transport, transcription and agent execution are outside this probe. Run `sh scripts/check-bluetooth.sh` for protocol/parser checks; physical-device behavior requires this experiment.

## Ready-state correction — December 3, 2026

The first installed probe rejected state 1 / session 0 because it required raw state zero. Repeated hardware reports showed that state before a user-started recording; active recording then reported 4099 with a nonzero session. The SDK constants separately define RECORD=1 and RECORDING=4099. The corrected check accepts only 0 or 1 with session zero, and explains how to stop an existing recording before retrying. This fixes the preflight gate; it does not establish live-audio support.

## Successful hardware result — December 3, 2026

After the ready-state fix, the Note Pro accepted normal recording and one active-session transfer request. Bytes grew continuously to 199,056 before stop; repeated state replies confirmed recording (4099) with the same session. The recorder acknowledged stop. No transfer restart was needed.

The +15-second and +30-second snapshots decrypted into 15.12 and 30.60 seconds of audio. The final pre-stop capture decoded to 46.08 seconds. Complete Ogg pages passed CRC and per-stream sequence checks; FFmpeg 9.0.1 decoded all three prefixes without errors after excluding their incomplete final pages. The 512-byte PLAUD.AI header and content encryption match downloaded recordings, with duration zero while active. Both audio and metadata logical streams are present.

The first bytes arrived 0.07 seconds after the start response, but this includes the header and does not measure speech latency. The nominal 45-second timer actually stopped after about 48 wall-clock seconds. Decoding was verified afterward on the Mac using USB-retrieved snapshots; live Mac transport and transcription are still unimplemented. The strict complete-recording validator remains unchanged.

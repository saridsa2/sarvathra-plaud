> Historical experiments: the active Mac service is `../sarvathra-pipeline`. This folder is preserved for early MLX/live-audio investigation.

# Sarvathra for Mac

Local speech-processing experiments, kept in a separate Git repository from the iOS app. This prototype uses Whisper large-v3-turbo through MLX on Apple silicon. It is not yet the planned Rust agent service.

## Setup

Requires Apple silicon, Python 3.12, FFmpeg, Xcode command-line tools, and an existing MLX Whisper model directory. Inference uses that local directory with Hugging Face offline mode and telemetry disabled; audio is not sent to a cloud API.

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

## Paced replay

Supply mono, 16-bit, 16 kHz PCM WAV. The script exposes audio at wall-clock speed, transcribing the most recent 15 seconds every three seconds. Output must be a new directory outside the repository.

```sh
.venv/bin/python scripts/whisper_probe.py \
  --wav '/absolute/path/capture.wav' --model '/absolute/path/mlx-model' \
  --output '/absolute/path/private-replay-results'
```

`hypotheses.jsonl` is flushed after each inference. Its text and segment timestamps apply to overlapping windows; add `audio_start` to segment timestamps for absolute positions. Hypotheses can change between updates and are not deduplicated, final transcript events. Do not trigger agents directly from this experimental output.

## Live USB experiment

This development bridge reads a growing capture from the connected iPhone's app container. It does not implement phone-to-Mac network streaming. The phone must stay unlocked with Sarvathra in the foreground.

Compile the prefix-decryption inspector using the sibling iOS repository's existing cryptography:

```sh
xcrun swiftc -O \
  ../sarvathra-ios/Sarvathra/Bluetooth/RecorderCredentials.swift \
  ../sarvathra-ios/Sarvathra/Bluetooth/RecorderTransfer.swift \
  ../sarvathra-ios/Sarvathra/Bluetooth/RecorderAudio.swift \
  scripts/decrypt_capture.swift -o /private/tmp/sarvathra-decrypt-capture
.venv/bin/python scripts/whisper_probe.py \
  --device IPHONE_UDID --model '/absolute/path/mlx-model' \
  --credentials '/absolute/path/recorder.credentials.json' \
  --decryptor /private/tmp/sarvathra-decrypt-capture \
  --output '/absolute/path/private-live-results'
```

After the `ready` event, start a new 45-second live experiment in Sarvathra. The bridge waits for a new capture folder, polls over USB, decrypts the available prefix, validates complete Ogg pages, decodes PCM, and emits tentative transcript windows. It never starts or stops the recorder itself. The iOS probe handles stop; check its acknowledgement. If any bridge step fails, the iPhone test can still be recording.

The bridge currently re-reads and decodes the prefix each time, suitable only for short tests. Production needs incremental transport/decryption/decoding, bounded buffers, reconnection handling, voice activity detection and stable transcript commits. The 180-second watch deadline is separate from the phone's recording timer.

## Verification and artifacts

```sh
.venv/bin/python -m unittest discover -s tests -v
```

Tests cover valid/partial Ogg pages, CRC corruption, duplicate stream sequences, malformed input, missing WAV input and unsupported PCM format. FFmpeg generates synthetic fixtures. No personal audio is used in tests.

Results include private audio, diagnostics, window hypotheses and timing summaries. The script creates output directories with mode 700 and files with mode 600. Keep recordings, transcripts, keys, models, and generated artifacts outside Git. See `docs/WHISPER-RESULTS.md` for measured results and limitations.

Runtime API reference: [MLX Whisper](https://github.com/ml-explore/mlx-examples/tree/main/whisper).

# Local Whisper live test — December 3, 2026

## Result

A fresh Plaud Note Pro recording produced nonempty Whisper transcript hypotheses on this Mac while the recorder was still running. This was an actual live input test, not replay. Sarvathra on iPhone received the BLE stream; the Mac polled its growing protected capture over USB. The normal recording started at 20:58:36 IST and stop was acknowledged at 20:59:24 IST.

| Measurement | Result |
|---|---:|
| Captured audio decoded | 46.08 seconds |
| Transcript updates | 17, including 16 before stop was observed |
| Requested update cadence | 3 seconds |
| Maximum observed interval between results | 3.054 seconds |
| Rolling context window | Up to 15 seconds |
| Mean Whisper inference time | 0.142 seconds |
| Maximum Whisper inference time | 0.185 seconds |
| Maximum complete processing cycle | 1.072 seconds |
| Silence warm-up call | 0.252 seconds |
| Stop acknowledgement | Confirmed by iPhone diagnostics |

The complete cycle includes USB diagnostics/capture reads, content decryption, Ogg validation, FFmpeg decoding and inference; it excludes waiting for the next polling tick. First-run transcription of the earlier 46.08-second capture took 3.102 seconds including model loading. A separate post-recording pass of the new capture took 0.875 seconds and produced `final-transcript.txt`; that final pass is not counted as a live result.

## Configuration and evidence

- MacBook Pro, Apple M5 Max, 48 GB memory.
- Local `mlx-community/whisper-large-v3-turbo` snapshot `a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb` (already cached).
- `mlx-whisper` 0.4.3; MLX 0.32.5; Python 3.12.12; FFmpeg 9.0.1.
- English transcription, temperature zero, no previous-text conditioning; explicit local model path and Hugging Face offline mode.
- Single normal-recording transfer request; encrypted file prefixes grow while the device reports recording. Only complete CRC-valid, sequence-checked Ogg pages are decoded. Full-file validation remains unchanged.
- `scripts/whisper_probe.py` records each hypothesis, its audio range, inference duration, cycle duration and whether stop was observed in the preceding diagnostics read.
- Personal evidence is outside Git in `~/Downloads/Sarvathra Recordings/Whisper live USB test/`: `hypotheses.jsonl`, `summary.json`, `transcript-windows.txt`, `final-transcript.txt`, audio and diagnostics. Do not publish these artifacts.

## Interpretation and remaining work

Processing kept up with this short live session with room to spare. These figures establish throughput and update cadence, not exact speech-to-text latency: device buffering, polling phase, Ogg framing and recognition stability all contribute. No manually labelled reference transcript or word-error rate was measured. Names and incomplete phrases revise between overlapping hypotheses; they must not be concatenated as final text or used directly to trigger agents.

The current bridge requires an unlocked, USB-connected iPhone in the foreground and repeatedly decodes the file prefix. It is an experiment, not the planned network transport or Rust service. Production work remains: incremental audio handling, LAN authentication/transport, VAD, stable transcript commits with corrections, background/reconnect behavior, and longer/multilingual tests. Agent execution was not tested.

Five synthetic parser/input tests pass. See the repository README for setup, test commands and live/replay reproduction steps. MLX's API and local-model usage are documented in the [upstream Whisper guide](https://github.com/ml-explore/mlx-examples/tree/main/whisper).

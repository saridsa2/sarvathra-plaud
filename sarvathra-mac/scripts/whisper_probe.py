#!/usr/bin/env python3
"""Local Whisper rolling hypotheses from WAV replay or a growing iPhone USB capture.

Outputs are tentative window hypotheses, not finalized/deduplicated agent events.
"""
import argparse
import importlib.metadata
import json
import os
from pathlib import Path
import re
import subprocess
import time
import wave


def complete_ogg_prefix(data):
    """Keep only complete CRC-valid pages, checking sequence separately per stream."""
    offset, streams = 0, {}
    while offset + 27 <= len(data):
        if data[offset:offset + 4] != b"OggS" or data[offset + 4] != 0:
            raise ValueError("Invalid Ogg page")
        body = offset + 27 + data[offset + 26]
        if body > len(data):
            break
        end = body + sum(data[offset + 27:body])
        if end > len(data):
            break
        page = bytearray(data[offset:end])
        expected = int.from_bytes(page[22:26], "little")
        page[22:26] = bytes(4)
        crc = 0
        for byte in page:
            crc ^= byte << 24
            for _ in range(8):
                crc = ((crc << 1) ^ (0x04C11DB7 if crc & 0x80000000 else 0)) & 0xFFFFFFFF
        if crc != expected:
            raise ValueError("Ogg CRC mismatch")
        serial = int.from_bytes(page[14:18], "little")
        sequence = int.from_bytes(page[18:22], "little")
        if sequence != streams.get(serial, -1) + 1:
            raise ValueError("Ogg sequence gap")
        streams[serial] = sequence
        offset = end
    return data[:offset]


def run(command):
    return subprocess.run(command, check=True, capture_output=True, timeout=20)


def read_wav(path):
    import numpy as np
    with wave.open(str(path)) as wav:
        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 16000):
            raise ValueError("Expected mono 16-bit PCM at 16 kHz")
        return np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--wav", type=Path)
    source.add_argument("--device", help="iPhone UDID; waits for a NEW live-probe folder")
    parser.add_argument("--model", type=Path, required=True, help="Existing local MLX model directory")
    parser.add_argument("--output", type=Path, required=True, help="New private result directory")
    parser.add_argument("--credentials", type=Path)
    parser.add_argument("--decryptor", type=Path)
    parser.add_argument("--step", type=float, default=3)
    parser.add_argument("--window", type=float, default=15)
    parser.add_argument("--language", default="en")
    args = parser.parse_args()
    if not args.model.is_dir() or not 1 <= args.step <= args.window <= 30:
        parser.error("Local model required; use 1 <= step <= window <= 30 seconds")
    if args.device and not (args.credentials and args.decryptor):
        parser.error("USB mode requires credentials and compiled decryptor paths")
    os.umask(0o077)
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    args.output.mkdir(mode=0o700, parents=True, exist_ok=False)
    import numpy as np
    import mlx_whisper
    def transcribe(audio):
        return mlx_whisper.transcribe(audio, path_or_hf_repo=str(args.model.resolve()),
            language=args.language, verbose=None, temperature=0.0, condition_on_previous_text=False)

    def pull(source, target):
        run(["xcrun", "devicectl", "device", "copy", "from", "--device", args.device,
             "--source", source, "--destination", str(target), "--domain-type", "appDataContainer",
             "--domain-identifier", "dev.sarvathra.ios", "--timeout", "10"])
        target.chmod(0o600)  # devicectl can preserve the phone file's broader mode.

    def diagnostics():
        target = args.output / "diagnostics.txt"
        pull("Library/Caches/RecorderDiagnostics.txt", target)
        text = target.read_text()
        match = re.search(r"^Live capture folder: (live-[A-Fa-f0-9-]+)$", text, re.M)
        return (match.group(1) if match else None), text

    previous = diagnostics()[0] if args.device else None
    warm = time.perf_counter()
    transcribe(np.zeros(16000, dtype=np.float32))
    warm = time.perf_counter() - warm
    print(json.dumps({"event": "ready", "mode": "usb" if args.device else "paced_replay",
                      "warmup_seconds": warm}), flush=True)
    start = time.perf_counter()
    rows, last_samples, folder = [], 0, None
    source_audio = read_wav(args.wav) if args.wav else None
    next_tick = start + args.step
    with (args.output / "hypotheses.jsonl").open("x") as log:
        while time.perf_counter() - start < 180:
            time.sleep(max(0, next_tick - time.perf_counter()))
            tick = time.perf_counter()
            stopped = False
            if args.device:
                current, report = diagnostics()
                if folder is None:
                    if current is None or current == previous:
                        next_tick = time.perf_counter() + args.step
                        continue
                    folder = current
                if current != folder:
                    raise RuntimeError("Capture changed during test")
                stopped = "Live probe: Test recording stopped." in report
                capture = args.output / "capture.bin"
                pull("Library/Application Support/RecorderAudio/" + folder + "/before-stop.bin", capture)
                if capture.stat().st_size < 512:
                    next_tick = time.perf_counter() + args.step
                    continue
                decoded = args.output / "partial.ogg"
                run([str(args.decryptor), str(args.credentials), str(capture), str(decoded)])
                prefix = complete_ogg_prefix(decoded.read_bytes())
                if len(prefix) < 2048:
                    next_tick = time.perf_counter() + args.step
                    continue
                (args.output / "pages.ogg").write_bytes(prefix)
                run(["ffmpeg", "-v", "error", "-xerror", "-nostdin", "-y", "-i", str(args.output / "pages.ogg"),
                     "-map", "0:a:0", "-ar", "16000", "-ac", "1", str(args.output / "audio.wav")])
                audio = read_wav(args.output / "audio.wav")
            else:
                available = min(len(source_audio), int((tick - start) * 16000))
                audio = source_audio[:available]
                stopped = available == len(source_audio)
            if len(audio) <= last_samples:
                if stopped:
                    break
                next_tick = time.perf_counter() + args.step
                continue
            beginning = max(0, len(audio) - int(args.window * 16000))
            inference_start = time.perf_counter()
            result = transcribe(audio[beginning:])
            inference = time.perf_counter() - inference_start
            row = {"event": "hypothesis", "tentative": True, "wall_elapsed": time.perf_counter() - start,
                   "audio_start": beginning / 16000, "audio_end": len(audio) / 16000,
                   "new_audio_seconds": (len(audio) - last_samples) / 16000,
                   "inference_seconds": inference, "cycle_seconds": time.perf_counter() - tick,
                   "recording_stop_observed": stopped, "text": result["text"], "segments": result["segments"]}
            log.write(json.dumps(row) + "\n"); log.flush()
            rows.append(row)
            print(json.dumps({k: row[k] for k in ["event", "audio_end", "inference_seconds", "cycle_seconds", "recording_stop_observed"]}), flush=True)
            last_samples = len(audio)
            if stopped:
                break
            next_tick = max(next_tick + args.step, time.perf_counter())
        summary = {"mode": "usb" if args.device else "paced_replay", "model": str(args.model.resolve()),
                   "mlx_whisper": importlib.metadata.version("mlx-whisper"), "mlx": importlib.metadata.version("mlx"),
                   "warmup_seconds": warm, "updates": len(rows), "step_seconds": args.step, "window_seconds": args.window,
                   "audio_seconds": last_samples / 16000,
                   "updates_before_stop": sum(not row["recording_stop_observed"] for row in rows),
                   "mean_inference_seconds": float(np.mean([r["inference_seconds"] for r in rows])) if rows else None,
                   "max_cycle_seconds": max((r["cycle_seconds"] for r in rows), default=None),
                   "stop_observed": bool(rows and rows[-1]["recording_stop_observed"]),
                   "max_inference_seconds": max((r["inference_seconds"] for r in rows), default=None)}
        (args.output / "summary.json").write_text(json.dumps(summary, indent=2))
        (args.output / "transcript-windows.txt").write_text("\n\n".join(
            f'[{r["audio_start"]:.2f}–{r["audio_end"]:.2f}s, tentative] {r["text"].strip()}' for r in rows) + "\n")
        print(json.dumps(summary), flush=True)
        if not rows:
            raise RuntimeError("No new audio observed before deadline")
        if args.device and not summary["stop_observed"]:
            raise RuntimeError("Watch ended without recorder stop confirmation; check the Plaud indicator")


if __name__ == "__main__":
    main()

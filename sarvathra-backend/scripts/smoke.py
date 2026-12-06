"""Exercise an authenticated deployment with synthetic audio; never reads recordings."""

import argparse
import json
import subprocess
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import httpx


def checked(response):
    if response.status_code != 200:
        raise SystemExit(f"Smoke request failed ({response.status_code})")
    return response


parser = argparse.ArgumentParser()
parser.add_argument("--url", required=True)
parser.add_argument(
    "--component", choices=["all", "asr", "diar", "plan"], default="all"
)
args = parser.parse_args()
if not args.url.startswith("https://") or not args.url.endswith(".modal.run"):
    raise SystemExit("Use the HTTPS Modal deployment origin")
credentials = (
    Path.home() / "Library/Application Support/Sarvathra/backend/modal-auth.json"
)
token = json.loads(credentials.read_text())["SARVATHRA_API_TOKEN"]
with httpx.Client(base_url=args.url, timeout=290, follow_redirects=True) as client:
    assert checked(client.get("/health")).json()["protocol"] == 1
    assert client.post("/v1/transcriptions").status_code == 401
    headers = {"Authorization": f"Bearer {token}"}
    params = {
        "session_id": str(uuid4()),
        "chunk_index": 0,
        "mode": "recording",
        "language": "en",
    }
    if args.component in ("all", "asr", "diar"):
        with tempfile.TemporaryDirectory(prefix="sarvathra-synthetic-") as temporary:
            path = Path(temporary)
            subprocess.run(
                [
                    "say",
                    "-o",
                    str(path / "voice.aiff"),
                    "This is a synthetic test for Sarvathra. Please create a note about our design meeting.",
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-i",
                    str(path / "voice.aiff"),
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-c:a",
                    "pcm_s16le",
                    str(path / "voice.wav"),
                ],
                check=True,
            )
            data = (path / "voice.wav").read_bytes()
            for component, route in (
                ("asr", "/v1/transcriptions"),
                ("diar", "/v1/diarizations"),
            ):
                if args.component not in ("all", component):
                    continue
                started = time.monotonic()
                response = client.post(
                    route,
                    params=params,
                    content=data,
                    headers={**headers, "Content-Type": "audio/wav"},
                )
                checked(response)
                result = response.json()
                if component == "asr":
                    assert "synthetic" in result["text"].lower(), result
                    assert result["agent_eligible"] is True
                else:
                    assert result["speaker_scope"] == "request" and result["turns"], (
                        result
                    )
                print(
                    json.dumps(
                        {
                            "component": component,
                            "seconds": round(time.monotonic() - started, 2),
                            "result": result,
                        }
                    ),
                    flush=True,
                )
    if args.component in ("all", "plan"):
        started = time.monotonic()
        response = client.post(
            "/v1/agent/plans",
            headers=headers,
            json={
                "request_id": str(uuid4()),
                "transcript": "Please create a note about our design meeting.",
                "tools": ["create_note"],
            },
        )
        checked(response)
        result = response.json()
        assert result["executed"] is False and result["requires_confirmation"] is True
        assert (
            result["proposals"] and result["proposals"][0]["tool"] == "create_note"
        ), result
        print(
            json.dumps(
                {
                    "component": "plan",
                    "seconds": round(time.monotonic() - started, 2),
                    "result": result,
                }
            ),
            flush=True,
        )

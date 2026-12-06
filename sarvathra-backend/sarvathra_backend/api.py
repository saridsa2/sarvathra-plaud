"""Authenticated CPU gateway; rejects invalid input before GPU dispatch."""

import asyncio
import base64
import hashlib
import hmac
import json
import math
import secrets
import time
from collections.abc import Awaitable, Callable

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from .contracts import (
    MAX_AUDIO_BYTES,
    MAX_JSON_BYTES,
    AudioRequest,
    MetadataRequest,
    Plan,
    PlanRequest,
    RecordingMetadata,
    WarmRequest,
    event_id,
    read_pcm,
    validate_plan,
)


def create_api(
    token: str,
    transcribe: Callable[..., Awaitable],
    diarize: Callable[..., Awaitable],
    plan: Callable[..., Awaitable],
    warm: Callable[..., Awaitable] | None = None,
    warmers: dict[str, Callable[..., Awaitable]] | None = None,
    metadata: Callable[..., Awaitable] | None = None,
    metadata_start: Callable[..., Awaitable] | None = None,
    metadata_result: Callable[..., Awaitable] | None = None,
    chat: Callable[..., Awaitable] | None = None,
    chat_start: Callable[..., Awaitable] | None = None,
    chat_result: Callable[..., Awaitable] | None = None,
) -> FastAPI:
    if len(token) < 32:
        raise ValueError("A dedicated API token of at least 32 characters is required")
    api = FastAPI(
        title="Sarvathra inference",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    # Bound concurrent authenticated GPU requests in each gateway process.
    slots = asyncio.Semaphore(4)

    async def authorize(authorization: str | None = Header(default=None)):
        if not secrets.compare_digest(authorization or "", f"Bearer {token}"):
            raise HTTPException(
                401, "Authentication required", headers={"WWW-Authenticate": "Bearer"}
            )

    async def body(request: Request, maximum: int) -> bytes:
        chunks = bytearray()
        async for chunk in request.stream():
            if len(chunks) + len(chunk) > maximum:
                raise HTTPException(413, "Request is too large")
            chunks.extend(chunk)
        return bytes(chunks)

    async def infer(callback, *args):
        try:
            async with asyncio.timeout(240):
                async with slots:
                    return await callback(*args)
        except TimeoutError:
            raise HTTPException(
                504, "Inference timed out; retain the audio and retry"
            ) from None
        except Exception:  # noqa: BLE001 -- Untrusted model errors stop at this API boundary.
            # Never echo model exceptions, transcripts, or uploaded data to logs.
            raise HTTPException(
                503, "Inference unavailable; retain the input and retry"
            ) from None

    @api.get("/health")
    async def health():
        return {
            "service": "sarvathra",
            "protocol": 1,
            "gpu_readiness": "on_demand",
            "max_audio_seconds": 120,
        }

    @api.post("/v1/prewarm", dependencies=[Depends(authorize)])
    async def prewarm(request: Request):
        try:
            params = WarmRequest.model_validate_json(
                await body(request, MAX_JSON_BYTES)
            )
        except ValidationError:
            raise HTTPException(422, "Choose supported models to warm") from None
        names = list(dict.fromkeys(params.models))
        available = warmers or {}
        if any(name not in available for name in names):
            raise HTTPException(503, "Requested worker is not configured")
        await asyncio.gather(*(infer(available[name]) for name in names))
        return {"ready": names, "idle_window_seconds": 60}

    async def audio(request: Request) -> tuple[AudioRequest, bytes]:
        if request.headers.get("content-type", "").split(";")[0] != "audio/wav":
            raise HTTPException(415, "Use Content-Type: audio/wav")
        try:
            params = AudioRequest.model_validate(dict(request.query_params))
            data = await body(request, MAX_AUDIO_BYTES)
            read_pcm(data)
        except (ValidationError, ValueError):
            raise HTTPException(
                422,
                "Invalid audio parameters or WAV; use mono PCM16 16 kHz, 0.1–120 seconds",
            ) from None
        return params, data

    @api.post("/v1/transcriptions", dependencies=[Depends(authorize)])
    async def transcription(request: Request):
        params, data = await audio(request)
        result = await infer(transcribe, data, params.language)
        offset = params.start_sample / 16000
        # Whisper can predict its last timestamp beyond the actual WAV. Bound
        # relative times before applying the recording offset so phone playback
        # and subsequent knowledge citations cannot point outside this chunk.
        duration = len(read_pcm(data)) / 32000
        try:
            segments = []
            for segment in result["segments"]:
                start, end = float(segment["start"]), float(segment["end"])
                if not math.isfinite(start) or not math.isfinite(end) or end < start:
                    raise ValueError("Invalid model timing")
                segments.append(
                    {
                        **segment,
                        "start": min(duration, max(0, start)) + offset,
                        "end": min(duration, max(0, end)) + offset,
                    }
                )
            result = {**result, "segments": segments, "duration": duration}
        except (KeyError, TypeError, ValueError):
            raise HTTPException(
                502, "Invalid transcription timing; retry this part"
            ) from None
        return {
            "protocol": 1,
            "event_id": event_id("transcript", params, data),
            "session_id": str(params.session_id),
            "chunk_index": params.chunk_index,
            "type": "transcript.final"
            if params.mode == "recording"
            else "transcript.partial",
            "agent_eligible": params.mode == "recording",
            **result,
        }

    @api.post("/v1/diarizations", dependencies=[Depends(authorize)])
    async def diarization(request: Request):
        params, data = await audio(request)
        result = await infer(diarize, data)
        offset = params.start_sample / 16000
        for turn in result["turns"]:
            turn["start"] += offset
            turn["end"] += offset
        return {
            "protocol": 1,
            "event_id": event_id("speakers", params, data),
            "session_id": str(params.session_id),
            "chunk_index": params.chunk_index,
            "type": "speakers.window",
            "speaker_scope": "request",
            **result,
        }

    @api.post("/v1/agent/plans", dependencies=[Depends(authorize)])
    async def agent_plan(request: Request):
        try:
            params = PlanRequest.model_validate_json(
                await body(request, MAX_JSON_BYTES)
            )
        except ValidationError:
            raise HTTPException(422, "Invalid plan request") from None
        result = await infer(plan, params.model_dump(mode="json"))
        try:
            checked = validate_plan(Plan.model_validate(result), params)
        except (ValidationError, ValueError):
            raise HTTPException(
                502, "Model returned an invalid proposal; nothing executed"
            ) from None
        return {
            "protocol": 1,
            "request_id": str(params.request_id),
            "requires_confirmation": True,
            "executed": False,
            **checked.model_dump(),
        }

    @api.post("/v1/recordings/metadata", dependencies=[Depends(authorize)])
    async def recording_metadata(request: Request):
        if metadata is None:
            raise HTTPException(503, "Recording metadata is not configured")
        try:
            params = MetadataRequest.model_validate_json(
                await body(request, MAX_JSON_BYTES)
            )
        except ValidationError:
            raise HTTPException(
                422, "Supply transcript text within the context limit"
            ) from None
        if metadata_start is not None:
            call_id = await infer(metadata_start, params.model_dump(mode="json"))
            payload = base64.urlsafe_b64encode(
                json.dumps(
                    {
                        "call": call_id,
                        "request_id": str(params.request_id),
                        "excerpts": params.excerpts,
                        "expires": int(time.time()) + 600,
                    }
                ).encode()
            ).decode()
            signature = hmac.new(
                token.encode(), payload.encode(), hashlib.sha256
            ).hexdigest()
            return JSONResponse({"ticket": payload + "." + signature}, status_code=202)
        result = await infer(metadata, params.model_dump(mode="json"))
        try:
            checked = RecordingMetadata.model_validate(result)
            checked.entities = [
                item
                for item in checked.entities
                if item.evidence in params.transcript
                and item.name.casefold() in item.evidence.casefold()
            ]
            checked.decisions = [
                item for item in checked.decisions if item.evidence in params.transcript
            ]
        except ValidationError:
            raise HTTPException(
                502, "Invalid recording suggestions; retry without retranscribing"
            ) from None
        return {
            "request_id": str(params.request_id),
            "excerpts": params.excerpts,
            **checked.model_dump(),
        }

    @api.get("/v1/recordings/metadata/result", dependencies=[Depends(authorize)])
    async def metadata_poll(ticket: str):
        if metadata_result is None:
            raise HTTPException(404, "Job not found")
        try:
            if len(ticket) > 2048:
                raise ValueError()
            payload, signature = ticket.split(".")
            expected = hmac.new(
                token.encode(), payload.encode(), hashlib.sha256
            ).hexdigest()
            if not secrets.compare_digest(expected, signature):
                raise ValueError()
            job = json.loads(base64.urlsafe_b64decode(payload))
            if job["expires"] < time.time():
                raise ValueError()
        except (ValueError, KeyError):
            raise HTTPException(404, "Job not found or expired") from None
        try:
            result = await metadata_result(job["call"])
        except TimeoutError:
            return JSONResponse({"ticket": ticket}, status_code=202)
        except Exception:  # noqa: BLE001 -- Keep model errors behind the API boundary.
            raise HTTPException(503, "Suggestions unavailable; retry") from None
        checked = RecordingMetadata.model_validate(result)
        return {
            "request_id": job["request_id"],
            "excerpts": job["excerpts"],
            **checked.model_dump(),
        }

    from .chat import attach_chat

    attach_chat(api, authorize, body, infer, token, chat, chat_start, chat_result)

    if warm is not None:
        from .realtime import attach_realtime

        attach_realtime(api, authorize, transcribe, warm)
    return api

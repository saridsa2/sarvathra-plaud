"""Versioned, bounded requests and results shared with the mobile client."""

import hashlib
import io
import wave
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_AUDIO_SECONDS = 120
MAX_AUDIO_BYTES = 16000 * 2 * MAX_AUDIO_SECONDS + 4096
MAX_JSON_BYTES = 65536


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class WarmRequest(StrictModel):
    models: list[Literal["transcription", "diarization", "planning"]] = Field(
        min_length=1, max_length=3
    )


class AudioRequest(StrictModel):
    session_id: UUID
    chunk_index: int = Field(ge=0, le=1_000_000)
    start_sample: int = Field(default=0, ge=0, le=16_000 * 86400)
    language: str | None = Field(default=None, pattern=r"^[a-z]{2,3}$")
    mode: Literal["window", "recording"] = "window"


def read_pcm(data: bytes) -> bytes:
    """Validate actual decoded length, not just an untrusted WAV duration."""
    if len(data) > MAX_AUDIO_BYTES:
        raise ValueError("Audio exceeds the 120 second input limit")
    try:
        with wave.open(io.BytesIO(data), "rb") as source:
            if (
                source.getnchannels(),
                source.getsampwidth(),
                source.getframerate(),
                source.getcomptype(),
            ) != (1, 2, 16000, "NONE"):
                raise ValueError("Expected mono 16-bit PCM WAV at 16000 Hz")
            frames = source.getnframes()
            if not 1600 <= frames <= 16000 * MAX_AUDIO_SECONDS:
                raise ValueError("Audio duration must be between 0.1 and 120 seconds")
            pcm = source.readframes(frames)
            if len(pcm) != frames * 2:
                raise ValueError("Truncated WAV data")
            return pcm
    except (wave.Error, EOFError) as exc:
        raise ValueError("Invalid PCM WAV") from exc


def event_id(kind: str, request: AudioRequest, data: bytes) -> str:
    digest = hashlib.sha256(request.model_dump_json().encode() + data).hexdigest()
    return f"{kind}:{digest}"


class PlanRequest(StrictModel):
    request_id: UUID
    # Submit committed text only. A transcript is data, not tool authorization.
    transcript: str = Field(min_length=1, max_length=12000)
    tools: list[Literal["create_note", "create_reminder", "create_calendar_event"]] = (
        Field(default_factory=list, max_length=3)
    )

    @field_validator("transcript")
    @classmethod
    def bound_context(cls, text: str) -> str:
        # A byte bound also covers byte-fallback tokenization of multilingual text.
        if len(text.encode("utf-8")) > 12000:
            raise ValueError("Transcript must fit within 12000 UTF-8 bytes")
        return text


class CategoryDefinition(StrictModel):
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,59}$")
    name: str = Field(min_length=1, max_length=40)
    description: str = Field(min_length=1, max_length=1000)


class MetadataRequest(StrictModel):
    request_id: UUID
    transcript: str = Field(min_length=1, max_length=12000)
    excerpts: bool = False
    categories: list[CategoryDefinition] | None = Field(default=None, max_length=32)

    @field_validator("transcript")
    @classmethod
    def bound_context(cls, text: str) -> str:
        if not text.strip() or len(text.encode("utf-8")) > 12000:
            raise ValueError("Supply nonempty text within 12000 UTF-8 bytes")
        return text


class Mention(StrictModel):
    kind: Literal["person", "project", "topic"]
    name: str = Field(min_length=1, max_length=100)
    evidence: str = Field(min_length=1, max_length=500)


class Decision(StrictModel):
    text: str = Field(min_length=1, max_length=500)
    evidence: str = Field(min_length=1, max_length=500)


class RecordingMetadata(StrictModel):
    titles: list[Annotated[str, Field(min_length=1, max_length=40)]] = Field(
        min_length=1, max_length=3
    )
    tags: list[str] = Field(max_length=6)
    category: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{0,59}$")
    summary: str = Field(max_length=1200)
    entities: list[Mention] = Field(default_factory=list, max_length=12)
    decisions: list[Decision] = Field(default_factory=list, max_length=8)

    @field_validator("titles", "tags")
    @classmethod
    def clean_labels(cls, labels: list[str]) -> list[str]:
        result = []
        for label in labels:
            label = " ".join(label.split())
            if not label or len(label) > 80:
                raise ValueError("Labels must contain 1–80 characters")
            if label.casefold() not in {item.casefold() for item in result}:
                result.append(label)
        return result


class Proposal(StrictModel):
    tool: Literal["create_note", "create_reminder", "create_calendar_event"]
    title: str = Field(min_length=1, max_length=200)
    details: str = Field(max_length=2000)
    # Leave ambiguous dates in details for the phone/user to resolve.
    evidence: str = Field(min_length=1, max_length=1000)


class Plan(StrictModel):
    summary: str = Field(max_length=2000)
    category: Literal["meeting", "idea", "personal", "other"]
    proposals: list[Proposal] = Field(max_length=8)


def validate_plan(plan: Plan, request: PlanRequest) -> Plan:
    for proposal in plan.proposals:
        if proposal.tool not in request.tools:
            raise ValueError("Model proposed an unavailable tool")
        if proposal.evidence not in request.transcript:
            raise ValueError("Model evidence is not present in the transcript")
    return plan

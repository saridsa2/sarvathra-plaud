"""Read-only answers grounded in one recording, with verified source references."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Literal
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import Field, ValidationError, model_validator

from .contracts import MAX_JSON_BYTES, StrictModel


class ChatSegment(StrictModel):
    recording_id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=80)
    id: int = Field(ge=0, le=100000)
    start: float = Field(ge=0)
    text: str = Field(min_length=1, max_length=12000)


class ChatMessage(StrictModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(StrictModel):
    request_id: UUID
    question: str = Field(min_length=1, max_length=2000)
    segments: list[ChatSegment] = Field(min_length=1, max_length=500)
    excerpts: bool = False
    total_recordings: int = Field(default=1, ge=1, le=100000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=8)
    workflow_context: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def bound_context(self):
        text = (
            self.question
            + "".join(s.text + s.title for s in self.segments)
            + "".join(m.content for m in self.history)
            + self.workflow_context
        )
        if not self.question.strip() or len(text.encode("utf-8")) > 12000:
            raise ValueError("Chat context exceeds 12000 UTF-8 bytes")
        if len({s.id for s in self.segments}) != len(self.segments):
            raise ValueError("Duplicate segment IDs")
        return self


class Evidence(StrictModel):
    segment_id: int
    quote: str = Field(min_length=1, max_length=600)


class ModelAnswer(StrictModel):
    answer: str = Field(min_length=1, max_length=4000)
    evidence: list[Evidence] = Field(max_length=6)


class ChatSource(StrictModel):
    recording_id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=80)
    segment_id: int = Field(ge=0)
    start: float = Field(ge=0)
    quote: str = Field(min_length=1, max_length=600)


class ChatAnswer(StrictModel):
    answer: str = Field(min_length=1, max_length=4000)
    sources: list[ChatSource] = Field(max_length=6)


def ground_answer(answer: ModelAnswer, request: ChatRequest) -> ChatAnswer:
    segments = {segment.id: segment for segment in request.segments}
    sources = []
    for evidence in answer.evidence:
        segment = segments.get(evidence.segment_id)
        if (
            segment is None
            or not evidence.quote.strip()
            or evidence.quote not in segment.text
        ):
            raise ValueError("Unsupported source reference")
        source = ChatSource(
            recording_id=segment.recording_id,
            title=segment.title,
            segment_id=segment.id,
            start=segment.start,
            quote=evidence.quote,
        )
        if source not in sources:
            sources.append(source)
    return ChatAnswer(
        answer=answer.answer if sources else "I couldn’t find that in your recordings.",
        sources=sources,
    )


def attach_chat(api, authorize, body, infer, token, chat, start=None, result=None):
    def sign(payload):
        return hmac.new(
            token.encode(), ("recording-chat:" + payload).encode(), hashlib.sha256
        ).hexdigest()

    @api.post("/v1/recordings/chat", dependencies=[Depends(authorize)])
    async def ask(request: Request):
        if chat is None:
            raise HTTPException(503, "Recording chat is unavailable")
        try:
            params = ChatRequest.model_validate_json(
                await body(request, MAX_JSON_BYTES)
            )
        except ValidationError:
            raise HTTPException(
                422, "Supply a question and a transcript within the chat limit"
            ) from None
        if start is not None:
            call = await infer(start, params.model_dump(mode="json"))
            payload = base64.urlsafe_b64encode(
                json.dumps(
                    {
                        "call": call,
                        "request_id": str(params.request_id),
                        "expires": int(time.time()) + 600,
                    }
                ).encode()
            ).decode()
            return JSONResponse(
                {"ticket": payload + "." + sign(payload)}, status_code=202
            )
        output = await infer(chat, params.model_dump(mode="json"))
        try:
            checked = ChatAnswer.model_validate(output)
            # Check references again at the gateway for synchronous implementations.
            for source in checked.sources:
                if not any(
                    s.id == source.segment_id
                    and s.recording_id == source.recording_id
                    and s.title == source.title
                    and s.start == source.start
                    and source.quote in s.text
                    for s in params.segments
                ):
                    raise ValueError("Invalid source")
            if not checked.sources:
                checked.answer = "I couldn’t find that in your recordings."
        except (ValidationError, ValueError):
            raise HTTPException(502, "Answer could not be verified") from None
        return {"request_id": str(params.request_id), **checked.model_dump()}

    @api.get("/v1/recordings/chat/result", dependencies=[Depends(authorize)])
    async def poll(ticket: str):
        if result is None:
            raise HTTPException(404, "Chat job not found")
        try:
            if len(ticket) > 2048:
                raise ValueError()
            payload, signature = ticket.split(".")
            if not secrets.compare_digest(sign(payload), signature):
                raise ValueError()
            job = json.loads(base64.urlsafe_b64decode(payload))
            if job["expires"] < time.time():
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            raise HTTPException(404, "Chat job not found or expired") from None
        try:
            output = await result(job["call"])
            checked = ChatAnswer.model_validate(output)
            if not checked.sources:
                checked.answer = "I couldn’t find that in your recordings."
        except TimeoutError:
            return JSONResponse({"ticket": ticket}, status_code=202)
        except Exception:  # noqa: BLE001 -- Keep model errors and transcript data private.
            raise HTTPException(503, "Answer unavailable; try again") from None
        return {"request_id": job["request_id"], **checked.model_dump()}

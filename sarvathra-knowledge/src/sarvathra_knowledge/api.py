import asyncio
import json
import os
import secrets
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .store import Store


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Segment(Strict):
    start: float = Field(ge=0, le=21601)
    end: float = Field(ge=0, le=21601)
    text: str = Field(max_length=12000)


class Mention(Strict):
    kind: Literal["person", "project", "topic"]
    name: str = Field(min_length=1, max_length=100)
    evidence: str = Field(min_length=1, max_length=500)


class Decision(Strict):
    text: str = Field(min_length=1, max_length=500)
    evidence: str = Field(min_length=1, max_length=500)


class Recording(Strict):
    id: UUID
    title: str = Field(min_length=1, max_length=200)
    tags: list[str] = Field(default_factory=list, max_length=12)
    summary: str = Field(default="", max_length=2000)
    source: str = Field(pattern=r"^sarvathra://recordings/[a-zA-Z0-9_.-]+$", max_length=300)
    transcription_model: str = Field(max_length=200)
    segments: list[Segment] = Field(min_length=1, max_length=20000)
    entities: list[Mention] = Field(default_factory=list, max_length=12)
    decisions: list[Decision] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def validate_recording(self):
        if sum(len(s.text) for s in self.segments) > 1000000 or any(
            s.end < s.start for s in self.segments
        ):
            raise ValueError("Invalid transcript")
        if any(not tag.strip() or len(tag) > 80 for tag in self.tags):
            raise ValueError("Invalid tags")
        return self


class ContextRequest(Strict):
    query: str = Field(min_length=1, max_length=1000)
    limit: int = Field(default=6, ge=1, le=10)
    budget: int = Field(default=12000, ge=500, le=24000)


def make_app(root: Path, token: str):
    if len(token) < 32:
        raise ValueError("Dedicated knowledge token required")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    store = Store(root)
    lock = asyncio.Lock()
    app.state.store = store

    @app.middleware("http")
    async def authorize(request, call_next):
        from fastapi.responses import JSONResponse

        if request.url.path != "/health" and not secrets.compare_digest(
            request.headers.get("authorization", ""), "Bearer " + token
        ):
            return JSONResponse({"error": "Unauthorized"}, status_code=401)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    async def parse(request, schema, maximum):
        body = bytearray()
        async for part in request.stream():
            body.extend(part)
            if len(body) > maximum:
                raise HTTPException(413, "Input too large")
        try:
            return schema.model_validate_json(body)
        except ValidationError:
            raise HTTPException(422, "Invalid knowledge input") from None

    @app.get("/health")
    async def health():
        return {"service": "sarvathra-knowledge", "okf_version": "0.2"}

    @app.post("/v1/recordings")
    async def ingest(request: Request):
        recording = await parse(request, Recording, 4 * 1024 * 1024)
        async with lock:
            return await asyncio.to_thread(store.ingest, recording.model_dump(mode="json"))

    @app.post("/v1/context")
    async def context(request: Request):
        query = await parse(request, ContextRequest, 8192)
        async with lock:
            return await asyncio.to_thread(store.context, query.query, query.limit, query.budget)

    @app.get("/v1/graph")
    async def graph():
        async with lock:
            return await asyncio.to_thread(store.graph)

    @app.post("/v1/reindex")
    async def reindex():
        async with lock:
            return await asyncio.to_thread(store.reindex)

    return app


def create_app():
    path = Path(
        os.environ.get(
            "SARVATHRA_KNOWLEDGE_CONFIG",
            str(Path.home() / "Library/Application Support/Sarvathra/knowledge/service.json"),
        )
    )
    config = json.loads(path.read_text())
    return make_app(Path(config["data_dir"]), config["token"])

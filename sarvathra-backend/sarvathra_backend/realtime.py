"""Cloudflare SFU egress receiver. Live hypotheses never authorize actions.

Wire contract: https://developers.cloudflare.com/realtime/sfu/features/media-transport-adapters/websocket-adapter/
Session/event storage is deliberately bounded and ephemeral in this single-user deployment.
"""

import asyncio
import contextlib
import io
import secrets
import time
import wave
from collections import deque
from dataclasses import dataclass, field
from uuid import uuid4

import av
import numpy as np
from fastapi import Depends, HTTPException, Request, WebSocket, WebSocketDisconnect
from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
from google.protobuf.message import DecodeError

descriptor = descriptor_pb2.FileDescriptorProto(
    name="cloudflare_packet.proto", syntax="proto3"
)
message = descriptor.message_type.add(name="Packet")
for name, number, kind in (
    ("sequenceNumber", 1, 13),
    ("timestamp", 2, 13),
    ("payload", 5, 12),
):
    message.field.add(name=name, number=number, type=kind, label=1)
pool = descriptor_pool.DescriptorPool()
pool.Add(descriptor)
Packet = message_factory.GetMessageClass(pool.FindMessageTypeByName("Packet"))


def decode_packet(data: bytes):
    if not 1 <= len(data) <= 32768:
        raise ValueError("Invalid packet size")
    packet = Packet()
    try:
        packet.ParseFromString(data)
    except DecodeError as exc:
        raise ValueError("Invalid protobuf packet") from exc
    if not packet.payload or len(packet.payload) % 4:
        raise ValueError("Expected complete stereo PCM16 frames")
    return packet


def pcm_wav(pcm: bytes) -> bytes:
    result = io.BytesIO()
    with wave.open(result, "wb") as target:
        target.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        target.writeframes(pcm)
    return result.getvalue()


@dataclass
class Stream:
    token: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    expires: float = field(default_factory=lambda: time.monotonic() + 3300)
    connected: bool = False
    sequence: int | None = None
    epoch: int = 0
    samples: int = 0
    last_window: int = 0
    cursor: int = 0
    pcm: bytearray = field(default_factory=bytearray)
    events: deque = field(default_factory=lambda: deque(maxlen=64))
    resampler: object = field(
        default_factory=lambda: av.AudioResampler(
            format="s16", layout="mono", rate=16000
        )
    )

    def emit(self, kind: str, **values):
        self.cursor += 1
        self.events.append(
            {"cursor": self.cursor, "type": kind, "epoch": self.epoch, **values}
        )

    def accept(self, packet):
        if self.sequence is not None:
            distance = (packet.sequenceNumber - self.sequence) & 0xFFFFFFFF
            if distance == 0 or distance >= 0x80000000:
                return None  # Replayed/old packet, including across sequence wrap.
            if distance != 1:
                self.epoch += 1
                self.pcm.clear()
                self.samples = self.last_window = 0
                self.resampler = av.AudioResampler(
                    format="s16", layout="mono", rate=16000
                )
                self.emit(
                    "audio.gap", missing_packets=distance - 1, backfill_required=True
                )
        self.sequence = packet.sequenceNumber
        values = np.frombuffer(packet.payload, dtype="<i2").reshape(1, -1)
        frame = av.AudioFrame.from_ndarray(values, format="s16", layout="stereo")
        frame.sample_rate = 48000
        for output in self.resampler.resample(frame):
            pcm = output.to_ndarray().astype("<i2", copy=False).tobytes()
            self.pcm.extend(pcm)
            self.samples += len(pcm) // 2
        # A rolling 12 s window, emitted every 3 s. Not finalized speech.
        if len(self.pcm) > 16000 * 2 * 12:
            del self.pcm[: len(self.pcm) - 16000 * 2 * 12]
        if self.samples - self.last_window < 16000 * 3:
            return None
        self.last_window = self.samples
        return self.epoch, self.samples - len(self.pcm) // 2, pcm_wav(bytes(self.pcm))


def attach_realtime(api, authorize, transcribe, warm):
    streams: dict[str, Stream] = {}

    def find(session_id):
        stream = streams.get(session_id)
        if stream is None or stream.expires <= time.monotonic():
            streams.pop(session_id, None)
            raise HTTPException(
                410, "Stream expired; start a new session and backfill from the phone"
            )
        return stream

    @api.post("/v1/realtime/sessions", dependencies=[Depends(authorize)])
    async def create_session(request: Request):
        for key in list(streams):
            if streams[key].expires <= time.monotonic():
                del streams[key]
        if len(streams) >= 2:
            raise HTTPException(429, "Close an existing stream first")
        # Reserve before awaiting so concurrent requests cannot exceed the bound.
        session_id, stream = str(uuid4()), Stream()
        streams[session_id] = stream
        try:
            await asyncio.wait_for(warm(), timeout=120)
        except Exception:  # noqa: BLE001 -- Never expose worker errors.
            streams.pop(session_id, None)
            raise HTTPException(
                503, "Transcriber is not ready; retain audio and retry"
            ) from None
        stream.expires = time.monotonic() + 3300
        # The trusted Worker uses this URL when creating the SFU adapter. Keep it
        # out of frontend responses/logs. It is scoped to one expiring stream.
        host = request.url.netloc
        return {
            "session_id": session_id,
            "ready": True,
            "expires_in": 3300,
            "ingress_url": f"wss://{host}/v1/realtime/ingest/{session_id}?token={stream.token}",
        }

    @api.get(
        "/v1/realtime/sessions/{session_id}/events", dependencies=[Depends(authorize)]
    )
    async def events(session_id: str, after: int = 0):
        stream = find(session_id)
        oldest = stream.events[0]["cursor"] if stream.events else stream.cursor + 1
        return {
            "session_id": session_id,
            "cursor": stream.cursor,
            "connected": stream.connected,
            "backfill_required": after < oldest - 1,
            "events": [event for event in stream.events if event["cursor"] > after],
        }

    @api.delete("/v1/realtime/sessions/{session_id}", dependencies=[Depends(authorize)])
    async def close(session_id: str):
        stream = streams.pop(session_id, None)
        if stream:
            stream.expires = 0
        return {"closed": True}

    @api.websocket("/v1/realtime/ingest/{session_id}")
    async def receive(ws: WebSocket, session_id: str):
        try:
            stream = find(session_id)
        except HTTPException:
            await ws.close(code=1008)
            return
        if stream.connected or not secrets.compare_digest(
            ws.query_params.get("token", ""), stream.token
        ):
            await ws.close(code=1008)
            return
        await ws.accept()
        stream.connected = True
        queue: asyncio.Queue = asyncio.Queue(maxsize=1)

        async def process():
            while (window := await queue.get()) is not None:
                epoch, start_sample, data = window
                try:
                    result = await asyncio.wait_for(transcribe(data, None), timeout=90)
                    for segment in result["segments"]:
                        segment["start"] += start_sample / 16000
                        segment["end"] += start_sample / 16000
                    # The epoch disambiguates timelines after missing packets.
                    stream.emit(
                        "transcript.partial",
                        epoch=epoch,
                        event_id=f"{session_id}:{epoch}:{start_sample}:{len(data)}",
                        start_sample=start_sample,
                        agent_eligible=False,
                        **result,
                    )
                except Exception:  # noqa: BLE001 -- Redact inference failures.
                    stream.emit("inference.error", backfill_required=True)

        worker = asyncio.create_task(process())
        try:
            while stream.expires > time.monotonic():
                data = await asyncio.wait_for(
                    ws.receive_bytes(),
                    timeout=min(30, stream.expires - time.monotonic()),
                )
                window = stream.accept(decode_packet(data))
                if window:
                    if queue.full():
                        queue.get_nowait()
                        stream.emit("inference.lag", backfill_required=True)
                    queue.put_nowait(window)
        except (WebSocketDisconnect, TimeoutError):
            pass
        except (ValueError, KeyError):
            await ws.close(code=1003)
        finally:
            stream.connected = False
            stream.emit("stream.disconnected")
            # Flush the trailing provisional window; never promote it to final.
            if stream.pcm and stream.samples != stream.last_window:
                if queue.full():
                    queue.get_nowait()
                queue.put_nowait(
                    (
                        stream.epoch,
                        stream.samples - len(stream.pcm) // 2,
                        pcm_wav(bytes(stream.pcm)),
                    )
                )
                stream.last_window = stream.samples
            try:
                await asyncio.wait_for(queue.put(None), timeout=95)
                await asyncio.wait_for(worker, timeout=95)
            except (TimeoutError, asyncio.CancelledError):
                worker.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await worker
                stream.emit("inference.interrupted", backfill_required=True)
            with contextlib.suppress(RuntimeError):
                await ws.close()

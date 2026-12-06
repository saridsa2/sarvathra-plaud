import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { LiveController, type Env } from "../src/index.ts";

const id = "3a2ca83f-48c7-4884-a606-116f1d1f7f49";
const modalId = "524688f6-a854-46a7-ad15-bac52c7b8b6d";
const token = "test-client-credential".repeat(3);
const env = {
  CLIENT_TOKEN: token, CF_SFU_APP_ID: "test-app", CF_SFU_APP_SECRET: "secret-cf",
  MODAL_TOKEN: "secret-modal", MODAL_ORIGIN: "https://example.modal.run",
} as Env;
const sdp = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\na=rtpmap:111 opus/48000/2\r\n";
const offer = { mid: "0", sessionDescription: { type: "offer", sdp } };

function fixture() {
  const records = new Map<string, any>();
  let alarm: number | null = null;
  const state = { storage: {
    get: async (key: string) => structuredClone(records.get(key)),
    put: async (key: string, value: any) => { records.set(key, structuredClone(value)); },
    list: async () => structuredClone(records),
    delete: async (key: string) => records.delete(key),
    setAlarm: async (value: number) => { alarm = value; },
    deleteAlarm: async () => { alarm = null; },
  } };
  const controller = new LiveController(state as any, env);
  const request = (suffix = "", method = "POST", body?: unknown) => controller.fetch(
    new Request(`https://edge.test/v1/live/sessions${suffix}`, {
      method, headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { records, controller, request, getAlarm: () => alarm };
}

function upstream(t: any, failAdapter = false, failClose = false) {
  const calls: { path: string; method: string; body?: any }[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    const path = url.pathname;
    const body = options.body ? JSON.parse(options.body as string) : undefined;
    calls.push({ path, method: options.method!, body });
    if (path === "/v1/realtime/sessions") return Response.json({
      session_id: modalId, expires_in: 3300,
      ingress_url: `wss://example.modal.run/v1/realtime/ingest/${modalId}?token=secret-ingress`,
    });
    if (path.endsWith("/sessions/new")) { assert.equal(body, undefined); return Response.json({ sessionId: "cf-session-0123456789" }); }
    if (path.endsWith("/tracks/new")) return Response.json({ tracks: [{ mid: "0", trackName: "recorder" }], sessionDescription: { type: "answer", sdp: "answer" } });
    if (path.endsWith("/adapters/websocket/new")) return Response.json({ tracks: [failAdapter
      ? { errorCode: "websocket_handshake_failed", endpoint: "secret-ingress" }
      : { adapterId: "adapter-test", endpoint: "secret-ingress" }] });
    if (path.endsWith("/adapters/websocket/close")) return Response.json({ tracks: [{ adapterId: "adapter-test", ...(failClose ? { errorCode: "temporary_error" } : {}) }] });
    if (path.endsWith("/tracks/close")) return Response.json({ tracks: [{ mid: "0" }] });
    if (path.endsWith("/events")) return Response.json({ cursor: 1, connected: true, backfill_required: false, events: [{ type: "transcript.partial", agent_eligible: false }] });
    if (options.method === "DELETE") return Response.json({ closed: true });
    throw new Error("Unexpected upstream path");
  });
  return calls;
}

test("authentication rejects before reaching storage or upstream", async () => {
  const restricted = { ...env, LIVE: { idFromName: () => { throw new Error("Reached storage"); } } } as any;
  assert.equal((await worker.fetch(new Request("https://edge.test/v1/live/sessions", { method: "POST" }), restricted)).status, 401);
  assert.equal((await worker.fetch(new Request("https://edge.test/health"), restricted)).status, 200);
});

test("retries reuse allocations, secrets stay server-side, stop is idempotent", async t => {
  const calls = upstream(t);
  const f = fixture();
  const results = await Promise.all([f.request("", "POST", { session_id: id }), f.request("", "POST", { session_id: id })]);
  assert.deepEqual(results.map(r => r.status), [201, 200]);
  assert.equal(calls.filter(c => c.path.endsWith("/sessions/new")).length, 1);
  assert.ok(f.getAlarm());
  assert.equal((await f.request(`/${id}/start`)).status, 409);
  const response = await f.request(`/${id}/offer`, "POST", offer);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sessionDescription: { type: "answer", sdp: "answer" } });
  assert.equal((await f.request(`/${id}/offer`, "POST", offer)).status, 200);
  assert.equal(calls.filter(c => c.path.endsWith("/tracks/new")).length, 1);
  const start = await f.request(`/${id}/start`);
  assert.equal(start.status, 200);
  assert.equal((await f.request(`/${id}/start`)).status, 200);
  assert.equal(calls.filter(c => c.path.endsWith("/adapters/websocket/new")).length, 1);
  assert.ok(!JSON.stringify(await start.json()).includes("secret"));
  const event = await (await f.request(`/${id}/events`, "GET")).json();
  assert.equal(event.session_id, id);
  assert.equal(event.events[0].agent_eligible, false);
  assert.equal((await f.request(`/${id}`, "DELETE")).status, 200);
  assert.equal((await f.request(`/${id}`, "DELETE")).status, 200);
  assert.equal(calls.filter(c => c.path.endsWith("/adapters/websocket/close")).length, 1);
  assert.equal((await f.request("", "POST", { session_id: id })).status, 410);
});

test("per-track adapter errors clean up known resources without leaking endpoints", async t => {
  const calls = upstream(t, true);
  const f = fixture();
  await f.request("", "POST", { session_id: id });
  await f.request(`/${id}/offer`, "POST", offer);
  const response = await f.request(`/${id}/start`);
  assert.equal(response.status, 502);
  assert.ok(!(await response.text()).includes("secret"));
  assert.ok(calls.some(c => c.path.endsWith("/tracks/close")));
  assert.ok(calls.some(c => c.method === "DELETE"));
  assert.equal(f.records.get(`session:${id}`).phase, "closed");
});

test("failed cleanup retains adapter allocation and schedules bounded retry", async t => {
  upstream(t, false, true);
  const f = fixture();
  await f.request("", "POST", { session_id: id });
  await f.request(`/${id}/offer`, "POST", offer);
  await f.request(`/${id}/start`);
  f.records.get(`session:${id}`).expires = 0;
  assert.equal((await f.request(`/${id}`, "DELETE")).status, 202);
  assert.equal(f.records.get(`session:${id}`).adapterId, "adapter-test");
  assert.ok(f.getAlarm()! > Date.now() + 50000);
});

test("expired lease is cleaned by durable alarm; old records are removed", async t => {
  upstream(t);
  const f = fixture();
  await f.request("", "POST", { session_id: id });
  f.records.get(`session:${id}`).lease = 0;
  await f.controller.alarm();
  assert.equal(f.records.get(`session:${id}`).phase, "closed");
  f.records.get(`session:${id}`).closedAt = 0;
  await f.controller.alarm();
  assert.equal(f.records.size, 0);
  assert.equal(f.getAlarm(), null);
});

test("unexpected Modal redirect cannot receive service credentials", async t => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async () => {
    count++;
    return new Response(null, { status: 303, headers: { Location: "https://other.test/leak" } });
  });
  const f = fixture();
  const response = await f.request("", "POST", { session_id: id });
  assert.equal(response.status, 502);
  assert.equal(count, 1);
});

test("video, arbitrary endpoints and invalid cursors never reach publication", async t => {
  const calls = upstream(t);
  const f = fixture();
  assert.equal((await f.request("", "POST", { session_id: id, endpoint: "wss://other.test" })).status, 400);
  assert.equal((await f.request("", "POST", { session_id: [id] })).status, 400);
  await f.request("", "POST", { session_id: id });
  assert.equal((await f.request(`/${id}/offer`, "POST", { ...offer, sessionDescription: { type: "offer", sdp: sdp + "m=video 9 UDP/TLS/RTP/SAVPF 96\r\n" } })).status, 400);
  assert.equal((await f.request(`/${id}/events?after=-1`, "GET")).status, 400);
  assert.equal(calls.filter(c => c.path.endsWith("/tracks/new")).length, 0);
});

test("already closed tracks and expired CF sessions do not retry cleanup forever", async t => {
  for (const expired of [false, true]) {
    t.mock.restoreAll();
    t.mock.method(globalThis, "fetch", async () => expired
      ? Response.json({ errorCode: "session_error" }, { status: 410 })
      : Response.json({ tracks: [{ mid: "0", errorCode: "close_track_error" }] }));
    const f = fixture();
    f.records.set(`session:${id}`, { id, phase: "published", expires: 0, lease: 0, cfId: "cf-test", mid: "0" });
    assert.equal((await f.request(`/${id}`, "DELETE")).status, 200);
    assert.equal(f.records.get(`session:${id}`).phase, "closed");
  }
});

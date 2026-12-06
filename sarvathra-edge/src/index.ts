/** Private development controller. Audio travels directly through the SFU. */
import { batch } from "./batch.ts";
import { processing } from "./processing.ts";
import type { PushEnv } from "./push.ts";
export { Workflows } from "./workflows/engine.ts";
export { AskJobs } from "./askJobs.ts";
export interface Env extends PushEnv {
  WORKFLOWS: DurableObjectNamespace;
  PUBLIC_ORIGIN: string;
  CONNECTOR_ENCRYPTION_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  NOTION_CLIENT_ID?: string;
  NOTION_CLIENT_SECRET?: string;
  ASK_JOBS: DurableObjectNamespace;
  LIVE: DurableObjectNamespace;
  CLIENT_TOKEN: string;
  CF_SFU_APP_ID: string;
  CF_SFU_APP_SECRET: string;
  INFERENCE_TOKEN: string;
  INFERENCE_ORIGIN: string;
  INFERENCE_PROVIDER?: string;
  MODAL_TOKEN: string;
  MODAL_ORIGIN: string;
}

class Fault extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

class UpstreamFault extends Fault {
  upstreamStatus: number;
  code?: string;
  constructor(status: number, code: unknown) {
    super(502, `Audio transport request failed (${status})`);
    this.upstreamStatus = status;
    this.code = typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : undefined;
  }
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function authorized(request: Request, env: Env): Promise<boolean> {
  if (!env.CLIENT_TOKEN || env.CLIENT_TOKEN.length < 32) return false;
  const provided = request.headers.get("Authorization") ?? "";
  if (provided.length > 512) return false;
  const digest = async (text: string) => new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
  const [a, b] = await Promise.all([digest(provided), digest(`Bearer ${env.CLIENT_TOKEN}`)]);
  return a.reduce((difference, byte, index) => difference | (byte ^ b[index]), 0) === 0;
}

async function readJson(request: Request): Promise<any> {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    throw new Fault(415, "Use application/json");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new Fault(400, "A JSON body is required");
  const parts: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 65536) {
      await reader.cancel();
      throw new Fault(413, "Request is too large");
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Fault(400, "Invalid JSON"); }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Phase = "preparing" | "ready" | "publishing" | "published" | "attaching" | "streaming" | "closing" | "closed";
interface Session {
  id: string;
  phase: Phase;
  expires: number;
  lease: number;
  modalId?: string;
  ingress?: string;
  cfId?: string;
  mid?: string;
  adapterId?: string;
  offerHash?: string;
  answer?: { type: "answer"; sdp: string };
  closedAt?: number;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path === "/health") {
      return json({ service: "sarvathra-edge", protocol: 1, inference: env.INFERENCE_PROVIDER ?? "unconfigured" });
    }
    if (/^\/v1\/integrations\/(google-calendar|notion)\/callback$/.test(path) && request.method === "GET") return env.WORKFLOWS.get(env.WORKFLOWS.idFromName("private-installation-v1")).fetch(request);
    if (!await authorized(request, env)) return json({ error: "Unauthorized" }, 401);
    if (path.startsWith('/v1/processing/') || path.startsWith('/v1/knowledge/')) return processing(request, env);
    if (path === "/v1/categories" || path === "/v1/skills" || path.startsWith("/v1/skills/") || path === "/v1/integrations" || path.startsWith("/v1/integrations/") || path === "/v1/workflows" || path.startsWith("/v1/workflows/")) return env.WORKFLOWS.get(env.WORKFLOWS.idFromName("private-installation-v1")).fetch(request);
    if (path.startsWith("/v1/ask/")) return env.ASK_JOBS.get(env.ASK_JOBS.idFromName("private-installation-v1")).fetch(request);
    if (path.startsWith("/v1/audio/")) return batch(request, env);
    if (!path.startsWith("/v1/live/sessions")) return json({ error: "Not found" }, 404);
    // One bounded controller for this private installation. No client-selected
    // object names or upstream URLs; the device only sees its public session ID.
    if (env.INFERENCE_PROVIDER === "mac") return json({ error: "Realtime is not enabled for local processing" }, 503);
    return env.LIVE.get(env.LIVE.idFromName("private-installation-v1")).fetch(request);
  },
};

export class LiveController {
  private state: DurableObjectState;
  private env: Env;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(state: DurableObjectState, env: Env) { this.state = state; this.env = env; }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.pending.then(operation, operation);
    this.pending = next.catch(() => undefined);
    return next;
  }

  async fetch(request: Request): Promise<Response> {
    return this.serialize(async () => {
      try { return await this.route(request); }
      catch (error) {
        // Upstream responses can contain scoped URLs. Never return/log them.
        return json({ error: error instanceof Fault ? error.message : "Service unavailable; retain audio and retry" },
          error instanceof Fault ? error.status : 503);
      } finally { await this.schedule(); }
    });
  }

  private async save(session: Session): Promise<void> {
    await this.state.storage.put(`session:${session.id}`, session);
  }

  private async request(service: "cf" | "modal", path: string, method: string, body?: unknown): Promise<any> {
    const origin = service === "cf"
      ? `https://rtc.live.cloudflare.com/v1/apps/${this.env.CF_SFU_APP_ID}`
      : this.env.MODAL_ORIGIN;
    let url = new URL(origin + path);
    const auth = service === "cf" ? this.env.CF_SFU_APP_SECRET : this.env.MODAL_TOKEN;
    const signal = AbortSignal.timeout(service === "cf" ? 30000 : 150000);
    for (let redirects = 0; redirects < 12; redirects++) {
      const response = await fetch(url, {
        method, redirect: "manual", signal,
        headers: { Authorization: `Bearer ${auth}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (service === "modal" && response.status === 303) {
        const location = response.headers.get("Location");
        if (!location) throw new Fault(502, "Invalid inference redirect");
        const next = new URL(location, url);
        if (next.origin !== new URL(origin).origin) throw new Fault(502, "Invalid inference redirect");
        await response.body?.cancel();
        url = next; method = "GET"; body = undefined;
        continue;
      }
      if (!response.ok) {
        if (service === "cf") {
          let data: any;
          try { data = await response.json(); } catch { /* no diagnostic body */ }
          throw new UpstreamFault(response.status, data?.errorCode);
        }
        await response.body?.cancel();
        if (service === "modal" && response.status === 410) throw new Fault(410, "Inference session expired; reconnect and backfill audio");
        if (service === "modal" && response.status === 429) throw new Fault(429, "Inference capacity is busy; retain audio and retry");
        throw new Fault(502, `Inference request failed (${response.status})`);
      }
      const data: any = await response.json();
      if (data.errorCode) throw new Fault(502, "Audio transport rejected the operation");
      return data;
    }
    throw new Fault(504, "Inference preparation timed out; retain audio");
  }

  private async route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/v1/live/sessions" && request.method === "POST") {
      const body = await readJson(request);
      if (!body || Object.keys(body).join() !== "session_id" || typeof body.session_id !== "string" || !UUID.test(body.session_id)) {
        throw new Fault(400, "Supply a new UUID v4 as session_id");
      }
      return this.prepare(body.session_id);
    }
    const match = url.pathname.match(/^\/v1\/live\/sessions\/([^/]+)(?:\/(offer|start|events|heartbeat))?$/);
    if (!match || !UUID.test(match[1])) throw new Fault(404, "Not found");
    const session = await this.state.storage.get<Session>(`session:${match[1]}`);
    if (!session) throw new Fault(404, "Unknown session");
    const action = match[2];
    if (!action && request.method === "DELETE") {
      const complete = await this.cleanup(session);
      return json({ session_id: session.id, closed: complete, state: session.phase }, complete ? 200 : 202);
    }
    if (session.phase === "closed" || session.phase === "closing" || Date.now() >= Math.min(session.lease, session.expires)) {
      await this.cleanup(session);
      throw new Fault(410, "Session ended; create a new session and backfill audio");
    }
    if (action === "offer" && request.method === "POST") return this.publish(session, await readJson(request));
    if (action === "start" && request.method === "POST") return this.attach(session);
    if (action === "heartbeat" && request.method === "POST") {
      session.lease = Math.min(Date.now() + 120000, session.expires);
      await this.save(session);
      return json(this.publicState(session));
    }
    if (action === "events" && request.method === "GET") {
      const after = url.searchParams.get("after") ?? "0";
      if (!/^\d{1,10}$/.test(after)) throw new Fault(400, "Invalid event cursor");
      if (!session.modalId) throw new Fault(409, "Session is not ready");
      const data = await this.request("modal", `/v1/realtime/sessions/${session.modalId}/events?after=${after}`, "GET");
      session.lease = Math.min(Date.now() + 120000, session.expires);
      await this.save(session);
      return json({ session_id: session.id, cursor: data.cursor, connected: data.connected,
        backfill_required: data.backfill_required, events: data.events });
    }
    throw new Fault(404, "Not found");
  }

  private publicState(session: Session) {
    return { session_id: session.id, state: session.phase, expires_at: new Date(session.expires).toISOString(),
      heartbeat_seconds: 30, ice_servers: [{ urls: "stun:stun.cloudflare.com:3478" }] };
  }

  private async prepare(id: string): Promise<Response> {
    const previous = await this.state.storage.get<Session>(`session:${id}`);
    if (previous) {
      if (["ready", "published", "streaming"].includes(previous.phase) && Date.now() < Math.min(previous.lease, previous.expires)) {
        return json(this.publicState(previous));
      }
      await this.cleanup(previous);
      throw new Fault(410, "This attempt ended; use a new session_id");
    }
    const records = await this.state.storage.list<Session>({ prefix: "session:" });
    if (records.size >= 32 || [...records.values()].filter(s => s.phase !== "closed").length >= 2) {
      throw new Fault(429, "Close an existing session first");
    }
    const session: Session = { id, phase: "preparing", expires: Date.now() + 3300000, lease: Date.now() + 180000 };
    await this.save(session);
    await this.schedule(); // Cleanup survives client disappearance or object eviction.
    try {
      const modal = await this.request("modal", "/v1/realtime/sessions", "POST");
      if (typeof modal.session_id === "string" && UUID.test(modal.session_id)) {
        session.modalId = modal.session_id;
        await this.save(session);
      }
      const endpoint = new URL(modal.ingress_url);
      if (!session.modalId || !Number.isFinite(modal.expires_in) || modal.expires_in < 60 || endpoint.protocol !== "wss:" || endpoint.host !== new URL(this.env.MODAL_ORIGIN).host ||
        endpoint.pathname !== `/v1/realtime/ingest/${session.modalId}` || !endpoint.searchParams.get("token")) {
        throw new Fault(502, "Invalid inference session");
      }
      session.ingress = endpoint.toString();
      session.expires = Date.now() + Math.min(3300, modal.expires_in) * 1000;
      await this.save(session);
      // The CF API distinguishes an absent body from {} here.
      const cf = await this.request("cf", "/sessions/new", "POST");
      if (typeof cf.sessionId !== "string" || !/^[a-zA-Z0-9_-]{10,128}$/.test(cf.sessionId)) throw new Fault(502, "Invalid transport session");
      session.cfId = cf.sessionId;
      session.phase = "ready";
      session.lease = Math.min(Date.now() + 180000, session.expires);
      await this.save(session);
      return json(this.publicState(session), 201);
    } catch (error) { await this.cleanup(session); throw error; }
  }

  private async publish(session: Session, body: any): Promise<Response> {
    if (!body || Object.keys(body).sort().join() !== "mid,sessionDescription" ||
      typeof body.mid !== "string" || !/^[a-zA-Z0-9_-]{1,32}$/.test(body.mid) ||
      body.sessionDescription?.type !== "offer" || typeof body.sessionDescription.sdp !== "string") {
      throw new Fault(400, "Supply the audio offer and transceiver mid");
    }
    const sdp = body.sessionDescription.sdp as string;
    const media = sdp.match(/^m=.+$/gm) ?? [];
    if (sdp.length > 60000 || media.length !== 1 || !media[0].startsWith("m=audio ") ||
      !/^a=rtpmap:\d+ opus\/48000\/2\r?$/im.test(sdp) ||
      !sdp.split(/\r?\n/).includes(`a=mid:${body.mid}`)) {
      throw new Fault(400, "Publish one Opus audio track");
    }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.mid + "\n" + sdp))))
      .map(byte => byte.toString(16).padStart(2, "0")).join("");
    if (session.answer && hash === session.offerHash) return json({ sessionDescription: session.answer });
    if (session.phase !== "ready") throw new Fault(409, "Offer cannot be replaced; reconnect with a new session");
    session.phase = "publishing"; session.mid = body.mid; session.offerHash = hash;
    await this.save(session);
    try {
      const response = await this.request("cf", `/sessions/${session.cfId}/tracks/new`, "POST", {
        sessionDescription: { type: "offer", sdp },
        tracks: [{ location: "local", mid: body.mid, trackName: "recorder" }],
      });
      if (response.tracks?.length !== 1 || response.tracks[0].errorCode ||
        response.sessionDescription?.type !== "answer" || typeof response.sessionDescription.sdp !== "string" ||
        response.requiresImmediateRenegotiation === true) throw new Fault(502, "Audio publication failed; reconnect");
      session.answer = response.sessionDescription;
      session.phase = "published";
      await this.save(session);
      return json({ sessionDescription: session.answer });
    } catch (error) { await this.cleanup(session); throw error; }
  }

  private async attach(session: Session): Promise<Response> {
    if (session.phase === "streaming") return json(this.publicState(session));
    if (session.phase !== "published") throw new Fault(409, "Publish audio and complete the connection first");
    session.phase = "attaching";
    await this.save(session);
    try {
      const response = await this.request("cf", "/adapters/websocket/new", "POST", {
        tracks: [{ location: "remote", sessionId: session.cfId, trackName: "recorder", endpoint: session.ingress, outputCodec: "pcm" }],
      });
      const track = response.tracks?.[0];
      if (typeof track?.adapterId === "string") { session.adapterId = track.adapterId; await this.save(session); }
      if (response.tracks?.length !== 1 || track?.errorCode || !session.adapterId) throw new Fault(502, "Audio bridge failed; reconnect");
      session.phase = "streaming";
      session.lease = Math.min(Date.now() + 120000, session.expires);
      await this.save(session);
      return json(this.publicState(session));
    } catch (error) { await this.cleanup(session); throw error; }
  }

  private async cleanup(session: Session): Promise<boolean> {
    if (session.phase === "closed") return true;
    session.phase = "closing";
    await this.save(session);
    // Each known allocation is retained until its close is acknowledged. A
    // failed/uncertain create is never retried, preventing duplicate adapters.
    if (session.adapterId) {
      try {
        const result = await this.request("cf", "/adapters/websocket/close", "POST", { tracks: [{ adapterId: session.adapterId }] });
        const item = result.tracks?.find((track: any) => track.adapterId === session.adapterId);
        if (item && !item.errorCode) { delete session.adapterId; await this.save(session); }
      } catch { /* alarm retries */ }
    }
    if (session.cfId && session.mid) {
      try {
        const result = await this.request("cf", `/sessions/${session.cfId}/tracks/close`, "PUT", { tracks: [{ mid: session.mid }], force: true });
        const item = result.tracks?.find((track: any) => track.mid === session.mid);
        if (item && (!item.errorCode || item.errorCode === "close_track_error")) { delete session.mid; await this.save(session); }
      } catch (error) {
        // A gone SFU session has no live tracks. Other failures stay pending.
        if (error instanceof UpstreamFault && error.upstreamStatus === 410 && error.code === "session_error") {
          delete session.mid;
          await this.save(session);
        }
      }
    }
    if (session.modalId) {
      try {
        await this.request("modal", `/v1/realtime/sessions/${session.modalId}`, "DELETE");
        delete session.modalId; delete session.ingress;
        await this.save(session);
      } catch { /* alarm retries */ }
    }
    if (!session.adapterId && !session.mid && !session.modalId) {
      session.phase = "closed"; session.closedAt = Date.now();
      delete session.answer; delete session.ingress; delete session.cfId;
    }
    session.lease = Date.now() + 60000;
    await this.save(session);
    return session.phase === "closed";
  }

  private async schedule(): Promise<void> {
    const records = await this.state.storage.list<Session>({ prefix: "session:" });
    const deadlines = [...records.values()].map(session => session.phase === "closed"
      ? session.closedAt! + 3600000 : session.phase === "closing" ? session.lease : Math.min(session.lease, session.expires));
    if (deadlines.length) await this.state.storage.setAlarm(Math.max(Date.now() + 1000, Math.min(...deadlines)));
    else await this.state.storage.deleteAlarm();
  }

  async alarm(): Promise<void> {
    await this.serialize(async () => {
      const records = await this.state.storage.list<Session>({ prefix: "session:" });
      for (const [key, session] of records) {
        if (session.phase === "closed" && Date.now() >= session.closedAt! + 3600000) await this.state.storage.delete(key);
        else if (session.phase !== "closed" && Date.now() >= (session.phase === "closing" ? session.lease : Math.min(session.lease, session.expires))) await this.cleanup(session);
      }
      await this.schedule();
    });
  }
}

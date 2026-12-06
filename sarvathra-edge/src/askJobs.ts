import type { Env } from "./index.ts";
import { sendPush } from "./push.ts";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RETENTION = 7 * 86400000;
interface Job {
  id: string; hash: string; phase: "queued" | "starting" | "running" | "complete" | "failed";
  created: number; expires: number; payload?: string; ticket?: string; result?: unknown;
  deviceID?: string; notification: "pending" | "sent" | "skipped"; attempts: number;
}
interface Device { token: string; updated: number }
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function body(request: Request): Promise<any> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") throw new Error("type");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("body");
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const next = await reader.read(); if (next.done) break;
    length += next.value.length;
    if (length > 65536) { await reader.cancel(); throw new Error("size"); }
    chunks.push(next.value);
  }
  const data = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(data));
}
/** Single private installation, authenticated at the Worker boundary. Alarms own
 * inference polling, so phone suspension/disconnection does not cancel jobs. */
export class AskJobs {
  private state: DurableObjectState;
  private env: Env;
  private pending: Promise<unknown> = Promise.resolve();
  constructor(state: DurableObjectState, env: Env) { this.state = state; this.env = env; }
  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.pending.then(fn, fn); this.pending = next.catch(() => undefined); return next;
  }
  private public(job: Job) {
    return { request_id: job.id, phase: job.phase, notification: job.notification,
      ...(job.phase === "complete" ? { result: job.result } : {}),
      ...(job.phase === "failed" ? { error: "Could not answer this question. Try again." } : {}) };
  }
  async fetch(request: Request): Promise<Response> {
    return this.serialize(async () => {
      try { return await this.route(request); }
      catch { return reply({ error: "Could not save this request. Try again." }, 503); }
    });
  }
  private async route(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Internal DO-to-DO route; the public Worker never forwards this path.
    if (url.pathname === "/internal/workflow-notification" && request.method === "POST") {
      const data = await body(request);
      if (!uuidForNotification(data)) return reply({ error: "Invalid notification" }, 400);
      const device = await this.state.storage.get<Device>(`device:${data.deviceID}`);
      if (!device) return reply({ status: "unavailable" });
      const status = await sendPush(this.env, device.token, data.runID, data.failed === true, "agents", data.review === true);
      if (status === "invalid") await this.state.storage.delete(`device:${data.deviceID}`);
      return reply({ status });
    }
    const deviceMatch = url.pathname.match(/^\/v1\/ask\/devices\/([^/]+)$/);
    if (deviceMatch && UUID.test(deviceMatch[1]) && request.method === "GET") {
      const device = await this.state.storage.get<Device>(`device:${deviceMatch[1]}`);
      return reply({ registered: !!device, updated: device?.updated ?? null });
    }
    if (url.pathname === "/v1/ask/devices" && request.method === "POST") {
      let data; try { data = await body(request); } catch { return reply({ error: "Invalid device" }, 400); }
      if (!data || !UUID.test(data.device_id) || !(data.token === null || typeof data.token === "string" && /^[a-f0-9]{32,512}$/.test(data.token))) return reply({ error: "Invalid device" }, 400);
      const devices = await this.state.storage.list<Device>({ prefix: "device:" });
      if (!devices.has(`device:${data.device_id}`) && devices.size >= 8) return reply({ error: "Device limit reached" }, 429);
      if (data.token === null) await this.state.storage.delete(`device:${data.device_id}`);
      else await this.state.storage.put(`device:${data.device_id}`, { token: data.token, updated: Date.now() });
      return reply({ registered: data.token !== null });
    }
    if (url.pathname === "/v1/ask/jobs" && request.method === "POST") {
      let data; try { data = await body(request); } catch { return reply({ error: "Invalid question" }, 400); }
      const deviceID = data?.device_id; if (data) delete data.device_id;
      if (!data || !UUID.test(data.request_id) || typeof data.question !== "string" || !data.question.trim() || data.question.length > 2000 || !Array.isArray(data.segments) || !data.segments.length || data.segments.length > 120 || (deviceID !== undefined && !UUID.test(deviceID))) return reply({ error: "Invalid question" }, 400);
      const payload = JSON.stringify(data);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload)))).map(b => b.toString(16).padStart(2, "0")).join("");
      const existing = await this.state.storage.get<Job>(`job:${data.request_id}`);
      if (existing) return existing.hash === hash ? reply(this.public(existing), 200) : reply({ error: "Request ID already used" }, 409);
      const jobs = await this.state.storage.list<Job>({ prefix: "job:" });
      for (const [key, job] of jobs) if (job.expires <= Date.now()) { await this.state.storage.delete(key); jobs.delete(key); }
      if (jobs.size >= 128 || [...jobs.values()].filter(j => ["queued", "starting", "running"].includes(j.phase)).length >= 4) return reply({ error: "Please wait for your current questions" }, 429);
      const job: Job = { id: data.request_id, hash, payload, deviceID, phase: "queued", created: Date.now(), expires: Date.now() + RETENTION, notification: deviceID ? "pending" : "skipped", attempts: 0 };
      // Alarm and job are committed together before acknowledging acceptance.
      await this.state.storage.transaction(async tx => { await tx.put(`job:${job.id}`, job); await tx.setAlarm(Date.now() + 1000); });
      return reply(this.public(job), 202);
    }
    const match = url.pathname.match(/^\/v1\/ask\/jobs\/([^/]+)$/);
    if (match && UUID.test(match[1]) && request.method === "GET") {
      const job = await this.state.storage.get<Job>(`job:${match[1]}`);
      return job && job.expires > Date.now() ? reply(this.public(job)) : reply({ error: "Question expired or not found" }, 404);
    }
    return reply({ error: "Not found" }, 404);
  }
  private async upstream(job: Job, start: boolean): Promise<Response> {
    let url = new URL(start ? "/v1/recordings/chat" : "/v1/recordings/chat/result", this.env.INFERENCE_ORIGIN);
    if (!start) url.searchParams.set("ticket", job.ticket!);
    let method = start ? "POST" : "GET";
    let payload = start ? job.payload : undefined;
    const signal = AbortSignal.timeout(60000);
    for (let i = 0; i < 8; i++) {
      const response = await fetch(url, { method, body: payload, redirect: "manual", signal, headers: { Authorization: `Bearer ${this.env.INFERENCE_TOKEN}`, "Content-Type": "application/json" } });
      if (response.status !== 303) return response;
      const location = response.headers.get("location"); await response.body?.cancel();
      if (!location) throw new Error("redirect");
      const next = new URL(location, url);
      if (next.origin !== new URL(this.env.INFERENCE_ORIGIN).origin) throw new Error("redirect");
      url = next; method = "GET"; payload = undefined;
    }
    throw new Error("redirect limit");
  }
  async alarm(): Promise<void> {
    return this.serialize(async () => {
      // A watchdog remains scheduled even if execution is terminated mid-request.
      await this.state.storage.setAlarm(Date.now() + 90000);
      const jobs = await this.state.storage.list<Job>({ prefix: "job:" });
      for (const [key, job] of jobs) {
        if (job.expires <= Date.now()) { await this.state.storage.delete(key); continue; }
        // Local starts are idempotent in DBOS, including a lost acknowledgement.
        const local = this.env.INFERENCE_PROVIDER === "mac";
        if (job.phase === "starting") job.phase = local && job.payload ? "queued" : "failed";
        if (Date.now() - job.created > (local ? 86400000 : 540000) && ["queued", "running"].includes(job.phase)) job.phase = "failed";
        if (job.phase === "queued" || job.phase === "running") {
          const start = job.phase === "queued";
          if (start) { job.phase = "starting"; await this.state.storage.put(key, job); }
          try {
            const response = await this.upstream(job, start);
            if (response.status === 202) {
              const value = await response.json() as { ticket?: unknown };
              if (typeof value.ticket !== "string" || !value.ticket || value.ticket.length > 2048) throw new Error("ticket");
              job.ticket = value.ticket; job.phase = "running"; if (!local) delete job.payload;
            } else if (response.ok) {
              const value = await response.json() as any;
              if (value.request_id !== job.id || typeof value.answer !== "string" || !value.answer || value.answer.length > 4000 || !Array.isArray(value.sources) || value.sources.length > 6 || JSON.stringify(value).length > 32000) {
                job.phase = "failed"; // A finished invalid result will not improve through polling.
              } else { job.result = value; job.phase = "complete"; }
            } else {
              await response.body?.cancel();
              if ((!local && start) || response.status < 500 && response.status !== 429) job.phase = "failed";
              else if (start) job.phase = "queued";
            }
          } catch { if (start) job.phase = local ? "queued" : "failed"; }
        }
        if (["complete", "failed"].includes(job.phase)) { delete job.payload; delete job.ticket; }
        // Save result BEFORE attempting notification. Push failures never lose answers.
        await this.state.storage.put(key, job);
        if (["complete", "failed"].includes(job.phase) && job.notification === "pending") {
          const device = job.deviceID ? await this.state.storage.get<Device>(`device:${job.deviceID}`) : undefined;
          if (!device) job.notification = "skipped";
          else {
            job.attempts++;
            try {
              const status = await sendPush(this.env, device.token, job.id, job.phase === "failed");
              if (status === "invalid") await this.state.storage.delete(`device:${job.deviceID}`);
              if (status !== "retry") job.notification = status === "sent" ? "sent" : "skipped";
            } catch { /* retry bounded independently of successful inference */ }
            if (job.attempts >= 5 && job.notification === "pending") job.notification = "skipped";
          }
          await this.state.storage.put(key, job);
        }
      }
      const remaining = [...(await this.state.storage.list<Job>({ prefix: "job:" })).values()];
      const working = remaining.some(j => ["queued", "starting", "running"].includes(j.phase));
      const notifying = remaining.some(j => j.notification === "pending");
      if (working || notifying) await this.state.storage.setAlarm(Date.now() + (working ? 5000 : 30000));
      else if (remaining.length) await this.state.storage.setAlarm(Math.min(...remaining.map(j => j.expires)));
      else await this.state.storage.deleteAlarm();
    });
  }
}

function uuidForNotification(data: any) { return data && UUID.test(data.deviceID) && UUID.test(data.runID); }

import type { Env } from "./index.ts";

/** Saved recordings use ordinary HTTPS; no SFU allocation or realtime calls. */
export async function batch(request: Request, env: Env): Promise<Response> {
  const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
  const input = new URL(request.url);
  const audio = input.pathname === "/v1/audio/transcriptions";
  const chat = input.pathname === "/v1/audio/chat";
  const modelPath = chat ? "/v1/recordings/chat" : "/v1/recordings/metadata";
  if (request.method !== "POST" || (!audio && !chat && input.pathname !== "/v1/audio/metadata")) return reply({ error: "Not found" }, 404);
  const type = audio ? "audio/wav" : "application/json";
  if (request.headers.get("Content-Type")?.split(";")[0] !== type) return reply({ error: `Use ${type}` }, 415);
  const maximum = audio ? 16000 * 2 * 120 + 4096 : 65536;
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "A body is required" }, 400);
  const parts: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maximum) { await reader.cancel(); return reply({ error: "Input is too large" }, 413); }
    parts.push(value);
  }
  let payload: Uint8Array | undefined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { payload.set(part, offset); offset += part.length; }
  const allowed = new Set(["session_id", "chunk_index", "start_sample", "language", "mode"]);
  if ([...input.searchParams.keys()].some(key => !audio || !allowed.has(key))) return reply({ error: "Invalid parameters" }, 400);
  let target = new URL((audio ? "/v1/transcriptions" : modelPath) + input.search, env.INFERENCE_ORIGIN);
  let method = "POST";
  try {
    let categoryIDs: string[] | undefined;
    if(!audio && !chat) {
      let body: any;
      try { body=JSON.parse(new TextDecoder().decode(payload)); } catch { return reply({error:"Invalid JSON"},400); }
      if(!body || typeof body!=="object" || Array.isArray(body)) return reply({error:"Invalid metadata request"},400);
      const catalog=await env.WORKFLOWS.get(env.WORKFLOWS.idFromName("private-installation-v1")).fetch(new Request("https://internal/v1/categories"));
      if(!catalog.ok) return reply({error:"Could not load categories. Retry processing."},503);
      const data=await catalog.json() as {categories:{id:string;name:string;description:string}[]};
      body.categories=data.categories.map(({id,name,description})=>({id,name,description}));
      categoryIDs=body.categories.map((c:any)=>c.id);
      payload=new TextEncoder().encode(JSON.stringify(body));
    }
    const signal = AbortSignal.timeout(330000);
    for (let redirects = 0; redirects < 70; redirects++) {
      const response = await fetch(target, { method, body: payload, redirect: "manual", signal,
        headers: { Authorization: `Bearer ${env.INFERENCE_TOKEN}`, "Content-Type": type } });
      if (!audio && response.status === 202) {
        const pending = await response.json() as { ticket?: unknown };
        if (typeof pending.ticket !== "string" || pending.ticket.length > 2048) break;
        target = new URL(modelPath + "/result", env.INFERENCE_ORIGIN);
        target.searchParams.set("ticket", pending.ticket);
        method = "GET"; payload = undefined;
        await new Promise(resolve => setTimeout(resolve, 5000));
        continue;
      }
      if (response.status === 303) {
        const location = response.headers.get("Location");
        if (!location) break;
        const next = new URL(location, target);
        if (next.origin !== new URL(env.INFERENCE_ORIGIN).origin) break;
        await response.body?.cancel();
        target = next; method = "GET"; payload = undefined;
        continue;
      }
      if (!response.ok) {
        console.warn("Batch upstream failure", { stage: audio ? "transcription" : chat ? "chat" : "metadata", status: response.status });
        await response.body?.cancel();
        const status = [413, 415, 422, 429, 503, 504].includes(response.status) ? response.status : 502;
        return reply({ error: chat ? "Could not answer this question. Try again." : status === 422 ? "Invalid audio or transcript input" : "Processing failed. Your audio is still on the phone; retry to resume." }, status);
      }
      // No upstream headers, attempt tokens or redirect URLs cross this boundary.
      const result:any=await response.json();
      if(categoryIDs && ![...categoryIDs,"other"].includes(result.category)) return reply({error:"Invalid category result. Retry processing."},502);
      return reply(result);
    }
  } catch { /* sanitized response */ }
  return reply({ error: "Processing timed out. Retry to resume." }, 504);
}

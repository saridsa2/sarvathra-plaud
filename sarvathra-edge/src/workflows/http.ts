export class WorkflowError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
export async function readBody(request: Request): Promise<any> {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") throw new WorkflowError(415, "Use JSON.");
  const reader = request.body?.getReader(); if (!reader) throw new WorkflowError(400, "Missing request.");
  const parts: Uint8Array[] = []; let size = 0;
  while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 65536) { await reader.cancel(); throw new WorkflowError(413, "Request is too large."); } parts.push(part.value); }
  const bytes = new Uint8Array(size); let offset = 0; for (const p of parts) { bytes.set(p, offset); offset += p.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new WorkflowError(400, "Invalid JSON."); }
}
export async function digest(value: string) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map(x => x.toString(16).padStart(2, "0")).join(""); }
export async function providerFetch(url: string, init: RequestInit): Promise<any> {
  const response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20000) });
  if (!response.ok) { await response.body?.cancel(); throw new WorkflowError(response.status === 401 || response.status === 403 ? 424 : 502, response.status === 401 || response.status === 403 ? "Reconnect this service and check its permissions." : "The connected service could not complete this step."); }
  return response.json();
}

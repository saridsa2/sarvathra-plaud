import type { Env } from './index.ts';
const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
/** Only explicit mobile operations can cross the tunnel; never proxy arbitrary URLs. */
export function processingRoute(path: string, method: string): number | undefined {
  if (path === '/v1/knowledge/recordings' && method === 'POST') return 16 * 1024 * 1024;
  if (new RegExp(`^/v1/processing/jobs/${UUID}(?:/(result|transcript|steps))?$`).test(path) && method === 'GET') return 0;
  if (new RegExp(`^/v1/processing/jobs/${UUID}/(pause|resume)$`).test(path) && method === 'POST') return 65536;
  if (new RegExp(`^/v1/processing/uploads/${UUID}$`).test(path) && ['POST', 'GET'].includes(method)) return method === 'GET' ? 0 : 65536;
  if (new RegExp(`^/v1/processing/uploads/${UUID}/parts/\\d{1,3}$`).test(path) && method === 'PUT') return 8 * 1024 * 1024;
  if (new RegExp(`^/v1/processing/uploads/${UUID}/complete$`).test(path) && method === 'POST') return 65536;
}
export async function processing(request: Request, env: Env) {
  const reply = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
  const url = new URL(request.url), limit = processingRoute(url.pathname, request.method);
  if (limit === undefined || url.search) return reply(404, 'Not found');
  const length = request.headers.get('content-length');
  if (length && (!/^\d+$/.test(length) || Number(length) > limit)) return reply(413, 'Upload this recording in smaller parts');
  const headers = new Headers({ Authorization: `Bearer ${env.INFERENCE_TOKEN}`, 'Content-Type': request.headers.get('content-type') ?? 'application/json' });
  if (request.method === 'PUT') {
    const hash = request.headers.get('x-content-sha256') ?? '';
    if (!/^[a-f0-9]{64}$/.test(hash)) return reply(400, 'A part checksum is required');
    headers.set('x-content-sha256', hash);
  }
  let bytes = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, controller) {
    bytes += chunk.length; if (bytes > limit) throw Error('size'); controller.enqueue(chunk);
  }}));
  try {
    const response = await fetch(new URL(url.pathname, env.INFERENCE_ORIGIN), {
      method: request.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(110000),
    });
    if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); return reply(502, 'Unexpected processing redirect'); }
    if (response.status >= 500) { await response.body?.cancel(); return reply(503, 'Processing is temporarily unavailable. Uploaded parts are retained.'); }
    return new Response(response.body, { status: response.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  } catch { return reply(bytes > limit ? 413 : 503, bytes > limit ? 'Upload part exceeds limit' : 'Processing is temporarily unavailable. Uploaded parts are retained.'); }
}

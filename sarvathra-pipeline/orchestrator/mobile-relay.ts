import type { IncomingMessage, ServerResponse } from 'node:http';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { X509Certificate } from 'node:crypto';

/** Called only after inference-ingress authentication. Backend credentials never reach phones. */
export function relayMobile(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  const id = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
  const processing = url.pathname.startsWith('/v1/processing/');
  const path = processing ? url.pathname.replace('/v1/processing/', '/v1/') : '/v1/recordings';
  const jobRead = new RegExp(`^/v1/jobs/${id}(?:/(result|transcript|steps))?$`).test(path) && req.method === 'GET';
  const jobWrite = new RegExp(`^/v1/jobs/${id}/(pause|resume)$`).test(path) && req.method === 'POST';
  const upload = new RegExp(`^/v1/uploads/${id}$`).test(path) && ['GET', 'POST'].includes(req.method ?? '') ||
    new RegExp(`^/v1/uploads/${id}/complete$`).test(path) && req.method === 'POST' ||
    new RegExp(`^/v1/uploads/${id}/parts/\\d{1,3}$`).test(path) && req.method === 'PUT';
  const knowledge = url.pathname === '/v1/knowledge/recordings' && req.method === 'POST';
  if (url.search || !(processing && (jobRead || jobWrite || upload) || knowledge)) return false;
  let token = process.env.SARVATHRA_PIPELINE_TOKEN, options: Record<string, unknown> = {};
  if (knowledge) {
    const root = join(homedir(), 'Library/Application Support/Sarvathra/knowledge');
    token = JSON.parse(readFileSync(join(root, 'service.json'), 'utf8')).token;
    const ca = readFileSync(join(root, 'server.pem'));
    const servername = new X509Certificate(ca).subject.match(/(?:^|\n)CN=(.+)/)?.[1];
    if (!servername) throw Error('Knowledge certificate missing hostname');
    options = { ca, servername };
  }
  if (!token) throw Error('Local credentials unavailable');
  const upstream = (knowledge ? httpsRequest : httpRequest)({ ...options, hostname: '127.0.0.1', port: knowledge ? 8766 : 8788,
    path, method: req.method, timeout: 105000, headers: { Authorization: `Bearer ${token}`,
      'Content-Type': req.headers['content-type'] ?? 'application/json',
      ...(req.headers['x-content-sha256'] ? { 'x-content-sha256': req.headers['x-content-sha256'] } : {}),
      ...(req.headers['content-length'] ? { 'content-length': req.headers['content-length'] } : {}) },
  }, response => {
    res.writeHead(response.statusCode ?? 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.pipe(res); response.on('error', () => res.destroy());
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"Local service unavailable; retry later"}'); else res.destroy(); });
  req.on('aborted', () => upstream.destroy());
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
  return true;
}

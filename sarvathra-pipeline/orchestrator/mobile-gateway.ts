/** LAN TLS ingress. The DBOS API stays loopback-only; authentication stays on the API. */
import { createServer } from 'node:https';
import { request } from 'node:http';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const root = join(homedir(), '.config/sarvathra-pipeline/mobile');
const server = createServer({ cert: readFileSync(join(root, 'server.pem')), key: readFileSync(join(root, 'server.key')), minVersion: 'TLSv1.2' }, (req, res) => {
  if (!req.url?.startsWith('/v1/') && req.url !== '/health') { res.writeHead(404).end(); return; }
  const upstream = request({ hostname: '127.0.0.1', port: 8788, method: req.method, path: req.url,
    headers: { authorization: req.headers.authorization ?? '', 'content-type': req.headers['content-type'] ?? 'application/octet-stream',
      ...(req.headers['content-length'] ? { 'content-length': req.headers['content-length'] } : {}) }, timeout: 60 * 60 * 1000 }, response => {
    res.writeHead(response.statusCode ?? 502, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.pipe(res);
    response.on('error', () => res.destroy());
  });
  upstream.on('timeout', () => upstream.destroy());
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"Processing service unavailable"}'); else res.destroy(); });
  req.on('aborted', () => upstream.destroy());
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
});
server.requestTimeout = 60 * 60 * 1000;
server.listen(8789, '0.0.0.0', () => console.log('Sarvathra mobile HTTPS ingress listening on port 8789'));

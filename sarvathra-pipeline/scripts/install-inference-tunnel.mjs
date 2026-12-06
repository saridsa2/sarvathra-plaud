// Provision a separately authenticated ingress; never expose DBOS, the model server or PostgreSQL.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const [id, host] = process.argv.slice(2);
if (!/^[a-f0-9-]{36}$/.test(id ?? '') || !/^[a-z0-9.-]+$/.test(host ?? '')) throw Error('Usage: node scripts/install-inference-tunnel.mjs TUNNEL_UUID HOSTNAME');
const root = join(homedir(), '.config/sarvathra-pipeline');
const token = readFileSync(join(root, 'processing.env'), 'utf8').match(/SARVATHRA_INFERENCE_TOKEN=([^\s]+)/)?.[1];
const health = await fetch('http://127.0.0.1:18793/health', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
if (!health.ok || (await health.json()).service !== 'sarvathra-mac') throw Error('Start and verify the authenticated inference service before exposing the tunnel');
mkdirSync(root, { recursive: true, mode: 0o700 });
const config = join(root, 'inference-tunnel.json');
writeFileSync(config, JSON.stringify({ tunnel: id, 'credentials-file': join(homedir(), '.cloudflared', id + '.json'), ingress: [
  { hostname: host, service: 'http://127.0.0.1:18793' }, { service: 'http_status:404' }
] }), { mode: 0o600 });
const label = 'dev.sarvathra.inference-tunnel';
const plist = join(homedir(), 'Library/LaunchAgents', label + '.plist');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>Label</key><string>${label}</string><key>ProgramArguments</key><array><string>/opt/homebrew/bin/cloudflared</string><string>tunnel</string><string>--config</string><string>${esc(config)}</string><string>run</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer><key>Umask</key><integer>63</integer>
<key>StandardOutPath</key><string>${esc(join(root, 'inference-tunnel.log'))}</string><key>StandardErrorPath</key><string>${esc(join(root, 'inference-tunnel.log'))}</string></dict></plist>`, { mode: 0o600 });
const domain = `gui/${process.getuid()}`;
try { execFileSync('launchctl', ['bootout', domain + '/' + label], { stdio: 'ignore' }); } catch {}
execFileSync('launchctl', ['bootstrap', domain, plist]);
console.log('Installed isolated inference tunnel. All endpoints require the inference bearer token.');

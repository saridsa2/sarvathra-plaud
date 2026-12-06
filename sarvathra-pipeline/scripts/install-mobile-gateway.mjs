import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = join(homedir(), '.config/sarvathra-pipeline/mobile');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const label = 'dev.sarvathra.pipeline-mobile';
const folder = join(homedir(), 'Library/LaunchAgents');
mkdirSync(folder, { recursive: true });
const plist = join(folder, label + '.plist');
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>Label</key><string>${label}</string><key>ProgramArguments</key><array><string>${esc(process.execPath)}</string><string>${esc(join(repo, 'orchestrator/dist/mobile-gateway.js'))}</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer><key>Umask</key><integer>63</integer>
<key>StandardOutPath</key><string>${esc(join(root, 'gateway.log'))}</string><key>StandardErrorPath</key><string>${esc(join(root, 'gateway-error.log'))}</string></dict></plist>`, { mode: 0o600 });
const domain = `gui/${process.getuid()}`;
try { execFileSync('launchctl', ['bootout', domain + '/' + label], { stdio: 'ignore' }); } catch {}
execFileSync('launchctl', ['bootstrap', domain, plist]);
console.log('Installed private mobile HTTPS gateway on port 8789.');

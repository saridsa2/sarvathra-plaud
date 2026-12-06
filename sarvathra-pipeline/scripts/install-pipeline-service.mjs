// Install the already configured pipeline as a per-user macOS service.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = join(homedir(), '.config/sarvathra-pipeline');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const label = 'dev.sarvathra.pipeline';
const folder = join(homedir(), 'Library/LaunchAgents'); mkdirSync(folder, { recursive: true });
const plist = join(folder, label + '.plist');
const shellQuote = s => "'" + s.replaceAll("'", "'\"'\"'") + "'";
// macOS restricts launchd shell access to Downloads. Keep the launcher in private config.
const launcher = join(root, 'launch-pipeline.sh');
writeFileSync(launcher, `#!/bin/sh
set -eu
. ${shellQuote(join(root, 'runtime.env'))}
if [ -f ${shellQuote(join(root, 'processing.env'))} ]; then . ${shellQuote(join(root, 'processing.env'))}; fi
if [ -f ${shellQuote(join(root, 'llm.env'))} ]; then . ${shellQuote(join(root, 'llm.env'))}; fi
if [ -f ${shellQuote(join(root, 'conductor-runtime.env'))} ]; then . ${shellQuote(join(root, 'conductor-runtime.env'))}; fi
export SARVATHRA_PIPELINE_DATA=${shellQuote(join(homedir(), 'Library/Application Support/SarvathraPipeline/data'))}
export SARVATHRA_WHISPER_MODEL=${shellQuote(join(homedir(), 'Library/Application Support/SarvathraPipeline/models/ggml-large-v3.bin'))}
export SARVATHRA_LLM_MODEL=\"\${SARVATHRA_LLM_MODEL:-sarvathra-local}\"
exec ${shellQuote(process.execPath)} ${shellQuote(join(repo, 'orchestrator/dist/server.js'))}
`, {mode: 0o700});
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>Label</key><string>${label}</string><key>ProgramArguments</key><array><string>/bin/sh</string><string>${esc(launcher)}</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${esc(dirname(process.execPath))}:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer><key>Umask</key><integer>63</integer>
<key>StandardOutPath</key><string>${esc(join(root, 'pipeline.log'))}</string><key>StandardErrorPath</key><string>${esc(join(root, 'pipeline-error.log'))}</string></dict></plist>`, { mode: 0o600 });
const domain = `gui/${process.getuid()}`;
try { execFileSync('launchctl', ['bootout', domain + '/' + label], { stdio: 'ignore' }); } catch {}
for (let attempt = 0; ; attempt++) {
  try { execFileSync('launchctl', ['bootstrap', domain, plist], {stdio:'pipe'}); break; }
  catch { if (attempt === 9) throw Error('Could not register pipeline service'); await new Promise(resolve => setTimeout(resolve, 300)); }
}
console.log('Installed private local pipeline service. PostgreSQL and the vLLM service must also be running.');

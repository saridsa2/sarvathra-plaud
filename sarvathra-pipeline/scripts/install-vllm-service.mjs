// Install the official Homebrew vLLM Metal runtime with an already downloaded MLX checkpoint.
// Usage: node scripts/install-vllm-service.mjs /absolute/snapshot model-name
import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, isAbsolute, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const [directory, name] = process.argv.slice(2);
if (!directory || !isAbsolute(directory) || !name || !/^[a-zA-Z0-9_./-]+$/.test(name)) throw Error('Supply an absolute model snapshot and served model name');
const model = realpathSync(directory);
const index = JSON.parse(readFileSync(join(model, 'model.safetensors.index.json'), 'utf8'));
for (const file of new Set(Object.values(index.weight_map))) {
  if (typeof file !== 'string' || file !== basename(file) || !existsSync(join(model, file))) throw Error('Incomplete model snapshot');
}
const binary = '/opt/homebrew/opt/vllm-metal/libexec/bin/vllm';
if (!existsSync(binary)) throw Error('Install vllm-project/vllm-metal/vllm-metal first');
const root = join(homedir(), '.config/sarvathra-pipeline'); mkdirSync(root, {recursive:true, mode:0o700});
const configPath = join(root, 'vllm.json');
const prior = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const token = prior.token ?? randomBytes(32).toString('hex');
if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Invalid private model credential');
const config = {version:1, model, name, revision:basename(model), origin:'http://127.0.0.1:18081', token};
writeFileSync(configPath, JSON.stringify(config), {mode:0o600}); chmodSync(configPath, 0o600);
const quote = s => "'" + s.replaceAll("'", "'\"'\"'") + "'";
writeFileSync(join(root, 'llm.env'), `export SARVATHRA_LLM_ORIGIN=${quote(config.origin)}\nexport SARVATHRA_LLM_MODEL=${quote(name)}\nexport SARVATHRA_LLM_TOKEN=${quote(token)}\nexport SARVATHRA_MODEL_REVISION=${quote('vllm-metal-0.34.0:'+config.revision)}\n`, {mode:0o600});
chmodSync(join(root, 'llm.env'), 0o600);
const launcher = join(root, 'launch-vllm.sh');
writeFileSync(launcher, `#!/bin/sh
set -eu
. ${quote(join(root, 'llm.env'))}
export VLLM_API_KEY="$SARVATHRA_LLM_TOKEN"
export VLLM_NO_USAGE_STATS=1 DO_NOT_TRACK=1 HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1
export VLLM_METAL_MULTIMODAL_MODE=text-only
exec ${quote(binary)} serve ${quote(model)} --served-model-name ${quote(name)} \\
  --host 127.0.0.1 --port 18081 --max-model-len 16384 --max-num-seqs 1 \\
  --max-num-batched-tokens 2048 --kv-cache-memory-bytes 2147483648 \\
  --generation-config vllm --disable-log-requests --disable-uvicorn-access-log
`, {mode:0o700}); chmodSync(launcher, 0o700);
const label = 'dev.sarvathra.vllm', folder = join(homedir(), 'Library/LaunchAgents');
mkdirSync(folder, {recursive:true});
const plist = join(folder, label + '.plist');
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>Label</key><string>${label}</string><key>ProgramArguments</key><array><string>/bin/sh</string><string>${xml(launcher)}</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>30</integer><key>Umask</key><integer>63</integer>
<key>StandardOutPath</key><string>${xml(join(root, 'vllm.log'))}</string><key>StandardErrorPath</key><string>${xml(join(root, 'vllm-error.log'))}</string>
</dict></plist>`, {mode:0o600});
const domain = `gui/${process.getuid()}`;
try { execFileSync('launchctl', ['bootout', domain+'/'+label], {stdio:'ignore'}); } catch {}
for (let attempt = 0; ; attempt++) {
  try { execFileSync('launchctl', ['bootstrap', domain, plist], {stdio:'pipe'}); break; }
  catch { if (attempt === 9) throw Error('Could not register vLLM service'); await new Promise(resolve => setTimeout(resolve, 300)); }
}
console.log('Installed loopback-only vLLM service. Validate it before loading llm.env into the pipeline.');

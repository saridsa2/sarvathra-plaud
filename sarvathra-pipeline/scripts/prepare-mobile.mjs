// Run with: node scripts/prepare-mobile.mjs
// Reuse private Cloudflare provisioning; never ship backend credentials to phones.
import { mkdirSync, existsSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const root = join(homedir(), '.config/sarvathra-pipeline/mobile');
const ios = join(homedir(), 'Library/Application Support/Sarvathra/backend/processing-setup.json');
const android = join(root, 'android-processing-setup.json');
const source = [ios, android].find(existsSync);
if (!source) throw Error('Create private Cloudflare client provisioning first');
const previous = JSON.parse(readFileSync(source, 'utf8'));
if (typeof previous.clientToken !== 'string' || previous.clientToken.length < 32 || previous.clientToken.length > 256)
  throw Error('Private Cloudflare client token missing');
const config = {version: 1, clientToken: previous.clientToken, ...(previous.knowledge ? {knowledge: {}} : {})};
mkdirSync(root, {recursive: true, mode: 0o700});
for (const path of [android, ios]) {
  mkdirSync(join(path, '..'), {recursive: true, mode: 0o700});
  writeFileSync(path, JSON.stringify(config), {mode: 0o600}); chmodSync(path, 0o600);
}
console.log('Prepared private iOS and Android setup files with Cloudflare access only.');

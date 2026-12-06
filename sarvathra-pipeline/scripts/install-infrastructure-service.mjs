import { execFileSync } from 'node:child_process';
import { copyFileSync, chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { containers } from './recover-infrastructure.mjs';

const docker = args => execFileSync('/usr/local/bin/docker', ['--context', 'desktop-linux', ...args], { stdio: 'pipe', timeout: 20000 });
// Validate all existing resources before making any configuration changes.
for (const name of containers) docker(['inspect', '--format', '{{.Id}}', name]);
for (const name of containers) docker(['update', '--restart', 'unless-stopped', name]);

const root = join(homedir(), '.config/sarvathra-pipeline');
mkdirSync(root, {recursive: true, mode: 0o700});
const runner = join(root, 'recover-infrastructure.mjs');
copyFileSync(new URL('./recover-infrastructure.mjs', import.meta.url), runner);
chmodSync(runner, 0o600);
const label = 'dev.sarvathra.infrastructure';
const plist = join(homedir(), 'Library/LaunchAgents', label + '.plist');
mkdirSync(dirname(plist), {recursive: true});
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(runner)}</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
<key>RunAtLoad</key><true/><key>StartInterval</key><integer>60</integer><key>ProcessType</key><string>Background</string><key>Umask</key><integer>63</integer>
<key>StandardOutPath</key><string>${xml(join(root, 'infrastructure.log'))}</string>
<key>StandardErrorPath</key><string>${xml(join(root, 'infrastructure-error.log'))}</string>
</dict></plist>`, {mode: 0o600});
const domain = `gui/${process.getuid()}`;
try { execFileSync('launchctl', ['bootout', domain + '/' + label], {stdio: 'ignore'}); } catch {}
execFileSync('launchctl', ['bootstrap', domain, plist], {stdio: 'pipe'});
console.log('Installed login recovery for Docker and the four existing Sarvathra containers.');

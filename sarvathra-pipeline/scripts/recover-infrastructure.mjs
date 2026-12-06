// Bounded, idempotent recovery. launchd retries once per minute after user login.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const containers = [
  'sarvathra-pipeline-postgres',
  'sarvathra-conductor-postgres-1',
  'sarvathra-conductor-conductor-1',
  'sarvathra-conductor-console-1',
];

export function recover(run, report = console.log) {
  const docker = (...args) => run(['--context', 'desktop-linux', ...args]);
  try { docker('info', '--format', '{{.ServerVersion}}'); }
  catch {
    run(['desktop', 'start', '--detach']);
    report('Docker startup requested; checking again next minute.');
    return false;
  }
  for (const name of containers) {
    // A missing container is a provisioning error: never create or replace data here.
    const state = JSON.parse(docker('inspect', '--format', '{{json .State}}', name));
    if (!state.Running) {
      docker('start', name);
      report(`Started ${name}.`);
      return false; // Let it initialize before starting dependent services.
    }
    if (state.Health && state.Health.Status !== 'healthy') {
      report(`Waiting for ${name} health.`);
      return false;
    }
    if (name === 'sarvathra-pipeline-postgres') {
      docker('exec', name, 'pg_isready', '-U', 'postgres', '-d', 'sarvathra_pipeline');
    }
  }
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    recover(args => execFileSync('/usr/local/bin/docker', args, {
      encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'],
    }));
  } catch {
    // Docker inspect/errors may contain configuration. Keep logs credential-free.
    console.error('Infrastructure recovery incomplete; retrying next minute. Check Docker and the four provisioned Sarvathra containers.');
    process.exitCode = 1;
  }
}

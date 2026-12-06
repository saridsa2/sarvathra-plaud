import test from 'node:test';
import assert from 'node:assert/strict';
import { recover, containers } from '../scripts/recover-infrastructure.mjs';

test('requests Docker startup when the daemon is unavailable', () => {
  const calls = [];
  assert.equal(recover(args => {
    calls.push(args);
    if (args.includes('info')) throw Error('offline');
    return '';
  }, () => {}), false);
  assert.deepEqual(calls[1], ['desktop', 'start', '--detach']);
  assert.equal(calls.length, 2);
});

test('starts the first stopped dependency without touching later containers', () => {
  const calls = [];
  assert.equal(recover(args => {
    calls.push(args);
    return args.includes('inspect') ? JSON.stringify({Running:false}) : '';
  }, () => {}), false);
  assert.deepEqual(calls.at(-1), ['--context', 'desktop-linux', 'start', containers[0]]);
  assert.equal(calls.filter(c => c.includes('inspect')).length, 1);
});

test('healthy infrastructure is left running and database readiness is checked', () => {
  const calls = [];
  assert.equal(recover(args => {
    calls.push(args);
    return args.includes('inspect') ? JSON.stringify({Running:true, Health:{Status:'healthy'}}) : '';
  }, () => {}), true);
  assert.equal(calls.filter(c => c.includes('inspect')).length, 4);
  assert.ok(calls.some(c => c.includes('pg_isready')));
  assert.ok(!calls.some(c => c.includes('start') || c.includes('restart')));
});

test('unhealthy dependency blocks starting downstream services', () => {
  const calls = [];
  assert.equal(recover(args => {
    calls.push(args);
    return args.includes('inspect') ? JSON.stringify({Running:true, Health:{Status:'starting'}}) : '';
  }, () => {}), false);
  assert.equal(calls.length, 2);
});

test('missing containers fail without creating or deleting resources', () => {
  const calls = [];
  assert.throws(() => recover(args => {
    calls.push(args);
    if (args.includes('inspect')) throw Error('missing');
    return '';
  }, () => {}));
  assert.equal(calls.length, 2);
});

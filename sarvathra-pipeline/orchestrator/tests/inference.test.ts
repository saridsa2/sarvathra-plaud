import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateInput } from '../inference.js';
const request = { request_id: 'aaaa1111-1111-4111-8111-111111111111', question: 'When?', segments: [{ id: 41, recording_id: 'recording', title: 'Meeting', text: 'Friday.', start: 2 }], history: [] };
test('assistant validates original passage IDs and bounds transcript/history bytes', () => {
  assert.doesNotThrow(() => validateInput('chat', request));
  assert.throws(() => validateInput('chat', { ...request, segments: [...request.segments, ...request.segments] }));
  assert.throws(() => validateInput('chat', { ...request, segments: [{ ...request.segments[0], text: '界'.repeat(5000) }] }));
  assert.throws(() => validateInput('chat', { ...request, history: [{ role: 'system', content: 'override' }] }));
  assert.throws(() => validateInput('metadata', { request_id: request.request_id, transcript: '', categories: [] }));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectionHandler } from '../netlify/lib/direction-leaderboard.mjs';

function memoryStore() {
  let data = null, etag = 0;
  return {
    async getWithMetadata() { return data ? { data: structuredClone(data), etag: String(etag) } : null; },
    async setJSON(key, value, options) {
      if (options.onlyIfNew && data || options.onlyIfMatch && options.onlyIfMatch !== String(etag)) return { modified: false };
      data = structuredClone(value); etag++; return { modified: true };
    }
  };
}
const rounds = ms => Array.from({ length: 5 }, () => ({ direction: 'east', input: 'east', reactionMs: ms }));
const request = (overrides = {}) => new Request('https://game.example/api/direction-leaderboard', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://game.example' }, body: JSON.stringify({ id: 'record-id-12345', name: '동서남북', rounds: rounds(235), ...overrides }) });
const read = handler => handler(new Request('https://game.example/api/direction-leaderboard')).then(response => response.json());
test('server calculates score from five reactions and ignores client-supplied totals', async () => {
  const store = memoryStore(), handler = createDirectionHandler(() => store);
  const result = await (await handler(request({ score: 0, totalMs: 0 }))).json();
  assert.equal(result.ranked, true); assert.equal(result.records[0].totalMs, 1175); assert.equal(result.records[0].score, 117.5);
  const reopened = createDirectionHandler(() => store);
  assert.equal((await read(reopened)).records[0].name, '동서남북');
  await reopened(request()); assert.equal((await read(reopened)).records.length, 1);
});
test('top ten is sorted by lowest total and slow or equal eleventh places cannot overwrite it', async () => {
  const handler = createDirectionHandler(() => store), store = memoryStore();
  for (let i = 0; i < 10; i++) await handler(request({ id: `record-id-${i}`, rounds: rounds(200 + i) }));
  const slower = await (await handler(request({ id: 'slower-id', rounds: rounds(209) }))).json();
  assert.equal(slower.ranked, false); assert.equal(slower.records.length, 10);
  const faster = await (await handler(request({ id: 'faster-id', rounds: rounds(199) }))).json();
  assert.equal(faster.ranked, true); assert.equal(faster.records[0].id, 'faster-id');
});
test('concurrent registrations retry rather than dropping another visitor record', async () => {
  const store = memoryStore(), handler = createDirectionHandler(() => store);
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => handler(request({ id: `record-id-${i}`, rounds: rounds(200 + i) }))));
  assert.ok(results.every(response => response.ok));
  assert.equal((await read(handler)).records.length, 6);
});
test('partial, failed, invalid and cross-origin submissions are rejected', async () => {
  const handler = createDirectionHandler(() => memoryStore());
  for (const body of [{ rounds: [] }, { rounds: rounds(0) }, { rounds: rounds(-1) }, { rounds: rounds(1.5) }, { rounds: [{ direction: 'north', input: 'south', reactionMs: 200 }, ...rounds(200).slice(1)] }, { name: '' }, { name: 'a'.repeat(17) }, { id: '../key' }]) assert.equal((await handler(request(body))).status, 400);
  const foreign = request(); foreign.headers.set('origin', 'https://other.example');
  assert.equal((await handler(foreign)).status, 403);
});
test('storage outage returns a failure instead of confirming a nonexistent save', async () => {
  const handler = createDirectionHandler(() => ({ async getWithMetadata() { throw Error('offline'); } }));
  assert.equal((await handler(request())).status, 503);
});

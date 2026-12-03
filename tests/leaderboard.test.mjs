import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/core.js';
import { createHandler } from '../netlify/lib/leaderboard.mjs';
const { Game } = globalThis.MakeTenCore;
function completeGame() {
  const game = new Game(45);
  for (let round = 0; round < 10; round++) {
    const sums = new Map([[0, []]]);
    let found;
    for (let i = 0; i < 25 && !found; i++) {
      for (const [sum, indices] of [...sums]) {
        const total = sum + game.board[i];
        if (total === 10) { found = [...indices, i]; break; }
        if (total < 10 && !sums.has(total)) sums.set(total, [...indices, i]);
      }
    }
    for (const index of found) game.select(index);
  }
  return game;
}
const game = completeGame();
function memoryStore() {
  let data = null, version = 0;
  return {
    async getWithMetadata() { return data === null ? null : { data: structuredClone(data), etag: String(version) }; },
    async setJSON(key, value, options) {
      if (options.onlyIfNew && data !== null || options.onlyIfMatch && options.onlyIfMatch !== String(version)) return { modified: false };
      data = structuredClone(value); version++; return { modified: true, etag: String(version) };
    }
  };
}
const makeRequest = (override = {}) => new Request('https://make-ten.example/api/leaderboard', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://make-ten.example' }, body: JSON.stringify({ id: 'record-id-12345', name: '도원', elapsedMs: 12345, seed: game.seed, moves: game.moves, ...override }) });
test('an empty hall of fame is empty, not filled with invented scores', async () => {
  const store = memoryStore(); const handler = createHandler(() => store);
  const response = await handler(new Request('https://make-ten.example/api/leaderboard'));
  assert.deepEqual(await response.json(), { records: [] });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
test('saved records survive a new handler instance; retries are idempotent', async () => {
  const store = memoryStore();
  const saved = await createHandler(() => store)(makeRequest());
  assert.equal(saved.status, 200); assert.equal((await saved.json()).ranked, true);
  const freshHandler = createHandler(() => store);
  await freshHandler(makeRequest());
  const records = (await (await freshHandler(new Request('https://make-ten.example/api/leaderboard'))).json()).records;
  assert.equal(records.length, 1); assert.equal(records[0].name, '도원');
});
test('concurrent submissions preserve all six records through conditional retries', async () => {
  const store = memoryStore(); const handler = createHandler(() => store);
  const replies = await Promise.all(Array.from({ length: 6 }, (_, i) => handler(makeRequest({ id: `record-id-${i}`, elapsedMs: 5000 + i }))));
  assert.ok(replies.every(r => r.ok));
  const records = (await (await handler(new Request('https://make-ten.example/api/leaderboard'))).json()).records;
  assert.equal(records.length, 6); assert.deepEqual(records.map(r => r.elapsedMs), [5000, 5001, 5002, 5003, 5004, 5005]);
});
test('eleventh place and ties do not overwrite the top ten', async () => {
  const store = memoryStore(); const handler = createHandler(() => store);
  for (let i = 0; i < 10; i++) await handler(makeRequest({ id: `record-id-${i}`, elapsedMs: 1000 + i }));
  const outside = await (await handler(makeRequest({ id: 'outside-id', elapsedMs: 1009 }))).json();
  assert.equal(outside.ranked, false); assert.equal(outside.records.length, 10);
  const faster = await (await handler(makeRequest({ id: 'faster-id', elapsedMs: 999 }))).json();
  assert.equal(faster.ranked, true); assert.equal(faster.records[0].id, 'faster-id');
});
test('invalid names, durations and game transcripts are rejected', async () => {
  const handler = createHandler(() => memoryStore());
  for (const body of [{ name: '' }, { name: 'a'.repeat(17) }, { elapsedMs: -1 }, { elapsedMs: 1.5 }, { moves: [] }, { id: '../../key' }]) {
    assert.equal((await handler(makeRequest(body))).status, 400);
  }
});
test('cross-origin writes, malformed bodies and unsupported methods are rejected', async () => {
  const handler = createHandler(() => memoryStore());
  const foreign = makeRequest(); foreign.headers.set('origin', 'https://other.example');
  assert.equal((await handler(foreign)).status, 403);
  assert.equal((await handler(new Request('https://make-ten.example/api/leaderboard', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' }))).status, 400);
  assert.equal((await handler(new Request('https://make-ten.example/api/leaderboard', { method: 'DELETE' }))).status, 405);
});
test('storage outages return an error rather than a false save confirmation', async () => {
  const handler = createHandler(() => ({ async getWithMetadata() { throw new Error('offline'); } }));
  assert.equal((await handler(makeRequest())).status, 503);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createDirectionHandler } from '../netlify/lib/direction-leaderboard.mjs';
class Element {
  constructor() {
    this.listeners = {}; this.children = []; this.classes = new Set(); this.attributes = {};
    this.hidden = false; this.disabled = false; this.open = false; this.value = ''; this.textContent = '';
    this.classList = { toggle: (name, yes) => { if (yes ?? !this.classes.has(name)) this.classes.add(name); else this.classes.delete(name); } };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  async emit(name, options = {}) { if (!this.disabled) await Promise.all((this.listeners[name] || []).map(fn => fn({ preventDefault() {}, detail: 0, ...options }))); }
  showModal() { this.open = true; } close() { this.open = false; } focus() {} blur() {}
}
const [core, app, html] = await Promise.all(['core.js', 'app.js', 'index.html'].map(name => readFile(new URL(`../src/directions/${name}`, import.meta.url), 'utf8')));
const flush = () => new Promise(resolve => setImmediate(resolve));
const mapping = { north: 'ArrowUp', east: 'ArrowRight', south: 'ArrowDown', west: 'ArrowLeft' };
async function fixture({ hosted = false, handler, storage = new Map() } = {}) {
  const elements = new Map(), doc = new Element(), win = new Element();
  const element = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  let now = 0, nextId = 0; const frames = new Map(), timers = new Map();
  const context = vm.createContext({
    console, Date, Math, URL, AbortSignal,
    crypto: { randomUUID: () => `reaction-record-${++nextId}` },
    document: Object.assign(doc, { getElementById: element, createElement: () => new Element() }), window: win,
    location: { protocol: hosted ? 'https:' : 'file:' }, performance: { now: () => now },
    requestAnimationFrame: fn => { const id = ++nextId; frames.set(id, fn); return id; }, cancelAnimationFrame: id => frames.delete(id),
    setTimeout: (fn, delay) => { const id = ++nextId; timers.set(id, { fn, at: now + delay }); return id; }, clearTimeout: id => timers.delete(id),
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch: (path, options = {}) => handler(new Request('https://game.example' + path, options))
  });
  vm.runInContext(core, context); vm.runInContext(app, context); await flush();
  return { element, doc, win, storage,
    async advance(ms) { now += ms; const due = [...timers].filter(([, timer]) => timer.at <= now); for (const [id, timer] of due) { timers.delete(id); timer.fn(); } const ready = [...frames]; frames.clear(); for (const [, fn] of ready) fn(now); await flush(); },
    cue() { return Object.keys(mapping).find(direction => element(direction).classes.has('cue')); },
    async key(direction, options = {}) { await doc.emit('keydown', { key: mapping[direction], ...options }); await flush(); },
    async release(direction) { await doc.emit('keyup', { key: mapping[direction] }); }
  };
}
async function start(f) { await f.element('start').emit('click'); await f.element('primary').emit('click'); }
async function win(f) {
  await start(f);
  for (let i = 0; i < 5; i++) {
    await f.advance(2000); const target = f.cue(); assert.ok(target);
    await f.advance([210, 180, 230, 190, 240][i]); await f.key(target); await f.release(target);
    if (i < 4) await f.advance(650);
  }
  await flush();
}
test('the board contains only four direction buttons and five empty cells', async () => {
  assert.equal((html.match(/class="empty"/g) || []).length, 5);
  assert.equal((html.match(/class="tile"/g) || []).length, 4);
  const f = await fixture();
  assert.equal(f.element('modal').open, false);
  assert.ok(Object.keys(mapping).every(direction => f.element(direction).disabled));
  assert.equal(f.element('records').children.length, 10);
  assert.match(html, /href="\.\.\/index\.html">메인 화면/);
});
test('the fixed yellow cue appears only after two seconds and correct input starts the next round', async () => {
  const f = await fixture(); await start(f);
  await f.advance(1999); assert.equal(f.cue(), undefined);
  await f.advance(1); const target = f.cue(); assert.ok(target);
  await f.advance(215); await f.key(target); await f.release(target);
  assert.equal(f.element('total-time').textContent, '0.215초');
  assert.equal(f.element('score').textContent, '21.5');
  await f.advance(650); assert.equal(f.element('round').textContent, '2 / 5');
  assert.equal(f.cue(), undefined); assert.equal(f.element('modal').open, false);
});
test('an early key or wrong direction produces Fail and Again resets all results', async () => {
  const f = await fixture(); await start(f); await f.key('north'); await f.release('north');
  assert.equal(f.element('modal-title').textContent, 'Fail');
  assert.equal(f.element('primary').textContent, 'Again?');
  await f.element('primary').emit('click');
  await f.advance(2000); const target = f.cue();
  const wrong = Object.keys(mapping).find(direction => direction !== target);
  await f.advance(200); await f.key(wrong);
  assert.equal(f.element('modal-title').textContent, 'Fail');
  assert.equal(f.element('score').textContent, '0.0');
});
test('a held key cannot auto-answer or fail the next flashing round', async () => {
  const f = await fixture(); await start(f); await f.advance(2000);
  const target = f.cue(); await f.advance(200); await f.key(target);
  await f.advance(650); await f.key(target, { repeat: true });
  assert.equal(f.element('modal').open, false);
  assert.equal(f.element('round').textContent, '2 / 5');
  await f.release(target);
});
test('five successes sum reaction times, allow name registration and persist on reopening', async () => {
  const storage = new Map(), f = await fixture({ storage }); await win(f);
  assert.equal(f.element('score').textContent, '105.0');
  assert.equal(f.element('total-time').textContent, '1.050초');
  assert.equal(f.element('name-form').hidden, false);
  f.element('player-name').value = '도원'; await f.element('name-form').emit('submit'); await flush();
  assert.equal(f.element('primary').textContent, 'Again?');
  const records = JSON.parse(storage.get('direction-reaction-best-v1'));
  assert.equal(records[0].name, '도원'); assert.equal(records[0].score, 105);
  const reopened = await fixture({ storage });
  assert.equal(reopened.element('records').children[0].children[1].textContent, '도원');
});
test('an outside-top-ten result skips the name form', async () => {
  const rounds = Array.from({ length: 5 }, () => ({ direction: 'east', input: 'east', reactionMs: 1 }));
  const storage = new Map([['direction-reaction-best-v1', JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: `existing-${i}`, name: '기존 기록', rounds, totalMs: 5, createdAt: i })))]]);
  const f = await fixture({ storage }); await win(f);
  assert.equal(f.element('name-form').hidden, true);
  assert.equal(f.element('primary').textContent, 'Again?');
});
test('hosted registration reaches the server and is visible to another visitor', async () => {
  let data = null, version = 0;
  const store = { async getWithMetadata() { return data ? { data: structuredClone(data), etag: String(version) } : null; }, async setJSON(key, value) { data = structuredClone(value); version++; return { modified: true }; } };
  const handler = createDirectionHandler(() => store);
  const f = await fixture({ hosted: true, handler }); await win(f);
  f.element('player-name').value = '서버 기록'; await f.element('name-form').emit('submit'); await flush();
  assert.equal(f.element('modal-title').textContent, '기록 등록 완료!');
  const next = await fixture({ hosted: true, handler });
  assert.equal(next.element('records').children[0].children[1].textContent, '서버 기록');
  assert.equal(next.element('records').children[0].children[2].textContent, '105.0');
});
test('network failure shows retry without claiming the result was saved', async () => {
  const f = await fixture({ hosted: true, handler: async () => Response.json({ error: 'offline' }, { status: 503 }) });
  await win(f);
  assert.equal(f.element('name-form').hidden, true);
  assert.equal(f.element('primary').textContent, '기록 다시 확인');
  assert.notEqual(f.element('modal-title').textContent, '기록 등록 완료!');
});

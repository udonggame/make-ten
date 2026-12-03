import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createHandler } from '../netlify/lib/leaderboard.mjs';

// A DOM fixture for event/state tests. This does not replace visual browser QA.
class Element {
  constructor() {
    this.children = []; this.listeners = {}; this.hidden = false; this.open = false;
    this.disabled = false; this.value = ''; this.textContent = ''; this.dataset = {}; this.style = {};
    this.classes = new Set(); this.attributes = {};
    this.classList = {
      add: (...items) => items.forEach(x => this.classes.add(x)),
      remove: (...items) => items.forEach(x => this.classes.delete(x)),
      toggle: (x, enabled) => { if (enabled ?? !this.classes.has(x)) this.classes.add(x); else this.classes.delete(x); }
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(event, callback) { (this.listeners[event] ||= []).push(callback); }
  async emit(event, options = {}) { if (!this.disabled) await Promise.all((this.listeners[event] || []).map(fn => fn({ preventDefault() {}, ...options }))); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
  remove() {}
}
const [core, app] = await Promise.all(['core.js', 'app.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
const flush = () => new Promise(resolve => setImmediate(resolve));
async function fixture({ storage = new Map(), hosted = false, handler = null } = {}) {
  const elements = new Map();
  const element = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  element('progress').children = Array.from({ length: 10 }, () => new Element());
  let now = 0;
  const context = vm.createContext({
    console, Date, Math, Uint32Array, AbortSignal,
    document: { getElementById: element, createElement: () => new Element(), body: new Element() },
    window: { addEventListener() {} },
    location: { protocol: hosted ? 'https:' : 'file:' },
    crypto: { getRandomValues(array) { array[0] = 123; return array; }, randomUUID: () => 'test-record-12345' },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    performance: { now: () => now },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: true }), setTimeout: () => 0,
    fetch: async (path, options = {}) => handler(new Request(`https://make-ten.example${path}`, options))
  });
  vm.runInContext(core, context); vm.runInContext(app, context);
  await flush();
  return { element, storage, context, async click(index) { now += 100; await element('board').children[index].emit('click'); await flush(); } };
}
function findTen(board) {
  const sums = new Map([[0, []]]);
  for (let i = 0; i < 25; i++) for (const [sum, indices] of [...sums]) {
    if (sum + board[i] === 10) return [...indices, i];
    if (sum + board[i] < 10 && !sums.has(sum + board[i])) sums.set(sum + board[i], [...indices, i]);
  }
  throw new Error('No ten available');
}
async function win(f) {
  await f.element('primary').emit('click');
  for (let round = 0; round < 10; round++) {
    const numbers = f.element('board').children.map(cell => Number(cell.textContent));
    for (const index of findTen(numbers)) await f.click(index);
  }
  await flush();
}
test('start screen opens, renders exactly 25 cells and waits to start timing', async () => {
  const f = await fixture();
  assert.equal(f.element('modal').open, true);
  assert.equal(f.element('board').children.length, 25);
  assert.ok(f.element('board').children.every(cell => cell.disabled));
  await f.element('primary').emit('click');
  assert.equal(f.element('modal').open, false);
  assert.ok(f.element('board').children.every(cell => !cell.disabled));
  assert.equal(f.element('timer').textContent, '00:00.000');
});
test('selected cell changes color and cannot be counted twice', async () => {
  const f = await fixture(); await f.element('primary').emit('click');
  const value = f.element('board').children[0].textContent;
  await f.click(0); await f.click(0);
  assert.ok(f.element('board').children[0].classes.has('selected'));
  assert.equal(Number(f.element('sum').textContent), Number(value));
});
test('failure opens Fail/Again and restarting clears score and selection', async () => {
  const f = await fixture(); await f.element('primary').emit('click');
  const high = f.element('board').children.map((cell, i) => Number(cell.textContent) > 5 ? i : -1).filter(i => i >= 0);
  await f.click(high[0]); await f.click(high[1]);
  assert.equal(f.element('modal-title').textContent, 'Fail');
  assert.equal(f.element('primary').textContent, 'Again?');
  await f.element('primary').emit('click');
  assert.equal(Number(f.element('score').textContent), 0);
  assert.equal(Number(f.element('sum').textContent), 0);
  assert.equal(f.element('modal').open, false);
});
test('a winning local record saves by name and survives reopening the page', async () => {
  const storage = new Map(); const f = await fixture({ storage });
  await win(f);
  assert.equal(Number(f.element('score').textContent), 100);
  assert.equal(f.element('name-form').hidden, false);
  f.element('player-name').value = '도원';
  await f.element('name-form').emit('submit'); await flush();
  assert.equal(f.element('primary').textContent, 'Again?');
  assert.equal(JSON.parse(storage.get('make-ten-best-times-v1'))[0].name, '도원');
  const reopened = await fixture({ storage });
  assert.equal(reopened.element('records').children[0].children[1].textContent, '도원');
});
test('a time outside top ten skips name entry and offers Again', async () => {
  const storage = new Map([['make-ten-best-times-v1', JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: `saved-${i}`, name: '기존 기록', elapsedMs: i + 1, createdAt: i })))]]);
  const f = await fixture({ storage }); await win(f);
  assert.equal(f.element('name-form').hidden, true);
  assert.equal(f.element('primary').textContent, 'Again?');
});
test('hosted play saves through the function and a second visitor sees the record', async () => {
  let data = null, etag = 0;
  const store = {
    async getWithMetadata() { return data ? { data: structuredClone(data), etag: String(etag) } : null; },
    async setJSON(key, value) { data = structuredClone(value); etag++; return { modified: true }; }
  };
  const handler = createHandler(() => store);
  const first = await fixture({ hosted: true, handler }); await win(first);
  first.element('player-name').value = 'MakeTen';
  await first.element('name-form').emit('submit'); await flush();
  assert.equal(first.element('modal-title').textContent, '기록 등록 완료!');
  const second = await fixture({ hosted: true, handler });
  assert.equal(second.element('records').children[0].children[1].textContent, 'MakeTen');
  assert.equal(second.element('storage-status').textContent, '전체 방문자의 기록이 저장됩니다.');
});

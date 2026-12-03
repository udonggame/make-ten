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
  const navigations = [];
  const context = vm.createContext({
    console, Date, Math, Uint32Array, AbortSignal, URL,
    document: { getElementById: element, createElement: () => new Element(), body: new Element() },
    window: { addEventListener() {} },
    location: { protocol: hosted ? 'https:' : 'file:', href: hosted ? 'https://make-ten.example/make-ten/index.html' : 'file:///game-hub/make-ten/index.html', assign: url => navigations.push(url) },
    crypto: { getRandomValues(array) { array[0] = 123; return array; }, randomUUID: () => 'test-record-12345' },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    performance: { now: () => now },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: true }), setTimeout: () => 0,
    fetch: async (path, options = {}) => handler(new Request(`https://make-ten.example${path}`, options))
  });
  vm.runInContext(core, context); vm.runInContext(app, context);
  await flush();
  return { element, storage, context, navigations, async click(index) { now += 100; await element('board').children[index].emit('click'); await flush(); } };
}
function findTen(board) {
  const sums = new Map([[0, []]]);
  for (let i = 0; i < 25; i++) for (const [sum, indices] of [...sums]) {
    if (sum + board[i] === 10) return [...indices, i];
    if (sum + board[i] < 10 && !sums.has(sum + board[i])) sums.set(sum + board[i], [...indices, i]);
  }
  throw new Error('No ten available');
}
async function start(f) {
  await f.element('board-start').emit('click');
  await f.element('primary').emit('click');
}
async function win(f) {
  await start(f);
  for (let round = 0; round < 10; round++) {
    const numbers = f.element('board').children.map(cell => Number(cell.textContent));
    for (const index of findTen(numbers)) await f.click(index);
  }
  await flush();
}
test('main screen shows the board, leaderboard and start button without a modal', async () => {
  const f = await fixture();
  assert.equal(f.element('modal').open, false);
  assert.equal(f.element('board-start-panel').hidden, false);
  assert.equal(f.element('board').children.length, 25);
  assert.equal(f.element('records').children.length, 10);
  assert.ok(f.element('board').children.every(cell => cell.disabled));
  await start(f);
  assert.equal(f.element('modal').open, false);
  assert.equal(f.element('board-start-panel').hidden, true);
  assert.ok(f.element('board').children.every(cell => !cell.disabled));
  assert.equal(f.element('timer').textContent, '00:00.000');
});
test('selected cell changes color and cannot be counted twice', async () => {
  const f = await fixture(); await start(f);
  const value = f.element('board').children[0].textContent;
  await f.click(0); await f.click(0);
  assert.ok(f.element('board').children[0].classes.has('selected'));
  assert.equal(Number(f.element('sum').textContent), Number(value));
});
test('failure opens Fail/Again and restarting clears score and selection', async () => {
  const f = await fixture(); await start(f);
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
test('start dialog home button navigates to the game selection page without starting', async () => {
  const f = await fixture();
  await f.element('board-start').emit('click');
  assert.equal(f.element('modal').open, true);
  assert.equal(f.element('secondary').textContent, '메인 화면');
  assert.equal(f.element('secondary').hidden, false);
  await f.element('secondary').emit('click');
  assert.equal(f.element('modal').open, false);
  assert.deepEqual(f.navigations, ['file:///game-hub/index.html']);
  assert.equal(f.element('timer').textContent, '00:00.000');
  assert.ok(f.element('board').children.every(cell => cell.disabled));
});
test('failure offers home beside Again and navigates to the selection page', async () => {
  const f = await fixture(); await start(f);
  const high = f.element('board').children.map((cell, i) => Number(cell.textContent) > 5 ? i : -1).filter(i => i >= 0);
  await f.click(high[0]); await f.click(high[1]);
  assert.equal(f.element('primary').textContent, 'Again?');
  assert.equal(f.element('secondary').textContent, '메인 화면');
  await f.element('secondary').emit('click');
  assert.equal(f.element('modal').open, false);
  assert.deepEqual(f.navigations, ['file:///game-hub/index.html']);
});
test('returning to game selection preserves the leaderboard on the next visit', async () => {
  const f = await fixture(); await win(f);
  f.element('player-name').value = 'Home test';
  await f.element('name-form').emit('submit');
  assert.equal(f.element('primary').textContent, 'Again?');
  assert.equal(f.element('secondary').textContent, '메인 화면');
  await f.element('secondary').emit('click'); await flush();
  assert.equal(f.element('records').children[0].children[1].textContent, 'Home test');
  assert.deepEqual(f.navigations, ['file:///game-hub/index.html']);
  const nextVisit = await fixture({ storage: f.storage });
  assert.equal(nextVisit.element('records').children[0].children[1].textContent, 'Home test');
  await start(nextVisit);
  assert.equal(nextVisit.element('modal').open, false);
  assert.equal(Number(nextVisit.element('score').textContent), 0);
  assert.ok(nextVisit.element('board').children.every(cell => !cell.disabled));
});
test('returning home from the name entry screen leaves an unsaved run unregistered', async () => {
  const f = await fixture(); await win(f);
  assert.equal(f.element('name-form').hidden, false);
  await f.element('secondary').emit('click'); await flush();
  assert.equal(f.element('modal').open, false);
  assert.deepEqual(f.navigations, ['file:///game-hub/index.html']);
  assert.equal(f.storage.has('make-ten-best-times-v1'), false);
});
test('an in-flight ranking request cannot reopen name entry after returning home', async () => {
  let reads = 0, resolveRanking;
  const pending = new Promise(resolve => { resolveRanking = resolve; });
  const handler = async request => {
    if (request.method === 'GET' && ++reads === 2) return pending;
    return Response.json({ records: [] });
  };
  const f = await fixture({ hosted: true, handler });
  await win(f);
  assert.equal(f.element('modal').open, true);
  await f.element('secondary').emit('click');
  resolveRanking(Response.json({ records: [] })); await flush(); await flush();
  assert.equal(f.element('modal').open, false);
  assert.equal(f.element('name-form').hidden, true);
  assert.deepEqual(f.navigations, ['https://make-ten.example/index.html']);
});
test('header and logo both return to the game selection page', async () => {
  const f = await fixture({ hosted: true, handler: async () => Response.json({ records: [] }) });
  await f.element('header-home').emit('click');
  await f.element('home-link').emit('click');
  assert.deepEqual(f.navigations, ['https://make-ten.example/index.html', 'https://make-ten.example/index.html']);
});

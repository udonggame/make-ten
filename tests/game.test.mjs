import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/core.js';
const { Game, hasTen, validateRun, qualifies, sortRecords, formatTime } = globalThis.MakeTenCore;

export function findTen(board) {
  const sums = new Map([[0, []]]);
  for (let i = 0; i < board.length; i++) {
    for (const [sum, indices] of [...sums]) {
      const total = sum + board[i];
      if (total === 10) return [...indices, i];
      if (total < 10 && !sums.has(total)) sums.set(total, [...indices, i]);
    }
  }
  throw new Error('No possible ten');
}
export function completeGame(seed = 123) {
  const game = new Game(seed);
  while (game.status === 'playing') for (const index of findTen(game.board)) game.select(index);
  return game;
}
test('25 random digits, all within 1..9, and deterministic replay', () => {
  for (let seed = 0; seed < 100; seed++) {
    const a = new Game(seed);
    assert.equal(a.board.length, 25);
    assert.ok(a.board.every(n => n >= 1 && n <= 9 && Number.isInteger(n)));
    assert.deepEqual(a.board, new Game(seed).board);
    assert.ok(hasTen(a.board));
  }
});
test('a click selects a cell; repeated or invalid clicks add nothing', () => {
  const game = new Game(42);
  const n = game.board[0];
  assert.equal(game.select(0).type, 'selected');
  assert.equal(game.sum, n);
  assert.deepEqual(game.selected, [0]);
  for (const index of [0, -1, 25, 1.5, '1', NaN]) assert.equal(game.select(index).type, 'ignored');
  assert.equal(game.sum, n);
});
test('exactly ten resets only selected cells and adds exactly ten points', () => {
  const game = new Game(100);
  const before = [...game.board];
  const indices = findTen(before);
  let result;
  for (const index of indices) result = game.select(index);
  assert.equal(result.type, 'matched'); assert.equal(game.score, 10);
  assert.equal(game.sum, 0); assert.deepEqual(game.selected, []);
  before.forEach((value, index) => { if (!indices.includes(index)) assert.equal(game.board[index], value); });
});
test('going over ten fails immediately and locks the game', () => {
  const game = new Game(2); game.board = Array(25).fill(9);
  game.select(0);
  assert.equal(game.select(1).type, 'failed'); assert.equal(game.sum, 18);
  assert.equal(game.score, 0); assert.equal(game.select(2).type, 'ignored');
});
test('100 complete games reach exactly 100 and every refill remains solvable', () => {
  for (let seed = 0; seed < 100; seed++) {
    const game = new Game(seed);
    for (let round = 0; round < 10; round++) {
      assert.ok(hasTen(game.board));
      for (const index of findTen(game.board)) game.select(index);
      assert.equal(game.score, (round + 1) * 10);
    }
    assert.equal(game.status, 'won'); assert.equal(game.select(0).type, 'ignored');
    assert.ok(validateRun(seed, game.moves));
  }
});
test('transcript rejects incomplete games, duplicates and modified moves', () => {
  const game = completeGame();
  assert.equal(validateRun(game.seed, game.moves.slice(0, 9)), false);
  assert.equal(validateRun(-1, game.moves), false);
  const changed = structuredClone(game.moves); changed[0] = [0, 0];
  assert.equal(validateRun(game.seed, changed), false);
  assert.equal(validateRun(game.seed, null), false);
});
test('ranking keeps ten fastest, with earlier registrations first on ties', () => {
  const records = sortRecords(Array.from({ length: 15 }, (_, i) => ({ id: String(i), elapsedMs: 1000 + i, createdAt: i })));
  assert.equal(records.length, 10);
  assert.equal(qualifies(records, 1009), false);
  assert.equal(qualifies(records, 1008), true);
  assert.equal(qualifies([], 999999), true);
  assert.equal(sortRecords([{ elapsedMs: 1, createdAt: 2 }, { elapsedMs: 1, createdAt: 1 }])[0].createdAt, 1);
});
test('timer preserves milliseconds and handles minute rollover', () => {
  assert.equal(formatTime(0), '00:00.000');
  assert.equal(formatTime(61234), '01:01.234');
  assert.equal(formatTime(59999.9), '00:59.999');
  assert.equal(formatTime(3600000), '60:00.000');
});

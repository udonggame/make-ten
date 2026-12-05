import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/directions/core.js';
const { Game, DIRECTIONS, validateRounds, totalOf, scoreOf, qualifies, sortRecords, formatTime } = globalThis.DirectionGameCore;

test('a round flashes for two full seconds, then fixes a target until input', () => {
  const game = new Game(() => 0);
  game.begin(50);
  const first = game.highlight;
  game.tick(150);
  assert.notEqual(game.highlight, first);
  game.tick(2049); assert.equal(game.phase, 'flashing');
  game.tick(2050); assert.equal(game.phase, 'waiting'); assert.equal(game.cueAt, 2050);
  const target = game.target;
  game.tick(10000); assert.equal(game.target, target); assert.equal(game.cueAt, 2050);
});
test('early and wrong-direction inputs end the game; ready and between inputs are ignored', () => {
  const game = new Game(() => 0);
  assert.equal(game.input('north', 0).type, 'ignored');
  game.begin(0); assert.equal(game.input('north', 100).reason, 'early');
  assert.equal(game.input('north', 2000).type, 'ignored');
  const second = new Game(() => 0); second.begin(0); second.tick(2000);
  assert.equal(second.input('east', 2200).reason, 'wrong');
  const third = new Game(() => 0); third.begin(0); third.tick(2000);
  assert.equal(third.input('north', 2210).type, 'correct');
  assert.equal(third.input('north', 2220).type, 'ignored');
});
test('five reactions are measured from each fixed cue, summed and multiplied by 100 seconds', () => {
  const game = new Game(() => .65);
  const times = [210, 180, 230, 190, 240];
  let now = 0;
  for (let i = 0; i < 5; i++) {
    assert.equal(game.begin(now), true);
    game.tick(now + 2000);
    const result = game.input(game.target, now + 2000 + times[i]);
    assert.equal(result.reactionMs, times[i]);
    assert.equal(result.type, i === 4 ? 'won' : 'correct');
    now += 3000;
  }
  assert.equal(game.totalMs, 1050); assert.equal(game.score, 105);
  assert.equal(game.phase, 'won'); assert.equal(game.round, 5);
  assert.equal(game.begin(now), false); assert.equal(game.input('north', now).type, 'ignored');
  assert.ok(validateRounds(game.rounds));
  assert.equal(formatTime(game.totalMs), '1.050초');
});
test('all four directions can be targets and invalid timestamps cannot make negative records', () => {
  for (let i = 0; i < 4; i++) {
    const game = new Game(() => (i + .1) / 4); game.begin(0); game.tick(2000);
    assert.equal(game.target, DIRECTIONS[i]);
    assert.equal(game.input(game.target, 1999).type, 'ignored');
    assert.equal(game.input('diagonal', 2010).type, 'ignored');
    assert.equal(game.input(game.target, 2200).reactionMs, 200);
  }
});
test('ranking retains only ten lowest totals, with existing times winning equal-time ties', () => {
  const records = sortRecords(Array.from({ length: 12 }, (_, i) => ({ totalMs: 1000 + i, createdAt: i })));
  assert.equal(records.length, 10); assert.equal(records[0].totalMs, 1000);
  assert.equal(qualifies(records, 1009), false); assert.equal(qualifies(records, 999), true);
  assert.equal(qualifies([], 10000), true);
  assert.equal(scoreOf(1175), 117.5);
  const valid = Array.from({ length: 5 }, () => ({ direction: 'west', input: 'west', reactionMs: 235 }));
  assert.ok(validateRounds(valid)); assert.equal(totalOf(valid), 1175);
  assert.equal(validateRounds(valid.slice(1)), false);
  assert.equal(validateRounds([{ ...valid[0], input: 'east' }, ...valid.slice(1)]), false);
  assert.equal(validateRounds([{ ...valid[0], reactionMs: -1 }, ...valid.slice(1)]), false);
});

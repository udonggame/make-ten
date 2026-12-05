(() => {
  'use strict';
  const DIRECTIONS = Object.freeze(['north', 'east', 'south', 'west']);
  const FLASH_DURATION_MS = 2000;
  const ROUND_COUNT = 5;
  class Game {
    constructor(random = Math.random) {
      this.random = random;
      this.phase = 'ready';
      this.round = 0;
      this.rounds = [];
      this.highlight = null;
      this.target = null;
      this.cueAt = null;
      this.reason = null;
    }
    direction(except = null) {
      const choices = DIRECTIONS.filter(direction => direction !== except);
      return choices[Math.min(choices.length - 1, Math.floor(this.random() * choices.length))];
    }
    begin(now) {
      if (!['ready', 'between'].includes(this.phase) || !Number.isFinite(now)) return false;
      this.round++;
      this.phase = 'flashing';
      this.startedAt = now;
      this.highlight = this.direction();
      this.target = null; this.cueAt = null;
      this.nextFlashAt = now + 90 + Math.floor(this.random() * 40);
      return true;
    }
    tick(now) {
      if (this.phase !== 'flashing') return false;
      if (now - this.startedAt >= FLASH_DURATION_MS) {
        this.phase = 'waiting';
        this.target = this.direction();
        this.highlight = this.target;
        this.cueAt = now;
        return true;
      }
      if (now >= this.nextFlashAt) {
        this.highlight = this.direction(this.highlight);
        this.nextFlashAt = now + 90 + Math.floor(this.random() * 40);
        return true;
      }
      return false;
    }
    input(direction, now) {
      if (!DIRECTIONS.includes(direction) || !['flashing', 'waiting'].includes(this.phase)) return { type: 'ignored' };
      if (this.phase === 'flashing') return this.fail('early');
      if (!Number.isFinite(now) || now < this.cueAt) return { type: 'ignored' };
      if (direction !== this.target) return this.fail('wrong');
      const reactionMs = Math.max(1, Math.round(now - this.cueAt));
      this.rounds.push({ direction: this.target, input: direction, reactionMs });
      this.phase = this.rounds.length === ROUND_COUNT ? 'won' : 'between';
      return { type: this.phase === 'won' ? 'won' : 'correct', reactionMs };
    }
    fail(reason) { this.phase = 'failed'; this.reason = reason; return { type: 'failed', reason }; }
    get totalMs() { return this.rounds.reduce((sum, round) => sum + round.reactionMs, 0); }
    get score() { return scoreOf(this.totalMs); }
  }
  function validateRounds(rounds) {
    return Array.isArray(rounds) && rounds.length === ROUND_COUNT && rounds.every(round => round && DIRECTIONS.includes(round.direction) && round.input === round.direction && Number.isSafeInteger(round.reactionMs) && round.reactionMs >= 1 && round.reactionMs <= 3600000);
  }
  const totalOf = rounds => rounds.reduce((sum, round) => sum + round.reactionMs, 0);
  const scoreOf = totalMs => totalMs / 10;
  const formatTime = ms => `${(ms / 1000).toFixed(3)}초`;
  const formatScore = totalMs => scoreOf(totalMs).toFixed(1);
  const sortRecords = records => [...records].sort((a, b) => a.totalMs - b.totalMs || a.createdAt - b.createdAt).slice(0, 10);
  const qualifies = (records, totalMs) => records.length < 10 || totalMs < records[9].totalMs;
  globalThis.DirectionGameCore = Object.freeze({ Game, DIRECTIONS, FLASH_DURATION_MS, ROUND_COUNT, validateRounds, totalOf, scoreOf, formatTime, formatScore, sortRecords, qualifies });
})();

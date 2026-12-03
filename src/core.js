/* Shared by the browser and the Netlify function. No DOM or network access. */
(() => {
  'use strict';
  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let n = value;
      n = Math.imul(n ^ n >>> 15, n | 1);
      n ^= n + Math.imul(n ^ n >>> 7, n | 61);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }
  function hasTen(board) {
    const possible = new Set([0]);
    for (const value of board) {
      for (const sum of [...possible]) {
        if (sum + value === 10) return true;
        if (sum + value < 10) possible.add(sum + value);
      }
    }
    return false;
  }
  class Game {
    constructor(seed) {
      this.seed = seed >>> 0;
      this.random = seededRandom(this.seed);
      this.board = Array.from({ length: 25 }, () => this.digit());
      this.selected = [];
      this.sum = 0;
      this.score = 0;
      this.moves = [];
      this.status = 'playing';
      this.ensureSolvable([23, 24]);
    }
    digit() { return 1 + Math.floor(this.random() * 9); }
    ensureSolvable(indices) {
      for (let attempt = 0; !hasTen(this.board); attempt++) {
        if (attempt >= 100) {
          this.board[indices[0]] = 1;
          this.board[indices[1]] = 9;
          break;
        }
        for (const i of indices) this.board[i] = this.digit();
      }
    }
    select(index) {
      if (this.status !== 'playing' || !Number.isInteger(index) || index < 0 || index >= 25 || this.selected.includes(index)) {
        return { type: 'ignored' };
      }
      this.selected.push(index);
      this.sum += this.board[index];
      if (this.sum > 10) {
        this.status = 'failed';
        return { type: 'failed', sum: this.sum, indices: [...this.selected] };
      }
      if (this.sum < 10) return { type: 'selected', sum: this.sum };
      const indices = [...this.selected];
      this.moves.push(indices);
      this.score += 10;
      for (const i of indices) this.board[i] = this.digit();
      this.ensureSolvable(indices);
      this.selected = [];
      this.sum = 0;
      if (this.score === 100) this.status = 'won';
      return { type: this.status === 'won' ? 'won' : 'matched', indices };
    }
  }
  function validateRun(seed, moves) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xFFFFFFFF || !Array.isArray(moves) || moves.length !== 10) return false;
    const game = new Game(seed);
    for (const group of moves) {
      if (!Array.isArray(group) || group.length < 2 || group.length > 10 || new Set(group).size !== group.length) return false;
      for (let i = 0; i < group.length; i++) {
        const result = game.select(group[i]);
        const expected = i === group.length - 1 ? (game.score === 100 ? 'won' : 'matched') : 'selected';
        if (result.type !== expected) return false;
      }
    }
    return game.status === 'won' && game.score === 100;
  }
  const sortRecords = records => [...records].sort((a, b) => a.elapsedMs - b.elapsedMs || a.createdAt - b.createdAt).slice(0, 10);
  const qualifies = (records, elapsedMs) => records.length < 10 || elapsedMs < records[9].elapsedMs;
  function formatTime(ms) {
    const n = Math.max(0, Math.floor(ms));
    return `${String(Math.floor(n / 60000)).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}.${String(n % 1000).padStart(3, '0')}`;
  }
  globalThis.MakeTenCore = Object.freeze({ Game, seededRandom, hasTen, validateRun, sortRecords, qualifies, formatTime });
})();

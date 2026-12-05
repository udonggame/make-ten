import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [hub, game, configText, server, directionGame] = await Promise.all([
  read('dist/index.html'), read('dist/make-ten/index.html'),
  read('src/hub-config.json'), read('netlify/functions/leaderboard.mjs'), read('dist/directions/index.html')
]);
test('main page contains three real game choices and their correct destinations', () => {
  assert.match(hub, /<title>UDONG GAME — 게임 선택<\/title>/);
  assert.match(hub, /id="make-ten-link" href="\.\/make-ten\/index\.html"/);
  assert.match(hub, /id="chogamgak-link" href="https:\/\/chogamgak-game\.netlify\.app\/"/);
  assert.match(hub, /id="directions-link" href="\.\/directions\/index\.html"/);
  assert.match(hub, /3 GAMES/); assert.match(hub, /동서남북/);
  assert.match(hub, /Make Ten/); assert.match(hub, /초감각 게임/);
  assert.equal(hub.includes('__SECOND_GAME_HREF__'), false);
  assert.equal(JSON.parse(configText).chogamgakUrl, 'https://chogamgak-game.netlify.app/');
});
test('Make Ten is under its own route and links back to the game selection page', () => {
  assert.match(game, /id="header-home"[^>]*href="\.\.\/index\.html"/);
  assert.match(game, /location\.assign\(new URL\('\.\.\/index\.html', location\.href\)\.href\)/);
  assert.match(game, /const api = '\/api\/leaderboard'/);
  assert.match(server, /name: 'make-ten-v1'/);
  assert.equal(new URL('../index.html', 'https://make-ten-josi.netlify.app/make-ten/index.html').href, 'https://make-ten-josi.netlify.app/index.html');
});
test('compiled pages have unique ids and all embedded scripts parse', () => {
  for (const html of [hub, game, directionGame]) {
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script[1]);
    assert.equal(/INJECT_(?:DIRECTION_)?(STYLE|CORE|APP)/.test(html), false);
  }
});

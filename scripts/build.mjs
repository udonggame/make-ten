import { mkdir, readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [html, css, core, app, hub, configText, directionHtml, directionCss, directionCore, directionApp] = await Promise.all([
  read('src/index.html'), read('src/style.css'), read('src/core.js'), read('src/app.js'),
  read('src/hub.html'), read('src/hub-config.json'),
  read('src/directions/index.html'), read('src/directions/style.css'),
  read('src/directions/core.js'), read('src/directions/app.js')
]);
const config = JSON.parse(configText);
if (typeof config.chogamgakUrl !== 'string') throw new Error('초감각 게임의 배포 주소를 src/hub-config.json에 설정해주세요.');
const secondGame = new URL(config.chogamgakUrl);
if (secondGame.protocol !== 'https:' || secondGame.username || secondGame.password) throw new Error('초감각 게임 주소에는 HTTPS 공개 주소가 필요합니다.');
const escapeAttribute = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hubOutput = hub.replace('__SECOND_GAME_HREF__', escapeAttribute(secondGame.href));
const output = html.replace('/* INJECT_STYLE */', css)
  .replace('/* INJECT_CORE */', core).replace('/* INJECT_APP */', app);
if (/INJECT_(STYLE|CORE|APP)/.test(output)) throw new Error('Unfilled page template');
const directionOutput = directionHtml.replace('/* INJECT_DIRECTION_STYLE */', directionCss)
  .replace('/* INJECT_DIRECTION_CORE */', directionCore).replace('/* INJECT_DIRECTION_APP */', directionApp);
if (/INJECT_DIRECTION_/.test(directionOutput)) throw new Error('Unfilled direction game template');
await mkdir(new URL('dist/make-ten/', root), { recursive: true });
await mkdir(new URL('dist/directions/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), hubOutput, 'utf8');
await writeFile(new URL('dist/make-ten/index.html', root), output, 'utf8');
await writeFile(new URL('dist/directions/index.html', root), directionOutput, 'utf8');
console.log('Built game selection, Make Ten, and 동서남북.');

await mkdir(new URL('dist/addition/', root), { recursive: true });
await writeFile(new URL('dist/addition/index.html', root), await read('src/addition/index.html'), 'utf8');
console.log('Built Addition I.');

await import('./build-word-chain.mjs');

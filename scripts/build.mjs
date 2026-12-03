import { mkdir, readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [html, css, core, app, hub, configText] = await Promise.all([
  read('src/index.html'), read('src/style.css'), read('src/core.js'), read('src/app.js'),
  read('src/hub.html'), read('src/hub-config.json')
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
await mkdir(new URL('dist/make-ten/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), hubOutput, 'utf8');
await writeFile(new URL('dist/make-ten/index.html', root), output, 'utf8');
console.log('Built game selection at dist/index.html and Make Ten at dist/make-ten/index.html.');

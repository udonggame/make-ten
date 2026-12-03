import { mkdir, readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const [html, css, core, app] = await Promise.all([
  read('src/index.html'), read('src/style.css'), read('src/core.js'), read('src/app.js')
]);
const output = html.replace('/* INJECT_STYLE */', css)
  .replace('/* INJECT_CORE */', core).replace('/* INJECT_APP */', app);
if (/INJECT_(STYLE|CORE|APP)/.test(output)) throw new Error('Unfilled page template');
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), output, 'utf8');
console.log('Built dist/index.html (standalone, no external assets).');

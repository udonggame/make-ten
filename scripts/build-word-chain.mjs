import {mkdir,copyFile,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const output=new URL('dist/word-chain/',root);
await mkdir(output,{recursive:true});
const args=[new URL('scripts/build-word-dictionary.py',root).pathname,'--output',new URL('words.json',output).pathname];
if(process.env.WORDCHAIN_TEST_FIXTURE)args.push('--fixture',process.env.WORDCHAIN_TEST_FIXTURE);
execFileSync('python3',args,{stdio:'inherit',timeout:20*60*1000});
for(const filename of ['index.html','app.mjs','core.mjs','input.mjs','fail.webp','DICTIONARY.md']){
  await copyFile(new URL('src/word-chain/'+filename,root),new URL(filename,output));
}
const raw=await readFile(new URL('words.json',output));
await mkdir(new URL('netlify/lib/',root),{recursive:true});
await writeFile(new URL('netlify/lib/word-chain-data.json',root),raw);
console.log('Built 끝말잇기 game and dictionary.');

export const ROUNDS=10;
export const VERSION='word-chain-v2-10-20260605';
const HANGUL=/^[가-힣]{2,}$/u;
export function linksFrom(c){
  if(!c||!/^[가-힣]$/u.test(c))return [];
  const n=c.charCodeAt(0)-0xac00, onset=Math.floor(n/588), vowel=Math.floor(n%588/28), tail=n%28;
  let change=-1;
  if(onset===5) {
    if([2,6,7,12,17,20].includes(vowel))change=11;
    else if([0,1,8,11,13,18].includes(vowel))change=2;
  } else if(onset===2&&[6,12,17,20].includes(vowel))change=11;
  return change<0?[c]:[c,String.fromCharCode(0xac00+change*588+vowel*28+tail)];
}
export function linked(a,b){return typeof a==='string'&&typeof b==='string'&&linksFrom(a.at(-1)).includes(b[0]);}
export function rng(seed){
  let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
}
function sample(items,random,accept){
  // Lazy Fisher-Yates: a uniformly random traversal; first allowed item is uniform.
  const copy=items.slice();
  for(let i=copy.length-1;i>=0;i--){
    const k=Math.floor(random()*(i+1)),v=copy[k];copy[k]=copy[i];
    if(accept(v))return v;
  }
  return null;
}
export class Dictionary{
  constructor(words){
    this.words=[...new Set(words.filter(w=>typeof w==='string'&&HANGUL.test(w)))].sort();
    this.set=new Set(this.words);this.byFirst=new Map();this.next=new Map();
    for(const w of this.words){const c=w[0];if(!this.byFirst.has(c))this.byFirst.set(c,[]);this.byFirst.get(c).push(w);}
    this.starters=this.words.filter(w=>w.length===3);
    const last=new Set(this.words.map(w=>w.at(-1)));
    for(const c of last){this.next.set(c,linksFrom(c).flatMap(start=>this.byFirst.get(start)||[]));}
    const degree=w=>(this.next.get(w.at(-1))||[]).length;
    // High-connectivity words first for existence search, separate from uniform sampling.
    for(const c of last){this.next.get(c).sort((a,b)=>degree(b)-degree(a)||(a<b?-1:a>b?1:0));}
    this.reach=[last];
    for(let d=1;d<=2*ROUNDS+1;d++){
      this.reach.push(new Set([...last].filter(c=>(this.next.get(c)||[]).some(w=>this.reach[d-1].has(w.at(-1))))));
    }
  }
  candidates(w){return this.next.get(w.at(-1))||[];}
  // Exact finite path existence: all words distinct, including all past plays.
  exists(w,used,depth){
    if(depth<=0)return true;
    if(!this.reach[depth]?.has(w.at(-1)))return false;
    for(const n of this.candidates(w)){
      if(used.has(n)||!this.reach[depth-1].has(n.at(-1)))continue;
      if(depth===1)return true;
      used.add(n);const ok=this.exists(n,used,depth-1);used.delete(n);
      if(ok)return true;
    }
    return false;
  }
  choose(items,used,depth,random){
    return sample(items,random,w=>{
      if(used.has(w))return false;
      used.add(w);const safe=this.exists(w,used,depth);used.delete(w);return safe;
    });
  }
}
export class Game{
  constructor(dict,seed){this.dict=dict;this.random=rng(seed);this.used=new Set();this.steps=[];this.current=null;this.phase='ready';}
  start(){
    if(this.phase!=='ready')throw Error('already started');
    this.current=this.dict.choose(this.dict.starters,this.used,2*ROUNDS+1,this.random);
    if(!this.current)throw Error('Dictionary has no safe start');
    this.used.add(this.current);this.phase='play';return this.current;
  }
  submit(raw,ms){
    if(this.phase!=='play')return {ok:false,reason:'not-playing'};
    const word=String(raw).normalize('NFC').trim();
    const fail=reason=>{this.phase='fail';return {ok:false,reason,word};};
    if(!HANGUL.test(word))return fail('format');
    if(!linked(this.current,word))return fail('link');
    if(this.used.has(word))return fail('repeat');
    if(!this.dict.set.has(word))return fail('unknown');
    if(!Number.isSafeInteger(ms)||ms<1||ms>3600000)return fail('time');
    this.used.add(word);
    const i=this.steps.length+1;
    const reply=this.dict.choose(this.dict.candidates(word),this.used,2*(ROUNDS-i)+1,this.random);
    if(!reply)return fail('deadend');
    this.steps.push({prompt:this.current,word,ms,reply});
    if(i===ROUNDS){this.phase='win';return {ok:true,won:true,word,reply};}
    this.used.add(reply);this.current=reply;
    return {ok:true,won:false,word,reply};
  }
  get elapsed(){return this.steps.reduce((total,s)=>total+s.ms,0);}
}
export function verify(dict,seed,steps){
  if(!Array.isArray(steps)||steps.length!==ROUNDS)return null;
  const g=new Game(dict,seed);g.start();
  for(const s of steps){
    if(!s||s.prompt!==g.current||typeof s.word!=='string'||s.word.length>100||!Number.isSafeInteger(s.ms))return null;
    const r=g.submit(s.word,s.ms);
    if(!r.ok||r.reply!==s.reply)return null;
  }
  return g.phase==='win'?g.elapsed:null;
}
export const sortRecords=records=>[...records].sort((a,b)=>a.ms-b.ms||a.createdAt-b.createdAt).slice(0,10);
export const formatTime=ms=>(ms/1000).toFixed(3)+'초';

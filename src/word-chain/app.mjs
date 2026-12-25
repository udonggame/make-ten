import {Dictionary,Game,linksFrom,formatTime,sortRecords,VERSION,ROUNDS} from './core.mjs';
import {createAnswerInput} from './input.mjs';
const $=id=>document.getElementById(id),API='/api/word-chain-leaderboard',LOCAL='udong.word-chain.practice-v2-10';
const elements=['ready','play','win','fail'];let dict=null,game=null,mode='loading',run=null,verified=false,serial=0,beginAt=0,timer=0,elapsed=0,saving=false,local=[];
try{local=sortRecords(JSON.parse(localStorage.getItem(LOCAL)||'[]'));}catch{}
const reasons={format:'한글 두 글자 이상의 명사를 입력해야 해요.',link:'앞 단어의 마지막 글자로 시작해야 해요.',repeat:'이번 게임에서 이미 사용한 단어예요.',unknown:'게임 사전에 등록된 일반 명사가 아니에요.',deadend:'한방 단어 또는 남은 라운드까지 이어갈 수 없는 단어예요.',time:'유효한 시간이 아니에요.'};
function show(id){for(const n of elements)$(n).hidden=n!==id;}
function time(ms){$('time').textContent=(Math.max(ms,0)/1000).toFixed(3);}
function tick(now){if(mode==='play'){time(elapsed+Math.max(0,now-beginAt));timer=requestAnimationFrame(tick);}}
function hud(){const n=game?.steps.length||0;$('round').textContent=Math.min(n+1,ROUNDS);$('progress').setAttribute('aria-label',n+'회 성공');[...$('progress').children].forEach((e,i)=>{e.classList.toggle('done',i<n);e.classList.toggle('active',i===n&&mode==='play');});}
function resetHistory(w){$('history').replaceChildren();addHistory(w,false);}
function addHistory(w,isUser){const h=$('history');if(h.children.length){const a=document.createElement('span');a.className='arrow';a.textContent='→';h.append(a);}const chip=document.createElement('span');chip.className='chip'+(isUser?' user':'');chip.textContent=w;chip.title=(isUser?'나: ':'컴퓨터: ')+w;h.append(chip);}
function prompt(w){const p=$('prompt');p.replaceChildren();p.classList.toggle('long',w.length>5);p.setAttribute('aria-label','컴퓨터 제시 단어: '+w);[...w].forEach((c,i)=>{const el=document.createElement('span');el.className='tile'+(i===w.length-1?' highlight':'');el.textContent=c;p.append(el);});const a=$('allowed');a.replaceChildren();const strong=document.createElement('strong');strong.textContent=linksFrom(w.at(-1)).join(' / ');a.append(strong,' 로 시작하는 명사');}
function beginTurn(v,w){if(v!==serial)return;mode='between';prompt(w);$('answer').value='';$('status').textContent='이어지는 단어를 입력하세요.';$('submit').disabled=true;show('play');hud();
  // Start only upon rendering the next prompt, never during the computation.
  requestAnimationFrame(()=>{if(v!==serial||mode!=='between')return;beginAt=performance.now();mode='play';$('submit').disabled=false;hud();$('answer').focus({preventScroll:true});timer=requestAnimationFrame(tick);});}
async function request(payload){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);try{const res=await fetch(API,{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined,cache:'no-store',signal:controller.signal});const data=await res.json();if(!res.ok)throw Error(data.error||'기록 서버 오류');return data;}finally{clearTimeout(timeout);}}
function ranks(records){const r=$('ranks');r.replaceChildren();for(let i=0;i<10;i++){const row=records[i],li=document.createElement('li');if(!row)li.className='empty';for(const t of [String(i+1).padStart(2,'0'),row?.name||'—',row?formatTime(row.ms):'—']){const el=document.createElement('span');el.textContent=t;li.append(el);}r.append(li);}}
async function refresh(){try{const data=await request();if(!Array.isArray(data.records))throw Error('invalid');ranks(data.records);$('rankStatus').textContent='온라인 공유 순위표';$('connection').textContent='온라인 기록 연결됨';}catch{ranks(local);$('rankStatus').textContent='기기 기록 · 오프라인';$('connection').textContent='오프라인 연습 가능';}}
async function start(){
  if(!dict||mode==='starting')return;
  const v=++serial;answerInput.reset();cancelAnimationFrame(timer);mode='starting';elapsed=0;run=null;verified=false;saving=false;time(0);for(const id of ['start','retry','again'])$(id).disabled=true;
  $('start').textContent='준비 중…';$('retry').textContent='준비 중…';$('again').textContent='준비 중…';
  let seed=crypto.getRandomValues(new Uint32Array(1))[0];
  try{const r=await request({action:'start',version:VERSION});if(r.version!==VERSION||!Number.isInteger(r.seed)||typeof r.id!=='string')throw Error('invalid');seed=r.seed;run=r.id;$('connection').textContent='온라인 기록 연결됨';}catch{$('connection').textContent='연습 모드 · 온라인 미등록';}
  if(v!==serial)return;
  for(const id of ['start','retry','again'])$(id).disabled=false;
  $('start').textContent='게임 시작';$('retry').textContent='다시 도전';$('again').textContent='다시 도전';
  try{game=new Game(dict,seed);const w=game.start();resetHistory(w);beginTurn(v,w);}
  catch{mode='ready';show('ready');$('loading').textContent='시작 단어를 선택하지 못했습니다. 다시 시작해 주세요.';}
}
function fail(result){mode='fail';$('failReason').textContent=(result.word?'‘'+result.word+'’ · ':'')+(reasons[result.reason]||'잘못된 답입니다.');$('failTitle').textContent=result.reason==='deadend'?'한방 단어는 안 돼요!':'아쉽네요!';$('submit').disabled=true;show('fail');$('retry').focus({preventScroll:true});hud();}
async function win(v){mode='win';show('win');hud();$('finalTime').textContent=formatTime(elapsed);$('save').disabled=true;$('save').textContent='기록 등록';$('saveForm').hidden=false;$('saveStatus').textContent=run?'10회 완주 기록 확인 중…':'오프라인 연습 기록은 이 기기에 저장됩니다.';try{$('nickname').value=localStorage.getItem('udong.word-chain.nickname')||'';}catch{}
  if(run){try{const r=await request({action:'finish',id:run,steps:game.steps});if(!r.accepted||r.ms!==elapsed)throw Error('검증 실패');if(v!==serial)return;verified=true;$('saveStatus').textContent='닉네임을 입력해 온라인 순위에 등록하세요.';}catch{if(v!==serial)return;run=null;$('saveStatus').textContent='온라인 검증 실패 · 기기 기록만 저장 가능합니다.';}}
  if(v===serial)$('save').disabled=false;
}
// Freeze at the first Enter or submit click, even if the Hangul IME needs
// a compositionend event before the final syllable is readable.
function lockAnswer(){
  if(mode!=='play')return null;
  const ms=Math.max(1,Math.round(performance.now()-beginAt)),v=serial;
  mode='checking';cancelAnimationFrame(timer);elapsed+=ms;time(elapsed);
  $('submit').disabled=true;$('status').textContent='단어 확인 중…';
  return {v,ms};
}
function commitAnswer({v,ms},word){
  if(v!==serial||mode!=='checking')return;
  const result=game.submit(word,ms);
  if(!result.ok){fail(result);return;}
  addHistory(result.word,true);
  if(result.won){win(v);return;}
  addHistory(result.reply,false);beginTurn(v,result.reply);
}
const answerInput=createAnswerInput({lock:lockAnswer,commit:commitAnswer,read:()=>$('answer').value});
async function save(e){e.preventDefault();if(mode!=='win'||saving||$('save').disabled)return;const name=$('nickname').value.normalize('NFKC').trim().replace(/\s+/g,' ');if(!name||[...name].length>16||/[\p{Cc}\p{Cf}]/u.test(name)){$('saveStatus').textContent='닉네임을 1~16자로 입력하세요.';return;}
  saving=true;$('save').disabled=true;const v=serial;try{localStorage.setItem('udong.word-chain.nickname',name);}catch{}
  try{if(run&&verified){const r=await request({action:'save',id:run,name});if(v!==serial)return;ranks(r.records);$('rankStatus').textContent='온라인 공유 순위표';$('saveStatus').textContent=r.ranked?'온라인 TOP 10 등록 완료!':'TOP 10 밖의 기록입니다. 다시 도전하세요!';}
    else{local=sortRecords([...local,{id:crypto.randomUUID?.()||String(Date.now()),name,ms:elapsed,createdAt:Date.now()}]);try{localStorage.setItem(LOCAL,JSON.stringify(local));}catch{}ranks(local);$('rankStatus').textContent='기기 기록 · 오프라인';$('saveStatus').textContent='이 기기에 기록했습니다.';}
    $('save').textContent='완료';
  }catch{if(v!==serial)return;$('saveStatus').textContent='등록에 실패했습니다. 다시 시도해 주세요.';$('save').disabled=false;}finally{if(v===serial)saving=false;}
}
$('answer').addEventListener('compositionstart',answerInput.compositionStart);
$('answer').addEventListener('compositionend',answerInput.compositionEnd);
$('answer').addEventListener('keydown',answerInput.keyDown);
$('answerForm').addEventListener('submit',answerInput.submit);$('saveForm').addEventListener('submit',save);$('start').onclick=$('retry').onclick=$('again').onclick=start;$('refresh').onclick=refresh;
ranks([]);refresh();
(async()=>{try{const r=await fetch('./words.json');if(!r.ok)throw Error('dictionary unavailable');const data=await r.json();if(!Array.isArray(data.words)||(!data.fixture&&data.words.length<100000))throw Error('invalid dictionary');dict=new Dictionary(data.words);$('dictionaryStatus').textContent=data.source+' · '+dict.words.length.toLocaleString('ko-KR')+'개 단어'+(data.fixture?' (테스트 전용)':'');$('loading').textContent='사전 준비 완료';$('start').textContent='게임 시작';$('start').disabled=false;mode='ready';}catch{$('loading').textContent='사전을 불러오지 못했습니다. 페이지를 새로고침해 주세요.';$('start').textContent='새로고침 필요';}})();

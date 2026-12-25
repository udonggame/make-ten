import {randomUUID,randomInt} from 'node:crypto';
import {VERSION,verify,sortRecords} from '../../src/word-chain/core.mjs';
const HEADER={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:HEADER});
const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id);
export function createWordHandler(storeFactory,dict,now=Date.now){
  return async req=>{
    if(!['GET','POST'].includes(req.method))return new Response(null,{status:405,headers:{...HEADER,Allow:'GET, POST'}});
    try{
      const store=storeFactory();
      if(req.method==='GET'){
        const e=await store.getWithMetadata('top-ten',{type:'json',consistency:'strong'});
        return json({records:sortRecords(e?.data||[])});
      }
      const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return json({error:'허용되지 않은 요청입니다.'},403);
      if(!req.headers.get('content-type')?.includes('application/json'))return json({error:'JSON 형식이 필요합니다.'},415);
      const raw=await req.text();if(raw.length>16384)return json({error:'요청이 너무 큽니다.'},413);
      let p;try{p=JSON.parse(raw);}catch{return json({error:'잘못된 요청입니다.'},400);}
      if(!p||typeof p!=='object'||Array.isArray(p))return json({error:'잘못된 요청입니다.'},400);
      if(p.action==='start'){
        if(p.version!==VERSION)return json({error:'게임을 새로고침해 주세요.'},409);
        const id=randomUUID(),seed=randomInt(0,4294967296);
        const ok=await store.setJSON('run:'+id,{seed,startedAt:now(),status:'started'},{onlyIfNew:true});
        if(!ok.modified)return json({error:'게임을 다시 시작해 주세요.'},503);
        return json({id,seed,version:VERSION});
      }
      if(!validId(p.id))return json({error:'유효한 게임 기록이 아닙니다.'},400);
      const key='run:'+p.id,e=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
      if(!e||now()-e.data.startedAt>3600000)return json({error:'기록 등록 시간이 지났습니다.'},410);
      const run=e.data;
      if(p.action==='finish'){
        if(run.status==='verified'||run.status==='saved')return json({accepted:true,ms:run.ms});
        const ms=verify(dict,run.seed,p.steps),wall=now()-run.startedAt;
        // Verify all 10 turns by replaying the server-issued seed. Exclude the
        // client's validation intervals; reject implausible clock discrepancies.
        if(ms===null||ms>wall+250||wall-ms>10000)return json({error:'단어 또는 시간 검증에 실패했습니다.'},400);
        const res=await store.setJSON(key,{...run,status:'verified',ms},{onlyIfMatch:e.etag});
        if(!res.modified)return json({error:'기록 확인 중입니다. 다시 시도하세요.'},409);
        return json({accepted:true,ms});
      }
      if(p.action==='save'){
        if(!['verified','saved'].includes(run.status))return json({error:'10회 완주 기록만 등록할 수 있습니다.'},400);
        const name=typeof p.name==='string'?p.name.normalize('NFKC').trim().replace(/\s+/g,' '):'';
        if(!name||[...name].length>16||/[\p{Cc}\p{Cf}]/u.test(name))return json({error:'닉네임을 1~16자로 입력하세요.'},400);
        for(let attempt=0;attempt<8;attempt++){
          const entry=await store.getWithMetadata('top-ten',{type:'json',consistency:'strong'}),records=sortRecords(entry?.data||[]);
          if(records.some(r=>r.id===p.id))return json({records,ranked:true});
          if(records.length===10&&run.ms>=records[9].ms)return json({records,ranked:false});
          const next=sortRecords([...records,{id:p.id,name,ms:run.ms,createdAt:now()}]);
          const result=await store.setJSON('top-ten',next,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
          if(result.modified)return json({records:next,ranked:true});
        }
        return json({error:'잠시 후 다시 등록해 주세요.'},503);
      }
      return json({error:'잘못된 요청입니다.'},400);
    }catch(e){console.error('Word chain leaderboard:',e?.name||'error');return json({error:'기록 서버에 연결하지 못했습니다.'},503);}
  }
}

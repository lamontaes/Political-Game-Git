// args: seed keys(comma, last is the measured one) days outfile
const R=process.env.ROOT!; const imp=(p:string)=>import(`${R}/${p}`);
const {createHash}=await import('node:crypto'); const {writeFileSync}=await import('node:fs');
const {buildBenchWorld}=await imp('src/bench/world.ts'); const {setBookkeeping}=await imp('src/core2/bookkeeping.ts'); const {gameStartDate}=await imp('src/core2/game-start.ts'); const {encode,worldRecords}=await imp('src/core2/snapshot.ts'); const {addDays,makeIsoDate}=await imp('src/core2/kernel/dates.ts'); const {advanceCore}=await imp('src/core2/life.ts');
setBookkeeping(false); const [seed,keys,days,out]=process.argv.slice(2);
const list=keys.split(','); const h=(v:any)=>createHash('sha256').update(JSON.stringify(encode(v))??'').digest('hex').slice(0,12);
for(const [i,key] of list.entries()){ const t=Date.now(); const {core}=buildBenchWorld(seed,gameStartDate(),{twoLevel:true,placeKey:key}); console.log(key,'open',Date.now()-t,'ms');
 if(i<list.length-1) continue;
 if(+days) advanceCore(core,addDays(makeIsoDate(gameStartDate()),+days));
 const w=worldRecords(core); const m:any={};
 for(const [k,v] of Object.entries(w.core)) m['core:'+k]=h(v);
 for(const [id,store] of w.modules){ const s:any=store.snapshot(); const t=s.tables??s; for(const [k,v] of (t instanceof Map?t.entries():Object.entries(t))) m[`${id}:${k}`]=h(v); }
 for(const [k,v] of Object.entries(w.parts)) m['part:'+k]=h(v);
 writeFileSync(out,JSON.stringify(m)); console.log('wrote',Object.keys(m).length,'days',days);
}

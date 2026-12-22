const R=process.env.ROOT!; const imp=(p:string)=>import(`${R}/${p}`);
const {drawPlace}=await imp('scripts/core2-year/place.ts'); const {buildBenchWorld}=await imp('src/bench/world.ts'); const {setBookkeeping}=await imp('src/core2/bookkeeping.ts'); const {gameStartDate}=await imp('src/core2/game-start.ts'); const {residentsRuntime}=await imp('src/core2/modules/residents.ts'); const {lawChain}=await imp('src/core2/modules/laws.ts'); const {coreAPI}=await imp('src/core2/state.ts'); const {addDays,makeIsoDate}=await imp('src/core2/kernel/dates.ts'); const {advanceCore}=await imp('src/core2/life.ts'); const {COUNTED_MOVES_MODULE_ID}=await imp('src/core2/modules/counted-moves.ts');
setBookkeeping(false); const [seed]=process.argv.slice(2);
const d=drawPlace(seed,'census-weight-moves'); console.log(d.name);
const day=process.argv[3];
const out:any[]=[];
for(const s of [1,3]){ const {core}=buildBenchWorld(d.seed,gameStartDate(),{twoLevel:true,placeKey:d.key,countScale:s}); const town=lawChain(coreAPI(core)).townPlaceId;
 const groups=()=>{const st=residentsRuntime(core)!.store; const m=new Map(); for(const h of st.liveHouseholds()) if(h.placeId===town){const k=h.group; const g=m.get(k)??{n:0,w:0,homes:[]}; g.n+=st.countedCount(h); g.w+=st.countedCount(h)*st.weightOf(h); g.homes.push(h.id); m.set(k,g);} return m;};
 const g0=groups(); let d1:any=gameStartDate(); 
 let i=0; for(;i<40;i++){ d1=addDays(makeIsoDate(d1),1); advanceCore(core,d1); if([...coreAPI(core).moduleState(COUNTED_MOVES_MODULE_ID).table('pulls').rows()].length) break; }
 const rows=new Map(coreAPI(core).moduleState(COUNTED_MOVES_MODULE_ID).table('pulls').rows().map((r:any)=>[r.id,r])); console.log('scale',s,'first pulls',d1,'rows',rows.size,'groups',g0.size,'named',[...core.people.values()].filter((p:any)=>p.placeId===town).length);
 out.push({rows,g0,g1:groups(),town,core}); }
const [a,b]=out; for(const [id,r] of a.rows) if(String(id).startsWith(`group:${a.town}:`)&&!b.rows.has(id)) console.log('MISSING at 3',id,JSON.stringify(r)); for(const id of b.rows.keys()) if(String(id).startsWith(`group:${a.town}:`)&&!a.rows.has(id)) console.log('EXTRA at 3',id,JSON.stringify(b.rows.get(id)));
for(const [k,g] of a.g0) if(!b.g0.has(k)) console.log('store group only at 1',k,JSON.stringify({n:g.n,w:g.w,homes:g.homes.slice(0,4)}));
for(const [k,g] of a.g1) if(!b.g1.has(k)||g.n!==b.g1.get(k).n) {const x=b.g1.get(k); if(g.n<8) console.log('small differs',k,g.n,x?.n);}

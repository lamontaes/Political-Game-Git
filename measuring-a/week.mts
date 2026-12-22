const i=(p:string)=>import("/home/user/Political-Game-Git/"+p);
const {buildBenchWorld}=await i("src/bench/world.ts"); const {gameStartDate}=await i("src/core2/game-start.ts"); const {coreAPI}=await i("src/core2/state.ts"); const V=await i("src/core2/modules/voting.ts"); const E=await i("src/core2/modules/elections.ts"); const C=await i("src/core2/modules/campaigns.ts"); const {setBookkeeping}=await i("src/core2/bookkeeping.ts"); setBookkeeping(false);
const {advanceToFilingOpen}=await i("tests/support/gov-test-clock.ts"); const EL=await i("src/core2/electorate.ts");
const {drawPlace}=await i("scripts/core2-year/place.ts"); const pl=drawPlace("friend-b:0","district-sample");
const {core,playerId}=buildBenchWorld(pl.seed,gameStartDate(),{twoLevel:true,placeKey:pl.key,playerBirthDate:"1980-06-01",countScale:5}); advanceToFilingOpen(core); const api=coreAPI(core);
let f="";for(const c of E.openContests(api)){const r=E.fileCandidacy(api,{personId:playerId,contestId:c.id,platform:[]}); if(r.status!=="refused"){f=r.filing.id;break;}}
const read=()=>{V.electorateSample(api,core.date,1);return V.electorateSample(api,core.date,0) as any[];};
const facts=()=>new Map(V.countedVoters(api).map((v:any)=>[v.id,{...v}]));
const b=read(), cv=facts(); const met=new Set(core.people.keys()); const wk=new Map(b.map(v=>[v.id,V.weeklyWorkOf(core,v.id)]));
C.knockDoors(api,{filingId:f,canvasserId:playerId,hours:6,fillCounted:60});
const a=read(), av=facts(); let k=0;
for(const v of a){const o=b.find(q=>q.id===v.id); if(o&&o.readiness!==v.readiness&&k++<8){const w=(x:any)=>x&&{wm:x.weeklyMinutes,aw:x.awayMinutes,hr:x.hourlyMinor,hh:x.householdId}; const p=core.people.get(v.id) as any; console.log(v.id,o.readiness,v.readiness,p?"filled":"counted",JSON.stringify(w(cv.get(v.id))),JSON.stringify(w(av.get(v.id))),"named work",wk.get(v.id),p&&V.weeklyWorkOf(core,v.id), JSON.stringify([...core.jobs.values()].filter((j:any)=>j.personId===v.id).map((j:any)=>[j.id,j.organizationId,j.startsAt,j.endsAt])));}} console.log("changed",k);

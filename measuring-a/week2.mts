const i=(p:string)=>import("/home/user/Political-Game-Git/"+p);
const {buildBenchWorld}=await i("src/bench/world.ts"); const {gameStartDate}=await i("src/core2/game-start.ts"); const {coreAPI}=await i("src/core2/state.ts"); const V=await i("src/core2/modules/voting.ts"); const E=await i("src/core2/modules/elections.ts"); const C=await i("src/core2/modules/campaigns.ts"); const {setBookkeeping}=await i("src/core2/bookkeeping.ts"); setBookkeeping(false);
const {advanceToFilingOpen}=await i("tests/support/gov-test-clock.ts"); const EL=await i("src/core2/electorate.ts");
const {drawPlace}=await i("scripts/core2-year/place.ts"); for(const seed of ["friend-b:0","a96d4b02b02a9b8c:0","away-3:0","away-4:0"]) for(const scale of [1,5]){ try{ const pl=drawPlace(seed,"district-sample");
const {core,playerId}=buildBenchWorld(pl.seed,gameStartDate(),{twoLevel:true,placeKey:pl.key,playerBirthDate:"1980-06-01",countScale:scale}); advanceToFilingOpen(core); const api=coreAPI(core);
let f="";for(const c of E.openContests(api)){const r=E.fileCandidacy(api,{personId:playerId,contestId:c.id,platform:[]}); if(r.status!=="refused"){f=r.filing.id;break;}}
const read=()=>{V.electorateSample(api,core.date,1);return V.electorateSample(api,core.date,0) as any[];};
const facts=()=>new Map(V.countedVoters(api).map((v:any)=>[v.id,{...v}]));
const b=read(), cv=facts(); const met=new Set(core.people.keys()); const wk=new Map(b.map(v=>[v.id,V.weeklyWorkOf(core,v.id)]));
C.knockDoors(api,{filingId:f,canvasserId:playerId,hours:6,fillCounted:60});
const a=read(), av=facts(); const cast=(q:any)=>EL.countPlaces(q,[{id:"afar",name:"afar",eligible:50000,rightShare:0.5,votes2024:0,source:"t"}],[1,-1].map(side=>({id:String(side),side,isIncumbent:false,standing:0,localStanding:0,recognition:0,platform:[]}))).cast;
const o=new Map(b.map(v=>[v.id,v])); const ch=a.filter(v=>o.get(v.id)&&Math.abs(o.get(v.id).readiness-v.readiness)>1e-12); const away=(m:any)=>[...m.values()].reduce((t:number,v:any)=>t+(v.awayMinutes??0)*v.weight,0);
console.log(pl.name,pl.key,"scale",scale,"sample",a.length,"met",a.filter(v=>core.people.has(v.id)&&!met.has(v.id)).length,"moved",ch.length,"of them met",ch.filter(v=>core.people.has(v.id)).length,"moved with no share before",ch.filter(v=>!((cv.get(v.id) as any)?.awayMinutes>0)).length,"rank move",Math.max(...a.map(v=>Math.abs((o.get(v.id)?.rank??v.rank)-v.rank))),"cast",cast(b),cast(a)); }catch(e){console.log(seed,scale,String(e).slice(0,150))} }

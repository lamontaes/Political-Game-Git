const R=process.env.ROOT!; const i=(p:string)=>import(R+"/"+p);
const {drawPlace}=await i("scripts/core2-year/place.ts"); const {buildBenchWorld}=await i("src/bench/world.ts");
const {setBookkeeping}=await i("src/core2/bookkeeping.ts"); const {gameStartDate}=await i("src/core2/game-start.ts");
const {knockDoors}=await i("src/core2/modules/campaigns.ts"); const {fileCandidacy,openContests}=await i("src/core2/modules/elections.ts");
const {countedVoters,electorateSample}=await i("src/core2/modules/voting.ts"); const {coreAPI}=await i("src/core2/state.ts");
const {advanceToFilingOpen}=await i("tests/support/gov-test-clock.ts");
const place=drawPlace("a96d4b02b02a9b8c:0","district-sample"); setBookkeeping(false);
const {core,playerId}=buildBenchWorld(place.seed,gameStartDate(),{twoLevel:true,placeKey:place.key,playerBirthDate:"1980-06-01"});
advanceToFilingOpen(core); const api=coreAPI(core); let f:any=null;
for(const c of openContests(api)){const r=fileCandidacy(api,{personId:playerId,contestId:c.id,platform:[]}); if(r.status!=="refused"){f=r.filing.id;break;}}
const read=()=>{electorateSample(api,core.date,1);return electorateSample(api,core.date,0)};
const before=read(); const cv=new Map(countedVoters(api).map((v:any)=>[v.id,v])); const met=new Set(core.people.keys()); const pj=(id:string)=>JSON.stringify(core.people.get(id));
const old=new Map([...met].map((id:any)=>[id,pj(id)]));
knockDoors(api,{filingId:f,canvasserId:playerId,hours:6,fillCounted:60});
const after=new Map(read().map((v:any)=>[v.id,v])); const cv2=new Map(countedVoters(api).map((v:any)=>[v.id,v]));
let n=0;
console.log("date",core.date,"filled",core.people.size-met.size);
for(const v of before as any[]){const w:any=after.get(v.id); if(!w){console.log("gone",v.id);continue;}
 if(v.readiness===w.readiness&&v.incumbentLean===w.incumbentLean)continue; n++; 
 const a:any=(cv.get(v.id) as any).traits,b:any=core.people.get(v.id)!.traits; console.log(v.id,(cv.get(v.id) as any).birthDate,"events",[...core.eventIds].filter((e:any)=>String(e).includes(v.id)).slice(0,4).join(" "),Object.keys(b).filter(k=>a[k]!==b[k]).map(k=>k+" "+a[k]+">"+b[k]).join(", "));}
console.log("changed",n);

/* Plays with the marker watch on: tsx guess-run.mts <out> <seed> life|<officeKind> [years] */
import { writeFileSync } from "node:fs";
const R=process.env.ROOT!; const i=(p:string)=>import(R+"/"+p);
const [out,seed,what,yearsArg]=process.argv.slice(2) as string[];
const {drawPlace}=await i("scripts/core2-year/place.ts"); const {buildBenchWorld}=await i("src/bench/world.ts");
const {BenchPlayer}=await i("src/bench/player.ts"); const {setBookkeeping}=await i("src/core2/bookkeeping.ts");
const {gameStartDate}=await i("src/core2/game-start.ts"); const {addDays,makeIsoDate}=await i("src/core2/kernel/dates.ts");
const {watchStopgaps,stopgapsRan}=await i("src/core2/stopgaps.ts"); const {allTerms,officeById}=await i("src/core2/modules/offices.ts");
const {leaveHoldsToCharacter}=await i("src/bench/office.ts"); const {releaseHold}=await i("src/core2/modules/office-day.ts"); const CA=await i("src/bench/campaign.ts"); const CM=await i("src/core2/modules/campaigns.ts"); const EL=await i("src/core2/modules/elections.ts");
const {coreAPI}=await i("src/core2/state.ts");
setBookkeeping(false); watchStopgaps(true);
const snap=()=>{const r=stopgapsRan();return [...r.open,...r.resolved].map((x:any)=>[x.id,x.times??x.count??x.hits]);};
const place=drawPlace(seed,"guesses"); const t0=Date.now(); const log=(...a:any[])=>console.log(`[${Math.round((Date.now()-t0)/1000)}s]`,...a);
const w=buildBenchWorld(place.seed,gameStartDate(),{twoLevel:true,placeKey:place.key,warmUpDays:0,...(what==="life"?{playerBirthDate:"2006-06-01"}:{})});
const core=w.core; const api=coreAPI(core); const player=new BenchPlayer(core,w.director);
const build=snap(); log(place.name,place.key,place.seed,"markers in the build",build.length);
let id=w.playerId!, office="", term:any=null;
if(what!=="life"){const rows=(allTerms(api) as any[]).filter(t=>t.status==="serving"&&t.personId&&core.people.get(t.personId)?.alive&&officeById(api,t.officeId));
 const kinds=[...new Set(rows.map(t=>(officeById(api,t.officeId) as any).level+"/"+t.officeId.split(":").at(-1)))]; log("kinds",kinds.join(" "));
 term=rows.find(t=>((officeById(api,t.officeId) as any).level+"/"+t.officeId.split(":").at(-1))===what); if(!term){log("NONE",what);process.exit(3);} id=term.personId; office=(officeById(api,term.officeId) as any).title;}
player.select(id); log("plays",core.people.get(id)!.givenName,core.people.get(id)!.birthDate,office,term?.endsAt??term?.endsOn??JSON.stringify(term)?.slice(0,300));
const end=addDays(makeIsoDate(core.date),365*Number(yearsArg??80)); let year=core.date.slice(0,4), stuck=0, why="";
const save=()=>writeFileSync(out,JSON.stringify({place:place.name,key:place.key,seed:place.seed,what,office,from:gameStartDate(),to:core.date,why,build,rows:snap()}));
let lastHold="",held=0,filings=0,wins=0; const did:Record<string,number>={};
const tryIt=(k:string,f:()=>unknown)=>{try{f();did[k]=(did[k]??0)+1}catch{did[k+"-refused"]=(did[k+"-refused"]??0)+1}};
function campaign(){
 for(const c of EL.racesOpenTo(api,id)){const r=EL.fileCandidacy(api,{personId:id,contestId:c.id,platform:[],party:null}); if(r.status!=="refused"){filings++;break;}}
 for(const f of EL.filingsOfPerson(api,id)){if(f.status==="withdrawn")continue; const c=(EL.allContests(api) as any[]).find(x=>x.id===f.contestId); if(!c||c.electionDate<=core.date)continue; const filingId=f.id;
  for(const k of ["canvass","raise-money","event","interview","forum"])tryIt(k,()=>CA.campaignDay(core,id,{filingId,kind:k}));
  for(const k of ["volunteer","endorsement","poll"])tryIt(k,()=>CA.campaignAct(core,id,{filingId,kind:k}));
  const cp=CM.campaignFor(api,filingId); const cash=cp?cp.raisedMinor-cp.spentMinor:0; if(cash>40000)for(const k of ["mail","ad"])tryIt(k,()=>CA.campaignAct(core,id,{filingId,kind:k,amountMinor:Math.floor(cash/4)}));}
}
while(core.date<end){
 if(!core.people.get(id)?.alive){why="died";break;}
 const was=core.date+JSON.stringify(player.packet?.at??null)+(player.packet?.kind??"");
 try{
  if(player.pollingPlace)player.leavePolls();
  const p=player.packet as any;
  if(p&&p.kind==="stop"&&p.stop.modules.some((m:any)=>m.hold)){leaveHoldsToCharacter(core,id); held++; const ids=p.stop.modules.filter((m:any)=>m.hold).map((m:any)=>m.recordId).join("|"); if(ids===lastHold)for(const m of p.stop.modules)if(m.hold){releaseHold(api,m.recordId); did["forced:"+m.reasonKey]=(did["forced:"+m.reasonKey]??0)+1;} lastHold=ids;}
  if(p&&p.kind==="stop")player.resume({kind:"stop",pauseId:p.pauseId});
  else{ if(what==="life")campaign(); player.advance("week");}
 }catch(e:any){log("ERR",core.date,e.message.slice(0,200)); try{player.advance("day")}catch{} if(++stuck>30){why="stuck: "+e.message;break;}}
 if(core.date+JSON.stringify(player.packet?.at??null)+(player.packet?.kind??"")===was){if(++stuck>30){why="stuck";log("PACKET",JSON.stringify(player.packet).slice(0,1500));break;}}else if(stuck&&Math.random()<0)stuck=0; else stuck=0;
 if(term){const s=(allTerms(api) as any[]).find(t=>t.id===term.id); if(s&&s.status!=="serving"){why="term "+s.status;break;}}
 if(core.date.slice(0,4)!==year){year=core.date.slice(0,4);save();log(core.date,"markers",snap().length,"heap",Math.round(process.memoryUsage().heapUsed/1048576));}
}
save(); log("did",JSON.stringify({held,filings,did,terms:(allTerms(api) as any[]).filter(t=>t.personId===id).length})); log("end",core.date,why,snap().length);

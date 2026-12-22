const i=(p:string)=>import("/home/user/Political-Game-Git/"+p);
const {buildBenchWorld}=await i("src/bench/world.ts"); const {gameStartDate}=await i("src/core2/game-start.ts"); const {coreAPI}=await i("src/core2/state.ts"); const V=await i("src/core2/modules/voting.ts"); const E=await i("src/core2/modules/elections.ts"); const C=await i("src/core2/modules/campaigns.ts"); const {setBookkeeping}=await i("src/core2/bookkeeping.ts"); setBookkeeping(false);
const {advanceToFilingOpen}=await i("tests/support/gov-test-clock.ts"); const EL=await i("src/core2/electorate.ts");
const {core,playerId}=buildBenchWorld("79a7968aa17e43007fb4c83598c6e00fda7499b25efa3b0c334589975230e8b1",gameStartDate(),{twoLevel:true,placeKey:"1238813",playerBirthDate:"1980-06-01"}); advanceToFilingOpen(core); const api=coreAPI(core);
let f="";for(const c of E.openContests(api)){const r=E.fileCandidacy(api,{personId:playerId,contestId:c.id,platform:[]}); if(r.status!=="refused"){f=r.filing.id;break;}}
const read=()=>{V.electorateSample(api,core.date,1);return V.electorateSample(api,core.date,0) as any[];};
const b=read(), cv=new Map(V.countedVoters(api).map((v:any)=>[v.id,v])); const met=new Set(core.people.keys());
console.log("n",b.length,"weight",b.reduce((s,v)=>s+v.weight,0),"named",met.size);
C.knockDoors(api,{filingId:f,canvasserId:playerId,hours:6,fillCounted:60});
const a=read(); const am=new Map(a.map(v=>[v.id,v])); const fill=[...core.people.keys()].filter(x=>!met.has(x)&&cv.has(x));
console.log("n",a.length,"weight",a.reduce((s,v)=>s+v.weight,0),"filled",fill.length,"away",fill.filter(x=>((cv.get(x) as any).awayMinutes??0)>0).length);
for(const x of fill.slice(0,8)){const o=b.find(v=>v.id===x),n=am.get(x) as any; console.log(x,JSON.stringify(o),JSON.stringify(n));}
const lost=[...cv.keys()].filter(x=>!am.has(x as string)&&b.some(v=>v.id===x)); console.log("gone from sample",lost.length,"new in sample",a.filter(v=>!b.some(o=>o.id===v.id)).length);
const moved=a.map(v=>{const o=b.find(q=>q.id===v.id);return o?Math.abs(o.rank-v.rank):0}); console.log("max rank move",Math.max(...moved));
const cast=(s:any)=>EL.countPlaces(s,[{id:"afar",name:"afar",eligible:50000,rightShare:0.5,votes2024:0,source:"t"}],[1,-1].map(side=>({id:String(side),side,isIncumbent:false,standing:0,localStanding:0,recognition:0,platform:[]}))).cast; console.log("cast",cast(b),cast(a));

import { readFileSync, writeFileSync } from "node:fs";
const R=process.env.ROOT!; const im=(p:string)=>import(`${R}/${p}`);
const {buildPopulation}=await im("src/core2/population.ts");const {advanceCore,createLifeCore}=await im("src/core2/life.ts");
const {collapseToTwoLevels}=await im("src/core2/residents.ts");const {openLaws}=await im("src/core2/modules/laws.ts");const {openOffices}=await im("src/core2/modules/offices.ts");
const {openElections}=await im("src/core2/modules/elections.ts");const {openCampaigns}=await im("src/core2/modules/campaigns.ts");const {openParties}=await im("src/core2/modules/parties.ts");const {openVoting}=await im("src/core2/modules/voting.ts");
const f=(p:number,r:number)=>1-(1-p)**(1/r);
for(const c of process.argv.slice(2)){const [seed,key]=c.split(":");const t0=process.cpuUsage().user/1e6;
const full=buildPopulation({seed,placeKey:key,startedAt:"2026-10-20",minimumPeople:400});
const pl=[...full.people].filter((p:any)=>2026-Number(p.birthDate.slice(0,4))>=18).sort((a:any,b:any)=>a.id.localeCompare(b.id))[0]!;
const t1=process.cpuUsage().user/1e6;
const core=createLifeCore(collapseToTwoLevels({...full,playerId:pl.id}));openLaws(core);openOffices(core,seed,core.date);openElections(core);openCampaigns(core);openParties(core);openVoting(core);
const t2=process.cpuUsage().user/1e6;(globalThis as any).__T=[];advanceCore(core,"2026-11-04");const t3=process.cpuUsage().user/1e6;
const T=(globalThis as any).__T.filter((x:any)=>x.dt==="2026-11-03");let w=0,cap=0,cw=0,sb=0,old=0,neu=0,smax=0,rs=0,vs=0;const caps:any[]=[];
for(const x of T){w+=x.w;sb+=x.w*x.b;rs+=x.w*x.s;vs+=x.w*x.v;old+=x.w*x.q;const n=x.s*f(x.b,x.v)+(1-x.s)*x.p;neu+=x.w*n;if(x.b>=x.v){cap++;cw+=x.w;caps.push(x)}if(x.q>=1)smax++;}
console.log(JSON.stringify({seed,key,n:T.length,w,capped:cap,capW:+(cw/w).toFixed(4),certain:smax,base:+(sb/w).toFixed(4),onroll:+(rs/w).toFixed(3),survey:+(vs/w).toFixed(3),old:+(old/w).toFixed(4),curve:+(neu/w).toFixed(4),cpu:[t1-t0,t2-t1,t3-t2].map(v=>+v.toFixed(1))}));
writeFileSync(`${process.env.OUT}/cap-${seed}-${key}.json`,JSON.stringify(T));}

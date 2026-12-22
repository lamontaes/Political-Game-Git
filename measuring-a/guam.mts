const R=process.env.ROOT!; const i=(p:string)=>import(R+"/"+p);
const {buildBenchWorld}=await i("src/bench/world.ts"); const {gameStartDate}=await i("src/core2/game-start.ts"); const {addDays,makeIsoDate}=await i("src/core2/kernel/dates.ts"); const {advanceCore}=await i("src/core2/life.ts"); const {ELECTIONS_MODULE_ID}=await i("src/core2/modules/elections.ts"); const {coreAPI}=await i("src/core2/state.ts");
const {core}=buildBenchWorld("361687acb9747b0bbe65bcfdd8444b4fc0f8a0220f2331a8d3373dc87c3f406f",gameStartDate(),{twoLevel:true,placeKey:"territory:GU:mongmong-toto-maite"});
advanceCore(core,addDays(makeIsoDate(core.date),730));
const f=(coreAPI(core).moduleState(ELECTIONS_MODULE_ID).table("filings").rows() as any[]); console.log(f.length); for(const r of f)if(r.how!==undefined)console.log(r.id,r.how); console.log("DONE");

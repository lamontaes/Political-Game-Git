import {readFileSync,writeFileSync} from "node:fs";
const [ids,out]=process.argv.slice(2); const d=JSON.parse(readFileSync("docs/roadmap/features.json","utf8")); const keep=new Set(ids.split(","));
const prune=(x)=>Array.isArray(x)?x.filter(r=>!(r&&typeof r==="object"&&/^M\d+-\d+$/.test(r.id??""))||keep.has(r.id)).map(prune):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,prune(v)])):x;
writeFileSync(out,JSON.stringify(prune(d)));

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
const U=new URL('.',import.meta.url).pathname;
const files=execFileSync('git',['ls-files'],{encoding:'utf8',maxBuffer:1<<28}).split('\n').filter(Boolean);
const isText=f=>!/\.(png|jpg|jpeg|webp|gif|ico|woff2?|ttf|mp3|wav|ogg|zip|gz|icns|pdf|bin)$/i.test(f);
const vit=new Set(fs.readFileSync(U+'vitest-files.txt','utf8').split('\n'));
const notv=fs.readFileSync(U+'notvitest.txt','utf8').split('\n').filter(Boolean);
const script=files.filter(f=>/^(scripts|\.agents\/skills|art|deployment|tooling)\/.*\.(ts|mts|mjs|js|cjs|py|sh)$/.test(f)&&!vit.has(f)&&(/^scripts\/(play-walks|bench|guards)\//.test(f)||/(check|proof|guard|audit|verify|smoke|scan|validate|lint|walk|test)/i.test(f.replace(/^(scripts|\.agents\/skills)\//,''))));
const gp=files.filter(f=>/^tests\/golden-path\/.*\.(ts|mjs)$/.test(f)&&!vit.has(f));
const checks=[...new Set([...notv,...script,...gp])];
const byBase=new Map();
for(const f of checks){const b=f.split('/').pop().replace(/\.(d\.)?[cm]?[jt]sx?$|\.(py|sh)$/,'');(byBase.get(b)??byBase.set(b,[]).get(b)).push(f);}
const m=new Map(checks.map(f=>[f,[]]));
for(const g of files){if(!isText(g)||g.startsWith('docs/pool/'))continue;let t;try{if(fs.statSync(g).size>8e6)continue;t=fs.readFileSync(g,'utf8')}catch{continue}
 t.split('\n').forEach((l,i)=>{const seen=new Set();
  for(const tok of l.match(/[A-Za-z0-9_.\-]+/g)||[]){
   let parts=tok.split('.');
   for(let n=parts.length;n>0;n--){const c=parts.slice(0,n).join('.');const hit=byBase.get(c);if(hit&&!seen.has(c)){seen.add(c);for(const f of hit)if(f!==g)m.get(f).push([g,i+1,l.trim().slice(0,200)]);}}
  }});
}
fs.writeFileSync(U+'mentions.json',JSON.stringify(checks.map(f=>({f,m:m.get(f)}))));
console.log(checks.length);

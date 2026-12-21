import fs from 'node:fs';import {execFileSync} from 'node:child_process';
const ls=execFileSync('git',['ls-files','src'],{encoding:'utf8',maxBuffer:1<<28}).split('\n').filter(f=>/\.(mjs|ts|css|html)$/.test(f));
const src=ls.map(f=>fs.readFileSync(f,'utf8')).join('\n');
const has=t=>new RegExp('(?<![A-Za-z0-9_-])'+t+'(?![A-Za-z0-9_-])').test(src);
const out={};
for(const f of fs.readdirSync('tests/src/bench').filter(f=>f.endsWith('.browser.mjs'))){
 const t=fs.readFileSync('tests/src/bench/'+f,'utf8');
 const miss=new Set();
 for(const m of t.matchAll(/(?:locator|\$\$?eval|querySelector(?:All)?|waitForSelector|click|\$\$?)\(\s*(["'`])((?:(?!\1).)*)\1/g)){
  const s=m[2].replace(/\$\{[^}]*\}/g,'').replace(/\[[^\]]*\]/g,'').replace(/:has-text\([^)]*\)/g,'');
  for(const x of s.matchAll(/(?<![\w/])[.#]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?![\w-])/gi)){const n=x[1];if(!has(n)&&!(n.includes('-')&&has(n.split('-')[0]+'-'))&&!/^(png|json|mjs)$/.test(n))miss.add(x[0]);}
 }
 if(miss.size)out[f]=[...miss];
}
console.log(Object.entries(out).map(([k,v])=>k+': '+v.join(' ')).join('\n'));

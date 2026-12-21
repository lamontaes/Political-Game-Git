import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';
const U=new URL('.',import.meta.url).pathname;
const files=new Set(execFileSync('git',['ls-files'],{encoding:'utf8',maxBuffer:1<<28}).split('\n').filter(Boolean));
const scripts=JSON.parse(fs.readFileSync('package.json')).scripts;
const roots=new Set(fs.readFileSync(U+'vitest-files.txt','utf8').split('\n').filter(f=>files.has(f)));
const why=new Map();
const addCmd=(cmd,src,depth=0)=>{for(const m of cmd.match(/[\w.@/-]+\.(?:ts|mts|mjs|js|cjs|sh|py)\b/g)||[]){const p=m.replace(/^\.\//,'');for(const c of [p,'desktop/'+p])if(files.has(c)){roots.add(c);why.set(c,src)}}
 if(depth<4)for(const m of cmd.matchAll(/npm (?:run )?(?:--?[\w-]+ )*([\w:.-]+)/g))if(scripts[m[1]])addCmd(scripts[m[1]],src+'>'+m[1],depth+1);};
for(const y of fs.readdirSync('.github/workflows')){const t=fs.readFileSync('.github/workflows/'+y,'utf8').split('\n').filter(l=>!/^\s*#/.test(l)).join('\n');addCmd(t,y);}
const f=JSON.parse(fs.readFileSync('docs/roadmap/features.json'));for(const r of f.features)if(r.command)addCmd([].concat(r.command).join(' '),'features.json:'+r.id);
const g=fs.readFileSync('scripts/guards/index.ts','utf8');for(const m of g.matchAll(/"((?:scripts|tests)\/[^"]+\.(?:ts|mjs))"/g))if(files.has(m[1]))roots.add(m[1]);
addCmd('npm run zero-real-data','guards');
['vite.config.ts','tests/support/deep-transition-guard.ts','.claude/skills/x'].forEach(x=>files.has(x)&&roots.add(x));
const seen=new Set(roots),q=[...roots];
const exts=['','.ts','.tsx','.mjs','.js','.mts','/index.ts','/index.mjs'];
while(q.length){const a=q.pop();let t;try{t=fs.readFileSync(a,'utf8')}catch{continue}
 for(const m of t.matchAll(/(?:from\s*|import\s*\(\s*|import\s+|require\(\s*)["'](\.{1,2}\/[^"']+)["']/g)){const base=path.posix.join(path.posix.dirname(a),m[1]);
  for(const b of [base,base.replace(/\.js$/,'')])for(const e of exts){if(files.has(b+e)&&!seen.has(b+e)){seen.add(b+e);q.push(b+e)}}}}
const d=JSON.parse(fs.readFileSync(U+'mentions.json'));
const out=d.filter(x=>!seen.has(x.f));
fs.writeFileSync(U+'unrun.json',JSON.stringify(out));
console.log(out.length);
console.log(out.filter(x=>!/\.browser\.mjs$/.test(x.f)).map(x=>x.f).join('\n'));

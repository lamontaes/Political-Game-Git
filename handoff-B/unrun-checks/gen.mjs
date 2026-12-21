import fs from 'node:fs';import {execFileSync} from 'node:child_process';
const U=new URL('.',import.meta.url).pathname;
const un=JSON.parse(fs.readFileSync(U+'unrun.json','utf8'));
const notCheck=/^(desktop\/tests\/|scripts\/cleanup\/(?!shipped-files)|scripts\/guards\/(write-|reading-line\.d)|scripts\/storage\/|scripts\/world\/check-data-shipping\.d|scripts\/report-check\/hook|scripts\/tests-load\/load-one|scripts\/core2-guard\/profile-summary|scripts\/core\/test-open|scripts\/play-walks\/lib|scripts\/words\/walk-places|scripts\/dev-tests\/(vitals|summarize)|scripts\/bench\/store-shots|tooling\/)/;
const extra=['scripts/sameness/gate.ts','scripts/health/mortality-band.ts','scripts/health/bereavement-band.ts'];
const all=JSON.parse(fs.readFileSync(U+'mentions.json','utf8'));
const files=execFileSync('git',['ls-files'],{encoding:'utf8',maxBuffer:1<<28}).split('\n').filter(Boolean);
const textCache=[];for(const g of files){if(g.startsWith('docs/pool/')||/\.(png|jpe?g|webp|gif|ico|woff2?|ttf|mp3|wav|ogg|zip|gz|icns|pdf|bin)$/i.test(g))continue;try{if(fs.statSync(g).size<8e6)textCache.push([g,fs.readFileSync(g,'utf8').split('\n')])}catch{}}
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function mentions(f){const name=f.split('/').pop();const base=name.replace(/\.(d\.)?[cm]?[jt]sx?$|\.(py|sh)$/,'');const dir=f.split('/').slice(-2,-1)[0];
 const generic=!/[-.]/.test(base)||/^(verify|one-life)$/.test(base);
 const re=generic?new RegExp(`(?<![A-Za-z0-9_-])(${esc(name)}|${esc(dir+'/'+base)})(?![A-Za-z0-9_-])`):new RegExp(`(?<![A-Za-z0-9_-])${esc(base)}(?![A-Za-z0-9_-])`);
 const out=[];for(const [g,ls] of textCache){if(g===f)continue;ls.forEach((l,i)=>{if(!re.test(l))return;
   if(name==='verify.mjs'){const full=f.includes('skills')?/skills\/verify\/scripts\/verify\.mjs/:/scripts\/bench\/verify\.mjs|bench\/verify\.mjs/;if(!full.test(l))return;if(g.endsWith('skills/verify/scripts/verify.mjs'))return;}
   out.push(`${g}:${i+1}`)});}
 return out;}
const list=[...un.map(x=>x.f).filter(f=>!notCheck.test(f)&&!(f.startsWith('.claude/'))),...extra];
const b=f=>f.replace(/^tests\/src\/bench\//,'').replace(/\.browser\.mjs$/,'');
const del={
'travel-why':['asserts every Travel card says "Why here"; the owner ruled the opposite on Dec 1 (OWNER-DECISIONS.md line 154)','tests/src/bench/travel-people.browser.mjs asserts no place says why (not run either; switch that on)'],
'menus-no-boxes':['fails any one-side line or gold rule between sections; MENU-LOOK line 54 narrowed the no-boxes rule to require delineated sections','tests/src/bench/ui-look.browser.mjs guard A (runs in validate.yml)'],
'menus-no-scroll':['fails any inner scroller; MENU-LOOK line 39 allows a bounded box that scrolls inside itself; still carves out Budgets for old mocks','ui-look.browser.mjs guard B (runs); menus-fixed.browser.mjs for the page rule'],
'no-scroll':['sheet/page does not overflow: menus-fixed asserts the same on more sizes and tabs; also edit scripts/agent-test-cadence.mjs:100 and its test','ui-look.browser.mjs guard B (runs, partial); tests/src/bench/menus-fixed.browser.mjs (switch on)'],
'campaigns-ballot':['waits for .campaigns-screen, a class that no longer appears anywhere under src/','tests/src/bench/campaign-season.browser.mjs (not run either)'],
'four-screens':['proof that a past move to src/bench/ui parts held (dossier classes gone)','tests/guards/kit-only-ui.test.ts (guards job); ui-look person cards'],
};
const special={
'budget-rows-whole':['long department name with a head is not cut off (carryover N16-66); 50 lines; ui-look sees a clip only if the drawn world has a long name','no running check'],
'panels-no-scroll':['Options, Travel, campaign trail never scroll and Politics reopens on the last tab (owner Dec 1 S1/S29/S41); ui-look opens no Options and never tests reopening','no running check'],
'menus-fixed':['no menu page scrolls, at 1440x900 and 1280x720, with a seat (owner Oct 29); ui-look only fails a scroll when the panel has free room, at one size','ui-look guard B (partial)'],
};
const header=f=>{const t=fs.readFileSync(f,'utf8').split('\n');let h=[];for(const l of t.slice(0,30)){if(/^\s*(\/\/|\*|\/\*|#)/.test(l)&&!/eslint|^\s*\/\*\s*global|^#!/.test(l))h.push(l.replace(/^\s*(\/\*\*?|\*\/|\/\/|\*|#)\s?/,'').replace(/\*\/\s*$/,''));else if(h.length&&!/^\s*$/.test(l))break;}
 let s=h.join(' ').replace(/\s+/g,' ').trim();
 if(!s){const m=fs.readFileSync(f,'utf8').match(/(?:test|it|describe)\(\s*["'`]([^"'`]{10,})|PASS ([^"'`\n)]{8,})/);s=m?(m[1]||'Checks: '+m[2]):'No header; checks '+f.split('/').pop().replace(/\..*/,'').replace(/-/g,' ');}
 const m=s.match(/^.{20,220}?[.:](?=\s|$)/);s=m?m[0].replace(/:$/,'.'):s.slice(0,200);return s.replace(/\t/g,' ');};
const rows=[],recs=[];
const has=f=>files.includes(f);
for(const f of list){
 const m=mentions(f);const t=fs.readFileSync(f,'utf8');const lines=t.split('\n').length-1;
 const cat=m.some(x=>/(^|\/)package\.json:/.test(x))?'package-script-only':m.length?'doc-or-skill-only':'nothing-mentions';
 const date=execFileSync('git',['log','-1','--format=%cs','--',f],{encoding:'utf8'}).trim();
 const asserts=/assert|process\.exit\(\s*(?:1|[a-z])|exitCode|throw new Error|sys\.exit|expect\(/.test(t)?'asserts':'prints-only';
 let rec,why,cover;
 if(f.startsWith('tests/src/bench/')&&f.endsWith('.browser.mjs')){const k=b(f);const same=`tests/src/bench/${k}.test.ts`;
  if(del[k]){rec='DELETE';[why,cover]=del[k];}
  else if(special[k]){rec='SWITCH-ON';[why,cover]=special[k];}
  else {rec='SWITCH-ON';why='player-visible screen behavior in its sentence (unrun.tsv); run it once first, not verified here';cover=has(same)?`${same} (nightly, logic only, not the screen)`:'no running check found';}}
 else {
  const R=(r,w,c)=>{rec=r;why=w;cover=c};
  if(f.includes('dev-tests/'))R('DELETE','one-off diagnostic from the Nov 8 harness that prints for a person to read; CAVEAT: dev-tester skill names several (law-run, money-by-label, twin, bodies, bribes, births), keep those if the skill stays','none needed: not a check');
  else if(f.includes('scripts/words/'))R('DELETE','Story reading tool or one-off words proof, prints played talk for a person; CAVEAT: keep if Story still grades from it (ask Story)','tests/src/director/*.test.ts (nightly) for the logic');
  else if(f.includes('play-walks/'))R('DELETE','prints what the screen says and asserts nothing, so it cannot be switched on as a check; CAVEAT: verify skill play-walks reference and words readers use them by hand','none needed: not a check');
  else if(f.includes('world-proofs/'))R('DELETE','one-time played-world proof','tests/src/core2/*.test.ts (nightly)');
  else if(/scripts\/research\//.test(f))R('SWITCH-ON','holds game parameter rows to the research files they cite (exit 1 on mismatch); run once first, may be red','no running check found; tests/guards/research-data-has-reader.test.ts only checks a file has a reader');
  else if(/write-/.test(f))R('DELETE','baseline writer','-');
  else R('SWITCH-ON','review by hand','no running check found');
 }
 const o={
 'tests/golden-path/one-life.node-test.ts':['SWITCH-ON','the player stays one person from filing to the last step (golden path)','none: path-check (M0-14) never switches to a seated official'],
 'tests/golden-path/federal-dollar.node-test.ts':['SWITCH-ON','a federal budget line followed to named payees and back (the chain is the acceptance)','no running check follows the whole chain (parts in tests/src/core2 budget tests)'],
 'tests/golden-path/played-world-modules.node-test.ts':['SWITCH-ON','speeches, parties, desk, staff and interest groups change records unprompted in a played year','none: played-world.node-test.ts names none of these modules'],
 'scripts/cleanup/shipped-files.node-test.ts':['SWITCH-ON','unit test of the shipped-file inventory the build uses (scripts/dev-lab/shipped-files.ts in vite.config.ts)','none'],
 'scripts/guards/no-doc-proof-images.node-test.mjs':['SWITCH-ON','tests a guard that runs in validate.yml','none'],
 'scripts/move-tests.node-test.mjs':['DELETE','tests a one-off file mover; delete with scripts/move-tests','none needed'],
 'scripts/roadmap/next-feature.node-test.ts':['SWITCH-ON','tests next-feature.ts, which golden-path row M0-12 runs','features.json M0-12 runs the script, not this test'],
 'scripts/secrets/scan-tracked-secrets.test.mjs':['SWITCH-ON','tests the secrets scanner the guards run','guards job runs the scanner, not this test'],
 'tests/src/bench/place-selection.test.mjs':['SWITCH-ON','place picker selection on a synthetic catalog','none found'],
 '.agents/skills/verify/scripts/verify.mjs':['SWITCH-ON','keep: it is the sessions\' pre-commit runner, run by hand by rule, not a CI check','validate.yml jobs'],
 'art/people-engine/v4/tools/kit_layers_check.py':['SWITCH-ON','catches recolored clothes bleeding into hands (a defect the owner saw); needs Python and the art pack, so run at art admission','none'],
 'scripts/bench/verify.mjs':['DELETE','builder receipts for the Oct 11 bench screen (fills #seed/#date/#build); acceptance now is ui-look plus done-proof','tests/src/bench/ui-look.browser.mjs'],
 'scripts/core2-guard/memory.mjs':['DELETE','heap measurement','scripts/core2-guard/paired.mjs (m0-guard) and long-game nightly heap'],
 'scripts/core2-guard/prove-performance.mjs':['DELETE','one-time proof that the paired guard works','scripts/core2-guard/paired.node-test.mjs (m0-guard.yml)'],
 'scripts/core2-guard/provisional-step2.mjs':['DELETE','provisional step-2 check from the port','tests/src/core2/focus.test.ts (nightly)'],
 'scripts/core2-year/giving-proof.ts':['DELETE','one-time proof','tests/src/core2 (nightly); not verified case by case'],
 'scripts/core2-year/moves-rate-check.ts':['DELETE','prints moves against ACS rates; never sets an outcome','tests/src/core2 counted-moves tests (nightly)'],
 'scripts/core2/tooling/drives-proof.ts':['DELETE','one-time P10 acceptance receipt','features.json M1-11 drives-economy.test.ts and m1-11-check.ts'],
 'scripts/core2/tooling/macro-proof.ts':['DELETE','one-time played-year proof','features.json M1-02 m1-02-check.ts'],
 'scripts/core2/tooling/place-map-check.ts':['SWITCH-ON','every one of 56 places has parents, law chain, budget, offices and calendar; fast; reports gaps (writes docs/reports)','tests/guards/no-private-place-lookup.test.ts does not check completeness'],
 'scripts/law-levels-congress-proof.ts':['DELETE','one-time played proof (Nov 7)','tests/src/core2 law tests (nightly)'],
 'scripts/law-levels-state-proof.ts':['DELETE','one-time played proof (Nov 8)','tests/src/core2 law tests (nightly)'],
 'scripts/trace/one-term-writer-proof.ts':['DELETE','one-time proof of one term writer','tests/guards/no-second-source.test.ts (guards job)'],
 'scripts/traits/trait-wiring-audit.ts':['DELETE','audit data producer, not a pass/fail check; CAVEAT trait-wiring-matrix.ts consumes it','none needed'],
 'scripts/release/check-push.ts':['DELETE','predicts the push-mode release check; validate.yml runs release:check itself','validate.yml repository job (release:check)'],
 'scripts/sameness/gate.ts':['SWITCH-ON','Story sameness gate (repeated sentence frames); run by writers on recorded inputs, keep as a writer tool','tests for skeleton.ts only'],
 'scripts/health/mortality-band.ts':['DELETE','calibration print; cited in parameters.json estimatedFrom, so update that note','tests/src/core2 health tests (nightly)'],
 'scripts/health/bereavement-band.ts':['DELETE','developer calibration print, no pass/fail','none needed'],
 }[f]; if(o)[rec,why,cover]=o;
 rows.push({f,lines,cat,m,s:header(f),date,asserts});recs.push({f,cat,asserts,rec,why,cover});
}
fs.writeFileSync(U+'unrun.tsv','path\tlines\tcategory\twho_mentions\twhat_it_checks\tlast_commit\tasserts_or_prints\n'+rows.map(r=>[r.f,r.lines,r.cat,r.m.join(' '),r.s,r.date,r.asserts].join('\t')).join('\n')+'\n');
fs.writeFileSync(U+'recs.json',JSON.stringify(recs));
const g=r=>/\.browser\.mjs$/.test(r.f)?'browser':r.asserts==='asserts'?'other-asserting':'other-printing';
const sum={};for(const r of rows){for(const k of [g(r)+' | '+r.cat,g(r),'cat '+r.cat,'all']){sum[k]??=[0,0];sum[k][0]++;sum[k][1]+=r.lines}}
console.log(sum);
const rc={};for(const r of recs){const k=g(r)+' '+r.rec;rc[k]=(rc[k]||0)+1}console.log(rc);
console.log(rows.filter(r=>g(r)==='other-asserting').map(r=>r.f+' '+r.lines).join('\n'));

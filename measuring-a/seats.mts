// Who stands for each seat of a statewide body with several seats up on one day.
const R = process.env.ROOT!; const imp = (p: string) => import(`${R}/${p}`);
const { drawPlace } = await imp('scripts/core2-year/place.ts'); const { buildBenchWorld } = await imp('src/bench/world.ts');
const { setBookkeeping } = await imp('src/core2/bookkeeping.ts'); const { gameStartDate } = await imp('src/core2/game-start.ts');
const E = await imp('src/core2/modules/elections.ts'); const { coreAPI } = await imp('src/core2/state.ts');
const { advanceCore } = await imp('src/core2/life.ts'); const { addDays, makeIsoDate } = await imp('src/core2/kernel/dates.ts');
const [seed, wantLocal, max = '14', need = '2'] = process.argv.slice(2);
setBookkeeping(false); let got = 0;
for (let i = 0; i < Number(max) && got < Number(need); i++) {
  const p = drawPlace(`${seed}:${i}`, 'seats');
  const { core } = buildBenchWorld(p.seed, gameStartDate(), { twoLevel: true, placeKey: p.key }); const api = coreAPI(core);
  const last = addDays(gameStartDate(), 700); const by = new Map<string, any[]>();
  for (const c of E.allContests(api)) { const wide = ['state', 'federal'].includes(c.level) && !c.district; if (wantLocal === 'local' ? ['state', 'federal'].includes(c.level) : !wide) continue; if (c.filingDeadline <= core.date || c.filingDeadline > last) continue; const k = `${c.officeId}|${c.electionDate}`; by.set(k, [...(by.get(k) ?? []), c]); }
  const groups = [...by.values()].filter((g) => g.length > 1).sort((a, b) => a[0].filingDeadline.localeCompare(b[0].filingDeadline));
  if (!groups.length) { console.log('passed over', p.name, p.key); continue; }
  got++; const g = groups[0]; advanceCore(core, addDays(makeIsoDate(g.map((c) => c.filingDeadline).sort().at(-1)!), 1));
  const seats = g.map((c) => E.filingsInContest(api, c.id).filter((f: any) => f.status !== 'withdrawn')); const n = new Map<string, number>(); for (const s of seats) for (const f of s) n.set(f.personId, (n.get(f.personId) ?? 0) + 1);
  console.log(JSON.stringify({ place: p.name, key: p.key, seed: p.seed, title: g[0].title, date: g[0].electionDate, deadline: g[0].filingDeadline, seats: seats.map((s) => s.map((f: any) => `${f.party ?? 'none'}${f.how === 'party nominee' ? '*' : ''}`)), people: n.size, twice: [...n.values()].filter((x) => x > 1).length }));
}

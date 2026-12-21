// usage: play.ts <drawSeed> <role> <days> [startDate]
const R = "/home/user/Political-Game-Git/";
const { drawPlace } = await import(R + "scripts/core2-year/place.ts");
const { gameStartDate } = await import(R + "src/core2/game-start.ts");
const { coreAPI } = await import(R + "src/core2/state.ts");
const { townSeats } = await import(R + "src/core2/modules/offices.ts");
const { officeActsOf, meetingInProgress, adjourn } = await import(R + "src/core2/modules/office-day.ts");
const office = await import(R + "src/bench/office.ts");
const { calendarItems } = await import(R + "src/bench/calendar.ts");
const { BenchPlayer } = await import(R + "src/bench/player.ts");
const { buildBenchWorld } = await import(R + "src/bench/world.ts");
const { officeholders } = await import(R + "src/bench/officeholders.ts");
const [seed, role, daysS, start] = process.argv.slice(2);
const days = Number(daysS);
const t0 = Date.now();
const place = drawPlace(seed, "office-play");
const world = buildBenchWorld(place.seed, start ?? gameStartDate(), { twoLevel: true, placeKey: place.key });
const core = world.core as any, api = coreAPI(core);
console.log(`PLACE ${place.name} key ${place.key} seed ${place.seed} date ${core.date} built ${Date.now() - t0}ms`);
const kinds: Record<string, (k: string, l: string) => boolean> = {
  mayor: (k) => k === "mayor", council: (k) => k === "council" || k === "township-board",
  commissioner: (k) => k === "county-board", "county-exec": (k) => k === "county-executive",
  legislator: (k) => k.startsWith("legislature-"), governor: (k) => k === "governor", president: (k) => k === "president",
};
const { servingTerms, officeById, isOutsideOffice } = await import(R + "src/core2/modules/offices.ts");
const all = servingTerms(api).filter((t: any) => t.personId);
if (role === "list") {
  const c: Record<string, number> = {};
  for (const t of all) { const k = officeById(api, t.officeId)?.kind; c[k] = (c[k] ?? 0) + 1; }
  console.log(JSON.stringify(c)); process.exit(0);
}
const term = all.find((t: any) => { const o = officeById(api, t.officeId); return o && kinds[role]!(o.kind, o.level) && !isOutsideOffice(api, o); });
if (!term) { console.log("NO SEAT for", role); process.exit(0); }
const me = term.personId;
const player = new BenchPlayer(core, world.director);
player.select(me);
console.log("ROLE", role, officeById(api, term.officeId)?.title, me);
console.log("STOPS", JSON.stringify(office.officeView(core, me).stops));
const cal = () => calendarItems(core, me).filter((i: any) => i.kind === "meeting" || i.kind === "duty");
const end = new Date(Date.parse(core.date + "T00:00:00Z") + days * 864e5).toISOString().slice(0, 10);
console.log("CALENDAR", core.date); { const t1 = Date.now(); const its = cal(); console.log("cal ms", Date.now() - t1, its.length); const sr = new Map<string, number>(); for (const i of its) { const k = i.series ?? i.date + i.line; sr.set(k, (sr.get(k) ?? 0) + 1); if (sr.get(k)! <= 2 && (i.date <= end || i.kind === "duty")) console.log("   ", i.date, i.kind, i.line); } }
const before = new Set(officeActsOf(api, me).map((a: any) => a.id + a.date));
const seenCal = new Map<string, string>();
let last = "";
for (let g = 0; g < 4000 && core.date < end; g++) {
  if (core.date !== last) { last = core.date; for (const i of cal()) { const k = i.date + "|" + i.line; if (!seenCal.has(k)) seenCal.set(k, core.date); } }
  if (player.pollingPlace) player.leavePolls();
  const p: any = player.packet;
  if (p?.kind === "stop") {
    const keys = (p.stop?.modules ?? []).map((m: any) => m.reasonKey);
    console.log("  STOP", core.date, keys.join(",") || JSON.stringify(Object.keys(p.stop ?? {})));
    if (keys.some((k: string) => /^office-day/.test(k))) { office.leaveHoldsToCharacter(core, me); for (const n of office.nominationsView(core)) office.nominationDecide(core, n.post, undefined, !n.candidates.length); for (const o of office.ordersView(core)) office.ordersDecide(core, o.entryId, "decline"); for (const b of office.floorView(core)) office.floorDecide(core, b.billId, "own"); }
    player.resume({ kind: "stop", pauseId: p.pauseId });
  } else if (p?.kind === "choice") player.resume({ kind: "own-choice", pauseId: p.pauseId });
  else player.advance("day");
}
console.log("ACTS"); let unseen = 0;
for (const a of officeActsOf(api, me)) if (!before.has(a.id + a.date)) console.log("   ", a.date, a.kind, a.how, "|", a.detail, "|", a.recordId);
if (process.env.CAL) { console.log("CAL SEEN"); for (const [k, d] of [...seenCal].sort()) console.log("   ", k, "(shown", d + ")"); }
console.log("done", Date.now() - t0, "ms");

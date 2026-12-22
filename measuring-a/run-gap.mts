/* One race, one arm: tsx run.ts <seed> <county|house|governor|ushouse> <campaign|idle> */
import { writeFileSync } from "node:fs";
const R = process.env.ROOT!;
const im = (p: string) => import(`${R}/${p}`);
const [seed, kind, arm] = process.argv.slice(2) as [string, string, string];
const { drawPlace } = await im("scripts/core2-year/place.ts");
const { applyChosenPerson } = await im("src/bench/creator.ts");
const { buildBenchWorld } = await im("src/bench/world.ts");
const { campaignAct, campaignDay } = await im("src/bench/campaign.ts");
const { setBookkeeping } = await im("src/core2/bookkeeping.ts");
const { gameStartDate } = await im("src/core2/game-start.ts");
const { addDays, makeIsoDate } = await im("src/core2/kernel/dates.ts");
const { advanceCore } = await im("src/core2/life.ts");
const C = await im("src/core2/modules/campaigns.ts");
const E = await im("src/core2/modules/elections.ts");
const P = await im("src/core2/modules/press.ts");
const V = await im("src/core2/modules/voting.ts");
const { coreAPI } = await im("src/core2/state.ts");
const { partySide } = await im("src/core2/party-sides.ts");
const want: Record<string, (c: any) => boolean> = {
  county: (c) => c.family === "countyOffice",
  house: (c) => c.family === "stateLegislative" && !/senate|upper/i.test(c.officeId),
  governor: (c) => c.family === "statewideExecutive" && /governor/.test(c.officeId) && !/lieutenant/.test(c.officeId),
  ushouse: (c) => c.family === "usHouse",
};
setBookkeeping(false);
const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);
const G = globalThis as any; let W: any, contest: any, place: any;
for (let draw = 0; draw < 25 && !contest; draw++) {
  place = drawPlace(`${seed}:${draw}`, `campaign-reach-${kind}`);
  try { W = buildBenchWorld(place.seed, gameStartDate(), { twoLevel: true, placeKey: place.key, playerBirthDate: "1980-06-01" }); } catch (e) { log("skip", place.name, (e as Error).message.slice(0, 80)); continue; }
  const O = await im("src/core2/modules/offices.ts");
  const holder = (c: any) => (O.servingTermsOnSeat(coreAPI(W.core), c.seatId)[0] as any)?.party ?? null;
  const rows = coreAPI(W.core).moduleState(E.ELECTIONS_MODULE_ID).table("contests").rows() as any[];
  contest = rows.filter((c) => want[kind]!(c) && partySide(holder(c)) !== 0 && c.electionDate <= "2027-12-31").sort((a, b) => a.electionDate.localeCompare(b.electionDate) || a.id.localeCompare(b.id))[0];
  if (!contest) log(`skip ${place.name}: no ${kind} race with a party holder by the end of 2027`);
}
if (!contest) throw new Error("no draw held the race");
const { core, director } = W; const api = coreAPI(core); const me = W.playerId;
applyChosenPerson(core, me, { givenName: "Pat", familyName: core.people.get(me).familyName, gender: "female", birthYear: 1980, birthMonth: 6, birthDay: 1 });
director.watch(core, me);
log("place", place.name, place.key, place.seed, "race", contest.id, contest.title, contest.electionDate, "opens", contest.filingOpens, "closes", contest.filingDeadline);
const to = (d: string) => { while (core.date < d) advanceCore(core, addDays(makeIsoDate(core.date), 1)); };
const open = E.filingWindowOpens ? E.filingWindowOpens(contest) : contest.filingOpens;
if (open && core.date < open) to(open);
const filed = E.fileCandidacy(api, { personId: me, contestId: contest.id, platform: [] , party: null });
log("filed", core.date, filed.status, JSON.stringify(filed.unmet ?? null)?.slice(0, 400));
if (filed.status === "refused") process.exit(3);
const filingId = filed.filing.id;
const { contestPositions } = await im("src/core2/contest-positions.ts");
const { candidatePlatform } = await im("src/core2/campaign-stances.ts");
for (const s of candidatePlatform(api, me, null, contestPositions(api, contest)).slice(0, 5))
  C.setPlatformStand(api, filingId, s.question, s.position);
const filings = api.moduleState(E.ELECTIONS_MODULE_ID).table("filings");
const seen: Record<string, number> = {}; const refused: Record<string, string> = {};
const act = (k: string, fn: () => unknown) => { try { fn(); seen[k] = (seen[k] ?? 0) + 1; } catch (e) { refused[k] = (e as Error).message.slice(0, 90); } };
const week = ["canvass", "canvass", "event", "canvass", "raise-money", "interview", "forum"];
const eve = addDays(makeIsoDate(contest.electionDate), -1);
const from = [addDays(makeIsoDate(contest.electionDate), -200), core.date].sort().at(-1)!;
let countedMail = 0; let day = 0; let waived = "";
const hold = () => { // both arms: the ballot place is given, whatever the petition holds, so only the campaign differs
  const f = filings.get(filingId) as any;
  if (f.status !== "on-ballot" && core.date > contest.filingDeadline) { waived ||= `${f.status} on ${core.date}`; filings.put({ ...f, status: "on-ballot" }); }
};
while (core.date < eve) {
  hold(); day++;
  if (arm === "campaign" && core.date >= from) {
    act(week[day % 7]!, () => {
      const k = week[day % 7]!;
      campaignDay(core, me, { filingId, kind: k });
    });
    for (const row of P.interviewsFor(api, me)) if (row.status === "invited") act("interview-answered", () => P.answerInterview(api, row.id, P.candidateAnswers(api, row.questions, filings.get(filingId))));
    if (day % 14 === 3) act("volunteer", () => campaignAct(core, me, { filingId, kind: "volunteer" }));
    if (day % 14 === 5) act("endorsement", () => campaignAct(core, me, { filingId, kind: "endorsement" }));
    const c = C.campaignFor(api, filingId); const cash = c.raisedMinor - c.spentMinor;
    if (day % 14 === 9 && cash > 40000) act("mail", () => { const b0 = C.campaignFor(api, filingId).countedReached ?? 0; campaignAct(core, me, { filingId, kind: "mail", amountMinor: Math.floor(cash / 3) }); countedMail += (C.campaignFor(api, filingId).countedReached ?? 0) - b0; });
    if (day % 14 === 10 && cash > 40000) act("ad", () => campaignAct(core, me, { filingId, kind: "ad", amountMinor: Math.floor(cash / 3) }));
  }
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
}
hold();
const c = C.campaignFor(api, filingId);
const ends = (C.endorsementsOf(api, filingId) as any[]).filter((e) => e.answer === "yes");
const out: any[] = [];
const bits = [{ n: 0 }, { n: 1, s: "open" }, { n: 2, s: "all" }, { n: 3, s: "old" }, { n: 4, s: "own" }];
const { questionAxis } = await im("src/core2/campaign-views.ts");
let K: any = null; 
const reachTable = () => {
  const town = (api.state as any).peopleByPlace; void town;
  const M = V.__named(api); const named = M.map((p: any) => p.id);
  const adults = named.length + V.__countedAdults(api);
  const share = C.townShareOfRace(api, contest.id); const E0 = adults / share;
  const outs = P.outletsHere(api); const home = P.marketPeople(api), tv = P.signalPeople(api);
  const people = home > 0 ? home / Math.max(1, V.__raceAdults(api, contest)) : 1;
  const adultPart = adults / Math.max(1, Number(api.state.placeMetadata.referencePopulation) || adults);
  const h = Math.min(1, (home * adultPart) / E0), t = Math.max(h, Math.min(1, (tv * adultPart) / E0)); void people;
  const stories = api.moduleState("core2-press-v1").table("stories").rows() as any[];
  const res: any = { adults, raceVoters: Math.round(E0), homeShare: h, signalShare: t, who: {} };
  for (const f of (filings.query("byContest", [contest.id]) as any[]).filter((x) => x.status === "on-ballot")) {
    const c = C.campaignFor(api, f.id); const cid = f.personId;
    const n = named.filter((id: any) => C.impressionOf(api, id, cid)?.heardOf).length;
    const byOutlet = new Map<string, number>(); let adCounted = 0;
    for (const r of c.adReaches ?? []) { adCounted += r.counted; byOutlet.set(r.outletId, Math.max(byOutlet.get(r.outletId) ?? 0, r.full + r.counted)); }
    const ads = Math.min(1, [...byOutlet.values()].reduce((a, b) => a + b, 0) / adults);
    const mailC = f.id === filingId ? countedMail : 0;
    const mail = Math.min(1, mailC / adults);
    const opens = G.__OPENS?.[f.id] ?? { opens: 0 }; const acts = G.__ACTS?.[f.id] ?? {};
    const met0 = n + Math.max(0, (c.countedReached ?? 0) - adCounted - mailC);
    // Door evenings, everyone's, were worked in town and are shared over the race by voters.
    const met = opens.opens + (acts.event ?? 0) + (acts.speech ?? 0) + (acts.forum ?? 0);
    const work = Math.min(1, met / E0);
    const asked = new Set([...c.platform].map((p: any) => p.question));
    const union = (kinds: (o: any) => boolean, plat = false) => {
      const got = new Set<string>();
      for (const o of outs.filter(kinds)) {
        const most = Math.max(0, ...stories.filter((s) => s.outletId === o.id && s.subjectIds?.includes(cid) && (!plat || s.interviewId || asked.has(s.topic))).map((s) => s.receivedNamed ?? 0));
        for (const id of P.followersOf(api, o.id).slice(0, most)) got.add(id);
      }
      return got.size / Math.max(1, named.length);
    };
    const nat = union((o) => o.tier === "national"), sig = union((o) => o.tier === "national" || o.kind === "television"), all = union(() => true), pn = union((o) => o.tier === "national", true), ps = union((o) => o.tier === "national" || o.kind === "television", true), pa = union(() => true, true);
    const byKind: any = {}; for (const s of stories.filter((s) => s.subjectIds?.includes(cid))) { const key = s.kind + (s.interviewId || asked.has(s.topic) ? '*' : ''); byKind[key] = (byKind[key] ?? 0) + 1; }
    const join = (s: number) => 1 - (1 - work) * (1 - ads) * (1 - mail) * (1 - s);
    const platform = [...c.platform]; const axes = platform.map((p: any) => ({ v: p.position * questionAxis(p.question), w: Math.abs(questionAxis(p.question)) })).filter((a: any) => a.w > 0);
    res.who[cid] = { namedHeard: n, named: named.length, countedReached: c.countedReached ?? 0, adCounted, mailC, met0, met, opens, acts, work, ads, mail, nat, sig, all, stories: stories.filter((s) => s.subjectIds?.includes(cid)).length,
      byKind, pn, ps, pa, pHome: join(pa), pSignal: join(ps), pRest: join(pn), pTown: join(pa), pOutside: h * join(pa) + (t - h) * join(ps) + (1 - t) * join(pn), home: join(all), signal: join(sig), rest: join(nat), town: join(all), outside: h * join(all) + (t - h) * join(sig) + (1 - t) * join(nat), stands: platform.length,
      position: axes.length ? Math.max(-1, Math.min(1, axes.reduce((a: number, x: any) => a + x.v, 0) / axes.length)) : null, doorSignAsks: c.doorSignAsks ?? 0, doors: c.doorsKnockedCount ?? 0 };
  }
  return res;
};
const HOME = V.__homePlace(api, contest);
G.__FIELD = (d: string, field: any[], placeId: string | null) => {
  K ??= reachTable();
  return field.map((e) => {
    const k = K.who[e.id]; if (!k) return e;
    const known = placeId === null ? k.town : /^county:/.test(placeId) ? (placeId === HOME ? k.home : (k.signal * (K.signalShare - K.homeShare) + k.rest * (1 - K.signalShare)) / Math.max(1e-9, 1 - K.homeShare)) : k.outside;
    const mix = (a: number, b: number) => (a * (K.signalShare - K.homeShare) + b * (1 - K.signalShare)) / Math.max(1e-9, 1 - K.homeShare);
    const plat = placeId === null ? k.pTown : /^county:/.test(placeId) ? (placeId === HOME ? k.pHome : mix(k.pSignal, k.pRest)) : k.pOutside;
    const told = d === 'c' || d === 'e' ? plat : known;
    return { ...e, recognition: known, kp: told, ...(placeId === null ? {} : { scandal: 0 }), ...(e.side === 0 && e.position === undefined && k.position !== null ? { position: k.position, pull: told } : {}) };
  });
};
const voters: any = {};
const word: any = { yes: 0, yesPeople: 0, kept: 0, turnedOut: 0, unmet: 0, unmetVotes: 0 };
G.__PROBE = { contestId: contest.id, voter: (r: any) => {
  if (G.__M?.n !== 0) return;
  const mine = r.division.votes[me] ?? 0;
  if (r.pledges?.[me] > 0) { word.yes++; word.yesPeople += 1; if (r.division.pledged === me) { word.kept++; word.turnedOut += r.propensity; } }
  else { word.unmet += r.weight; word.unmetVotes += mine * r.propensity; }
}, settings: bits, out: (r: any) => {
  out.push({ n: r.M.n, sample: r.sample, named: r.named, namedVoted: r.namedVoted, namedN: r.namedN, counted: r.counted, countedEligible: r.countedEligible, countedVoted: r.countedVoted, parts: r.M.n === 0 ? r.parts : undefined, ready: r.ready, cps: r.cps, cpsHere: r.cpsHere, cycleCost: r.cycleCost, places: (r.wider?.places ?? []).map((p: any) => ({ id: p.id, name: p.name, eligible: p.eligible, cast: p.cast, votes: p.votes })), field: r.field.map((f: any) => ({ ...f, platform: f.platform.length, ballotCues: undefined })) });
  if (r.M.n === 0) { const B = new Map((api.moduleState(V.VOTING_MODULE_ID).table('ballots').rows() as any[]).filter((b) => b.contestId === contest.id).map((b) => [b.voterId, b])); voters.helpers = [...new Set([...c.volunteerIds, ...ends.map((e) => e.speakerId)])].map((id: any) => { const b: any = B.get(id); return { volunteer: c.volunteerIds.includes(id), endorser: ends.some((e) => e.speakerId === id), ballot: !b ? 'not on the roll' : !b.voted ? 'stayed home' : b.choice === me ? 'me' : b.choice ? 'another' : 'blank' }; }); }
  if (r.M.n === 0) voters.list = (api.moduleState(V.VOTING_MODULE_ID).table("ballots").rows() as any[]).filter((b) => b.contestId === contest.id && b.choice === me).map((b) => ({ id: b.voterId, volunteer: c.volunteerIds.includes(b.voterId), endorser: ends.some((e) => e.speakerId === b.voterId), kin: core.people.get(me).familyIds.has(b.voterId), self: b.voterId === me }));
} };
const pledgedMe = (api.moduleState(C.CAMPAIGNS_MODULE_ID).table('pledges').rows() as any[]).filter((p) => p.contestId === contest.id && p.candidateId === me).map((p) => p.voterId);
let guard = 0;
while (!out.length && guard++ < 4) advanceCore(core, addDays(makeIsoDate(core.date), 1));
const names = Object.fromEntries((filings.query("byContest", [contest.id]) as any[]).map((f) => [f.personId, `${f.personId === me ? "ME" : ""}${core.people.get(f.personId)?.familyName ?? f.personId}/${f.party ?? "none"}/${f.status}`]));
const summary = { kind, arm, place: place.name, key: place.key, seed: place.seed, contest: contest.id, title: contest.title, date: contest.electionDate, filedOn: filed.filing.filedOn, waived, me, names, acts: seen, refused, campaign: { doors: c.doorsKnockedCount, countedReached: c.countedReached, raised: c.raisedMinor, spent: c.spentMinor, volunteers: c.volunteerIds.length, endorsements: ends.length }, voters: voters.list, reach: K, word, mine: (() => { const T: any = api.moduleState(V.VOTING_MODULE_ID).table('ballots'); const rows = (T.query('byContest', [contest.id]) as any[]); const B = new Map(rows.map((b) => [b.voterId, b])); const CB: any = api.moduleState(V.VOTING_MODULE_ID).table('countedBallots').get(`counted:${contest.id}`); const at = new Map((CB?.voterIds ?? []).map((id: any, i: number) => [id, i])); const mi = CB ? CB.field.findIndex((x: any) => x.id === me) : -1; const r: any = { namedFor: 0, namedOther: 0, namedHome: 0, counted: 0, countedVotes: 0, countedNot: 0, gone: 0 }; for (const p of pledgedMe) { const b: any = B.get(p); if (b) { if (!b.voted) r.namedHome++; else if (b.choice === me) r.namedFor++; else r.namedOther++; } else if (at.has(p)) { const i: any = at.get(p); r.counted++; const v = CB.split[i][mi]; if (v > 0) r.countedVotes += CB.voted[i] * Math.min(1, v); else r.countedNot++; } else r.gone++; } r.yes = pledgedMe.length; return r; })(), pledgesAll: (api.moduleState(C.CAMPAIGNS_MODULE_ID).table('pledges').rows() as any[]).filter((p) => p.contestId === contest.id).reduce((a: any, p: any) => { a[p.candidateId] = (a[p.candidateId] ?? 0) + 1; return a; }, {}), doorRows: (api.moduleState(C.CAMPAIGNS_MODULE_ID).table('doors').rows() as any[]).filter((r) => r.campaignId === c.id).length, doorSignAsks: c.doorSignAsks, helpers: voters.helpers, out, secs: Math.round((Date.now() - t0) / 1000) };
writeFileSync(`${process.env.OUT}/${kind}-${seed}-${arm}.json`, JSON.stringify(summary, null, 1));
log("done", JSON.stringify({ ...summary, out: out.map((o) => [o.n, o.sample, o.named[me] ?? 0, o.counted[me] ?? 0, ...o.places.slice(0, 3).map((p: any) => p.votes[me] ?? 0)]), voters: summary.voters?.length }));

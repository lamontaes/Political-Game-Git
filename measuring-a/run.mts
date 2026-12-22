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
let W: any, contest: any, place: any;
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
let day = 0; let waived = "";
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
    if (day % 14 === 9 && cash > 40000) act("mail", () => campaignAct(core, me, { filingId, kind: "mail", amountMinor: Math.floor(cash / 3) }));
    if (day % 14 === 10 && cash > 40000) act("ad", () => campaignAct(core, me, { filingId, kind: "ad", amountMinor: Math.floor(cash / 3) }));
  }
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
}
hold();
const c = C.campaignFor(api, filingId);
const ends = (C.endorsementsOf(api, filingId) as any[]).filter((e) => e.answer === "yes");
const G = globalThis as any; const out: any[] = [];
const bits = [0, 1, 2, 4, 8, 16, 3, 9, 10, 11, 12, 24, 27].map((n) => ({ town: !!(n & 1), side: !!(n & 2), whole: !!(n & 4), sample: !!(n & 8), stretch: !!(n & 16), n }));
const voters: any = {};
G.__PROBE = { contestId: contest.id, settings: bits, out: (r: any) => {
  out.push({ n: r.M.n, sample: r.sample, named: r.named, namedVoted: r.namedVoted, namedN: r.namedN, counted: r.counted, countedEligible: r.countedEligible, places: (r.wider?.places ?? []).map((p: any) => ({ id: p.id, name: p.name, cast: p.cast, votes: p.votes })), field: r.field.map((f: any) => ({ ...f, platform: f.platform.length, ballotCues: undefined })) });
  if (r.M.n === 0) { const B = new Map((api.moduleState(V.VOTING_MODULE_ID).table('ballots').rows() as any[]).filter((b) => b.contestId === contest.id).map((b) => [b.voterId, b])); voters.helpers = [...new Set([...c.volunteerIds, ...ends.map((e) => e.speakerId)])].map((id: any) => { const b: any = B.get(id); return { volunteer: c.volunteerIds.includes(id), endorser: ends.some((e) => e.speakerId === id), ballot: !b ? 'not on the roll' : !b.voted ? 'stayed home' : b.choice === me ? 'me' : b.choice ? 'another' : 'blank' }; }); }
  if (r.M.n === 0) voters.list = (api.moduleState(V.VOTING_MODULE_ID).table("ballots").rows() as any[]).filter((b) => b.contestId === contest.id && b.choice === me).map((b) => ({ id: b.voterId, volunteer: c.volunteerIds.includes(b.voterId), endorser: ends.some((e) => e.speakerId === b.voterId), kin: core.people.get(me).familyIds.has(b.voterId), self: b.voterId === me }));
} };
let guard = 0;
while (!out.length && guard++ < 4) advanceCore(core, addDays(makeIsoDate(core.date), 1));
const names = Object.fromEntries((filings.query("byContest", [contest.id]) as any[]).map((f) => [f.personId, `${f.personId === me ? "ME" : ""}${core.people.get(f.personId)?.familyName ?? f.personId}/${f.party ?? "none"}/${f.status}`]));
const summary = { kind, arm, place: place.name, key: place.key, seed: place.seed, contest: contest.id, title: contest.title, date: contest.electionDate, filedOn: filed.filing.filedOn, waived, me, names, acts: seen, refused, campaign: { doors: c.doorsKnockedCount, countedReached: c.countedReached, raised: c.raisedMinor, spent: c.spentMinor, volunteers: c.volunteerIds.length, endorsements: ends.length }, voters: voters.list, helpers: voters.helpers, out, secs: Math.round((Date.now() - t0) / 1000) };
writeFileSync(`${process.env.OUT}/${kind}-${seed}-${arm}.json`, JSON.stringify(summary, null, 1));
log("done", JSON.stringify({ ...summary, out: out.map((o) => [o.n, o.sample, o.named[me] ?? 0, o.counted[me] ?? 0, ...o.places.slice(0, 3).map((p: any) => p.votes[me] ?? 0)]), voters: summary.voters?.length }));

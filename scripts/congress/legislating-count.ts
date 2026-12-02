/**
 * Congress's pace (Dec 1 wave, item 7): a drawn place run N years untouched,
 * every stage a bill passes counted for Congress and, as the control, for the
 * place's state legislature. Stages: members' filings, bills formed,
 * committee hearings, reports, floor votes and passes by chamber, what ended
 * each failed bill, bills sent to the executive, signed and vetoed, and acts
 * in force. Reads only the records the engines keep: the legislative
 * sessions, the legislature module's bills, committees and votes tables.
 *   tsx scripts/congress/legislating-count.ts <seed> [years]
 *   DETAIL=1 ... prints one line per bill.
 */
import { drawPlace } from "../core2-year/place";
import { buildBenchWorld } from "../../src/bench/world";
import { gameStartDate } from "../../src/core2/game-start";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { coreAPI } from "../../src/core2/state";
import { advanceCore } from "../../src/core2/life";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import {
  LEGISLATURE_MODULE_ID,
  billJurisdiction,
  chambersOf,
  members,
  memberKey,
  type BillRow,
  type CommitteeRecord,
} from "../../src/core2/modules/legislature";
import {
  RECORD_MODULE_ID,
  type VoteRecordRow,
} from "../../src/core2/modules/record";
import { officialOf } from "../../src/core2/modules/officials";
import { legislativeSessionsOf } from "../../src/core2/modules/world-legislating";

setBookkeeping(false);
const [seed = "congress1", yearsArg = "1"] = process.argv.slice(2);
const place = process.env.PLACE_KEY
  ? {
      seed: process.env.PLACE_SEED!,
      key: process.env.PLACE_KEY,
      name: "given",
      state: process.env.PLACE_STATE ?? "",
    }
  : drawPlace(seed, "congress-count");
const w = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});
const api = coreAPI(w.core);
const start = w.core.date;
const t0 = Date.now();
for (let y = 0; y < Number(yearsArg); y++)
  advanceCore(w.core, addDays(makeIsoDate(w.core.date), 365));
const seconds = Math.round((Date.now() - t0) / 1000);

const table = (name: string) =>
  api
    .moduleState(LEGISLATURE_MODULE_ID)
    .table(name)
    .rows() as unknown as unknown[];
const bills = table("bills") as BillRow[];
const votes = table("votes") as {
  billId: string;
  chamber: string;
  vote: string;
}[];
const recordVotes = api
  .moduleState(RECORD_MODULE_ID)
  .table("votes")
  .rows() as unknown as VoteRecordRow[];
const committees = table("committees") as CommitteeRecord[];
/** The budget engine marks its bill with a kind the bill type does not list. */
const isBudget = (b: BillRow) =>
  (b as BillRow & { kind?: string }).kind === "budget";
const short = (chamber: string) => chamber.split(":").pop()!;
const bump = (m: Record<string, number>, k: string) => (m[k] = (m[k] ?? 0) + 1);

function count(jurisdiction: string) {
  const mine = bills.filter((b) => billJurisdiction(api, b) === jurisdiction);
  const sessions = legislativeSessionsOf(api).filter(
    (s) => s.jurisdiction === jurisdiction,
  );
  const ids = new Set(mine.map((b) => b.id));
  const mineCommittees = committees.filter((c) => ids.has(c.billId));
  const committeeMet: Record<string, number> = {};
  const committeeHeard: Record<string, number> = {};
  const committeeReported: Record<string, number> = {};
  for (const c of mineCommittees) {
    bump(committeeMet, short(c.chamber));
    if (c.heard) bump(committeeHeard, short(c.chamber));
    if (c.reported) bump(committeeReported, short(c.chamber));
  }
  // A budget bill is voted by the budget engine: its roll is in the votes table, not in `chambersPassed`.
  const budgetBills = mine.filter((b) => isBudget(b));
  const budgetRolls: Record<string, string> = {};
  for (const b of budgetBills) {
    const per = new Map<string, [number, number]>();
    for (const v of votes.filter((v) => v.billId === b.id && v.chamber)) {
      const r = per.get(v.chamber) ?? [0, 0];
      if (v.vote === "yes") r[0]++;
      else if (v.vote === "no") r[1]++;
      per.set(v.chamber, r);
    }
    for (const [chamber, [yes, no]] of per)
      budgetRolls[`${b.number} ${short(chamber)}`] = `${yes}-${no}`;
  }
  // Floor rolls from the record's own roll calls: one per (bill, body), counted from the members' rows.
  const rolls = new Map<
    string,
    {
      passed: boolean | null;
      yes: number;
      no: number;
      bill: string;
      body: string;
    }
  >();
  for (const v of recordVotes.filter((v) => ids.has(v.billId))) {
    const key = `${v.billId}|${v.body}`;
    const r = rolls.get(key) ?? {
      passed: v.passed,
      yes: 0,
      no: 0,
      bill: v.billId,
      body: v.body,
    };
    if (v.stance.position > 0) r.yes++;
    else if (v.stance.position < 0) r.no++;
    rolls.set(key, r);
  }
  const floorVotes: Record<string, number> = {};
  const floorPasses: Record<string, number> = {};
  const floorFails: Record<string, number> = {};
  const clotureShort: Record<string, number> = {};
  for (const r of rolls.values()) {
    const body = short(r.body);
    bump(floorVotes, body);
    if (r.passed) bump(floorPasses, body);
    else {
      bump(floorFails, body);
      if (r.yes > r.no) bump(clotureShort, body);
    }
  }
  const failedRoll = new Set(
    [...rolls.values()].filter((r) => r.passed === false).map((r) => r.bill),
  );
  const ended: Record<string, number> = {};
  let reachedExecutive = 0;
  for (const b of mine) {
    if (isBudget(b)) continue;
    if (b.status === "failed") {
      const at = chambersOf(api, b)[b.chambersPassed?.length ?? 0] ?? "?";
      const c = committees.find((c) => c.billId === b.id && c.chamber === at);
      if (b.moot) bump(ended, "moot (its law was already made)");
      else if (c && !c.reported && !c.heard)
        bump(ended, `${short(at)} committee chair did not hear it`);
      else if (c && !c.reported)
        bump(ended, `${short(at)} committee heard it, voted it down`);
      else if (failedRoll.has(b.id))
        bump(ended, `${short(at)} floor vote lost`);
      else
        bump(ended, `${short(at)} never reached a vote (died at adjournment)`);
    } else if (b.status === "drafted") {
      bump(ended, "still pending at the end");
    } else reachedExecutive++;
  }
  reachedExecutive += budgetBills.filter((b) => b.status !== "failed").length;
  const status: Record<string, number> = {};
  for (const b of mine) bump(status, b.status);
  const inForce = mine.filter((b) =>
    ["signed", "overridden", "enacted"].includes(b.status),
  );
  return {
    sessions: sessions.length,
    filings: sessions.reduce((a, s) => a + s.filings.length, 0),
    // What the members filed on, by question and direction (the question's own id after its prefix).
    filedOn: Object.fromEntries(
      [
        ...sessions
          .flatMap((s) => s.filings)
          .reduce((m, f) => {
            const key = `${f.question.split(":")[1] ?? f.question} ${f.direction > 0 ? "+" : "-"}`;
            return m.set(key, (m.get(key) ?? 0) + 1);
          }, new Map<string, number>()),
      ].sort(),
    ),
    filingsIntroduced: sessions.reduce(
      (a, s) => a + s.filings.filter((f) => f.billId).length,
      0,
    ),
    billsFormed: mine.length,
    committeeMet,
    committeeHeard,
    committeeReported,
    floorVotes,
    floorPasses,
    floorFails,
    clotureShort,
    budgetBills: budgetBills.length,
    budgetRolls,
    reachedExecutive,
    status,
    ended,
    actsInForce: inForce.length,
    acts: inForce.map((b) => `${b.number} ${b.status}`),
  };
}
if (process.env.DETAIL) {
  for (const jurisdiction of ["US", place.state])
    for (const b of bills.filter(
      (x) => billJurisdiction(api, x) === jurisdiction,
    ))
      console.log(
        JSON.stringify({
          j: jurisdiction,
          n: b.number,
          cosponsors: b.cosponsors?.length ?? 0,
          q: [
            ...new Set(
              b.provisions.map((p) => p.question ?? p.series ?? p.kind),
            ),
          ],
          intro: b.introduced,
          sponsor: officialOf(api, b.sponsorId)?.party ?? "?",
          deals: b.deals.map(
            (d) =>
              `${d.stage ?? "?"} ${d.kind} ${d.status ?? "accepted"} ${short(d.chamber ?? "")} support ${d.reasons?.support.before ?? "?"}->${d.reasons?.support.after ?? "?"}`,
          ),
          status: b.status,
          failedOn: b.failedOn,
          moot: b.moot ? b.moot.question : undefined,
          rolls: [
            ...new Set(
              recordVotes.filter((v) => v.billId === b.id).map((v) => v.body),
            ),
          ].map((body) => {
            const rows = recordVotes.filter(
              (v) => v.billId === b.id && v.body === body,
            );
            return `${short(body)} ${rows.filter((v) => v.stance.position > 0).length}-${rows.filter((v) => v.stance.position < 0).length} passed=${rows[0]!.passed}`;
          }),
          passed: (b.chambersPassed ?? []).map(
            (r) => `${short(r.chamber)} ${r.yes}-${r.no}/${r.members}`,
          ),
          committees: committees
            .filter((c) => c.billId === b.id)
            .map(
              (c) =>
                `${short(c.chamber)} heard=${c.heard} reported=${c.reported} ${c.yes}-${c.no} chair ${officialOf(api, c.chairId)?.party ?? "?"} position ${c.chairReasons.position.total.toFixed(2)} trait ${c.chairReasons.hearingTrait.toFixed(2)} cosponsors ${(c.chairReasons.cosponsorPull ?? 0).toFixed(2)}`,
            ),
        }),
      );
}
console.log(
  JSON.stringify({
    place: place.name,
    key: place.key,
    seed: place.seed,
    start,
    end: w.core.date,
    years: Number(yearsArg),
    seconds,
    congress: count("US"),
    seats: Object.fromEntries(
      ["us-house", "us-senate"].map((body) => [
        body,
        members(api, `federal:${body}`).reduce<Record<string, number>>(
          (acc, t) => {
            const party = officialOf(api, memberKey(t))?.party ?? "?";
            acc[party] = (acc[party] ?? 0) + 1;
            return acc;
          },
          {},
        ),
      ]),
    ),
    state: { jurisdiction: place.state, ...count(place.state) },
  }),
);

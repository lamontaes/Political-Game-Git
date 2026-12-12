/**
 * M2-08 parties, and a party primary, in a random place.
 *
 * Parties are organizations with members, a leader and the state's nomination
 * rules, read from data, never assumed to be two; each person's tie comes
 * from their views plus loyalty; "no party" and "independent" both exist; a
 * party with two candidates for a seat picks one in its primary.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { openLaws } from "../../../src/core2/modules/laws";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  ballot,
  fileCandidacy,
  ELECTIONS_MODULE_ID,
  openContests,
  openElections,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  knockDoors,
  openCampaigns,
} from "../../../src/core2/modules/campaigns";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import {
  PARTIES_MODULE_ID,
  openParties,
  partiesHere,
  partyTie,
  stateParties,
  type TieRow,
} from "../../../src/core2/modules/parties";
import { holdPrimary, openVoting } from "../../../src/core2/modules/voting";
import {
  corePlaceByKey,
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";

const START = "2026-01-05";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`parties:${Date.now()}`).digest("hex");
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .sort();
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}

describe("M2-08 parties", () => {
  it("parties are organizations from data; ties come from views; no party and independent both exist; a primary picks one nominee", () => {
    const state = pick(states, "state");
    const places = [
      ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
        stateJurisdictionKey: state,
        scope: "locality",
      }),
    ].sort((a, b) => a.key.localeCompare(b.key));
    const place =
      process.env.GOLDEN_PATH_PLACE_KEY ?? pick(places, "place").key;
    const core = createLifeCore(
      buildPopulation({
        seed,
        placeKey: place,
        startedAt: START,
        minimumPeople: 300,
      }),
    );
    // The laws in force: the campaign engine reads them on the days the
    // world plays to the first filing window.
    openLaws(core);
    openOffices(core, seed, core.date);
    openElections(core);
    openCampaigns(core);
    openParties(core);
    openVoting(core);
    const api = coreAPI(core);
    const parties = partiesHere(api);
    const stateKey = corePlaceByKey(place)!.stateJurisdictionKey!;
    expect(parties.map((p) => p.name).sort()).toEqual(
      stateParties(stateKey, seed)
        .map((p) => p.name)
        .sort(),
    );
    if (!parties.length) {
      // Nonpartisan elections (American Samoa): nobody is tied to a party.
      const all = api
        .moduleState(PARTIES_MODULE_ID)
        .table("ties")
        .rows() as unknown as TieRow[];
      expect(all.every((t) => t.tie !== "party")).toBe(true);
      return;
    }
    for (const party of parties) {
      expect(core.organizations.get(party.organizationId)?.kind).toBe(
        "political-party",
      );
      if (party.leaderId)
        expect(partyTie(api, party.leaderId)?.partyId).toBe(party.id);
    }
    const ties = api
      .moduleState(PARTIES_MODULE_ID)
      .table("ties")
      .rows() as unknown as TieRow[];
    const kinds = new Set(ties.map((t) => t.tie));
    expect(kinds.has("party")).toBe(true);
    expect(kinds.has("independent")).toBe(true);
    expect(kinds.has("no-party")).toBe(true);
    // Careful thinkers lean toward calling themselves independent: a scale on
    // deliberation and lean together, not a cut on either.
    const mean = (kind: string) => {
      const rows = ties.filter((t) => t.tie === kind);
      return (
        rows.reduce(
          (n, t) =>
            n +
            (core.people.get(t.personId)?.traits[
              "people-mind-v1:deliberation"
            ] ?? 0),
          0,
        ) / Math.max(1, rows.length)
      );
    };
    expect(mean("no-party"), `${place} seed ${seed}`).toBeLessThanOrEqual(
      mean("independent"),
    );
    // A tie comes from the person's own views: the share that takes a party is
    // the world's, never a band (owner, Nov 16: "Everything comes from the
    // simulation"). What holds in every world is the relationship: a party
    // member leans the party's way, and those who take a party lean harder,
    // on average, than those who take none.
    const sides = new Map(parties.map((p) => [p.id, p.side]));
    for (const t of ties.filter(
      (t) => t.tie === "party" && t.reason !== "minor-party",
    ))
      expect(
        Math.sign(t.lean),
        `${place} seed ${seed}: ${t.personId} in ${t.partyId}`,
      ).toBe(sides.get(t.partyId!));
    // Among those who lean at all, the ones who take a party lean harder than
    // the ones who don't, by more than chance would give: four standard errors
    // of the difference in mean firmness.
    const leaning = ties.filter((t) => t.lean !== 0);
    const stats = (rows: readonly TieRow[]) => {
      const n = Math.max(1, rows.length);
      const mean = rows.reduce((a, t) => a + Math.abs(t.lean), 0) / n;
      const variance =
        rows.reduce((a, t) => a + (Math.abs(t.lean) - mean) ** 2, 0) /
        Math.max(1, rows.length - 1);
      return { n, mean, variance };
    };
    const tied = stats(leaning.filter((t) => t.tie === "party"));
    const untied = stats(leaning.filter((t) => t.tie !== "party"));
    const error = Math.sqrt(
      tied.variance / tied.n + untied.variance / untied.n,
    );
    process.stdout.write(
      `PARTIES ${place} seed ${seed}: ${tied.n} of ${leaning.length} who lean take a party; mean lean ${tied.mean.toFixed(3)} against ${untied.mean.toFixed(3)}, error ${error.toFixed(3)}\n`,
    );
    expect(tied.mean - untied.mean, `${place} seed ${seed}`).toBeGreaterThan(
      4 * error,
    );
    // Two members of the same party file for one seat; its primary picks one.
    // A place whose primaries' filing windows open after the start date has
    // nothing to file for that day; the world plays to the first window of a
    // contest with a primary still ahead, as a player there would wait for
    // it, when that window opens within the year. A place with none within
    // the year (its next primary filing is for the following cycle) is named
    // below and its primary checks are not reached.
    const yearOn = `${Number(core.date.slice(0, 4)) + 1}${core.date.slice(4)}`;
    const firstPrimary = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]
    )
      .filter(
        (c) =>
          c.primaryDate &&
          c.primaryDate > core.date &&
          c.filingOpens &&
          c.filingOpens <= yearOn &&
          c.filingDeadline >= core.date,
      )
      .sort(
        (a, b) =>
          a.filingOpens!.localeCompare(b.filingOpens!) ||
          a.id.localeCompare(b.id),
      )[0];
    if (firstPrimary) advanceToRaceFiling(core, firstPrimary);
    const party = parties
      .filter((p) => p.side !== 0)
      .sort((a, b) => b.share - a.share)[0]!;
    const members = ties
      .filter((t) => t.partyId === party.id)
      .map((t) => core.people.get(t.personId)!)
      .filter(
        (p) =>
          Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
      )
      .sort((a, b) => b.liquidMinor - a.liquidMinor);
    let primaryContest: string | null = null;
    for (const contest of openContests(api).filter(
      (c) => c.primaryDate && c.primaryDate > core.date,
    )) {
      const filed: FilingRow[] = [];
      for (const m of members.slice(0, 2)) {
        const r = fileCandidacy(api, {
          personId: m.id,
          contestId: contest.id,
          platform: [
            `${pick(PLATFORM_QUESTIONS, "q")}=${party.side > 0 ? 1 : -1}`,
          ],
          party: party.name,
        });
        if (r.status === "refused") break;
        const f = r.filing;
        if (["petitioning", "on-ballot"].includes(f.status ?? ""))
          filed.push(f);
      }
      if (filed.length === 2) {
        primaryContest = contest.id;
        break;
      }
    }
    process.stdout.write(
      `PARTIES primary ${place} seed ${seed}: ${primaryContest ?? (firstPrimary ? "no contest two members could file for" : "no primary whose filing opens within the year")} on ${core.date}, ${party.name} nominates by ${party.nominationMethod}\n`,
    );
    if (primaryContest && party.nominationMethod === "party-primary") {
      const first = ballot(api, primaryContest).find(
        (f) => f.party === party.name,
      )!;
      knockDoors(api, {
        filingId: first.id,
        canvasserId: first.personId,
        hours: 6,
      });
      const { votes, namedVotes } = holdPrimary(api, primaryContest);
      const left = ballot(api, primaryContest).filter(
        (f) => f.party === party.name,
      );
      expect(left).toHaveLength(1);
      // The primary counts the party's wider electorate, not only the
      // town's named voters (audit 2, item 1).
      const total = Object.values(votes).reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThan(members.length);
      // Same-party candidates no platform tells apart are still told apart
      // by standing, reach and the ballot itself, so the party's voters
      // beyond the town vote in it too (CTO, Oct 14).
      expect(total).toBeGreaterThan(namedVotes);
      // Votes are whole numbers.
      for (const n of Object.values(votes))
        expect(Number.isInteger(n)).toBe(true);
      govReport(
        "parties",
        JSON.stringify({
          place,
          seed,
          primary: primaryContest,
          votes,
          total: Object.values(votes).reduce((a, b) => a + b, 0),
          named: members.length,
          nominee: left[0]!.personId,
        }),
      );
    }
    govReport(
      "parties",
      JSON.stringify({
        place,
        seed,
        parties: parties.map(
          (p) =>
            `${p.name} ${Math.round(p.share * 1000) / 10}% leader ${p.leaderId ?? "none"}`,
        ),
        ties: [...kinds].map(
          (k) => `${k}: ${ties.filter((t) => t.tie === k).length}`,
        ),
      }),
    );
    // Limit, measured with the wait for the first primary within the year
    // (Dec 12): the slowest run took 19.8 s at Mississippi (2842280, seed
    // probe-allstates-1), whose first primary filing opens 2026-10-26; eight
    // fresh seeds took 11.4 to 15.2 s. One draw, doubled: 40 s.
  }, 40_000);
});

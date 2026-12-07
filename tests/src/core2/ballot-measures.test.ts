/**
 * M3-10: a real 2026 ballot measure runs where the state's law put one on the
 * ballot. Named voters in a random town decide it for their own recorded
 * reasons, the rest of the state votes as groups around its 2024 lean, and an
 * approved measure becomes state law on its effective date.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { buildPopulation } from "../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { LAWS_MODULE_ID, openLaws } from "../../../src/core2/modules/laws";
import { openCampaigns } from "../../../src/core2/modules/campaigns";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  openElections,
  setHistoryMode,
} from "../../../src/core2/modules/elections";
import { openParties } from "../../../src/core2/modules/parties";
import { openVoting } from "../../../src/core2/modules/voting";
import {
  measureResult,
  measuresOf,
  measureVoteOf,
  openBallotMeasures,
} from "../../../src/core2/modules/ballot-measures";
import measures from "../../../src/core2/data/elections/ballot-measures.json" with { type: "json" };
import { searchCorePlaces } from "../../../src/core2/place-lookup";

const START = "2026-10-26";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`measures:${Date.now()}`).digest("hex");
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
const states = [
  ...new Set(
    measures.measures
      .filter((m) => m.electionDate > START)
      .map((m) => m.stateKey),
  ),
].sort();

describe("M3-10 ballot measures", () => {
  it("a real measure is decided by named voters and the rest of the state, and passing makes it law", () => {
    const state = pick(states, "state");
    const places = [
      ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
        stateJurisdictionKey: state,
        scope: "locality",
      }),
    ].sort((a, b) => a.key.localeCompare(b.key));
    const key = pick(places, "place").key;
    // Real measures are read only by a world started from today's record.
    setHistoryMode(seed, "today");
    const core = createLifeCore(
      buildPopulation({
        seed,
        placeKey: key,
        startedAt: START,
        minimumPeople: 200,
      }),
    );
    openLaws(core);
    openOffices(core, seed, core.date);
    openElections(core);
    openCampaigns(core);
    openParties(core);
    openVoting(core);
    openBallotMeasures(core);
    const api = coreAPI(core);
    const onBallot = measuresOf(api);
    expect(onBallot.length, `${state} ${key}`).toBeGreaterThan(0);
    // Every state's real measures are on a ballot: the town's own state is
    // counted with the town's people, any other state by its lean bands.
    expect(onBallot.some((m) => m.stateKey === state)).toBe(true);
    const elsewhere = onBallot.filter((m) => m.stateKey !== state);
    expect(elsewhere.length, "other states' measures").toBeGreaterThan(0);
    advanceCore(core, "2026-11-04");
    const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
    // Another state's measure is decided with no named voter here and, when
    // approved, becomes that state's law.
    for (const m of elsewhere) {
      const result = measureResult(api, m.id)!;
      expect(result, m.title).not.toBeNull();
      expect(result.named.yes + result.named.no + result.named.blank).toBe(0);
      expect(result.groups.yes + result.groups.no).toBeGreaterThan(0);
      const enacted = (
        laws.query("bySeries", [m.stateKey, m.question]) as unknown as {
          terms?: { enactedBy?: string };
        }[]
      ).some((r) => r.terms?.enactedBy === m.id);
      expect(enacted, m.title).toBe(result.approved && m.enactsOnApproval);
    }
    const report = onBallot
      .filter((m) => m.stateKey === state)
      .map((m) => {
        const result = measureResult(api, m.id)!;
        expect(result, m.title).not.toBeNull();
        expect(
          result.named.yes + result.named.no + result.named.blank,
        ).toBeGreaterThan(0);
        const voter = [...core.people.keys()]
          .map(
            (id) =>
              measureVoteOf(api, m.id, id) as {
                choice: string | null;
                reasons: { support: number };
              } | null,
          )
          .find((v) => v?.choice === "yes" || v?.choice === "no")!;
        // A voter's choice follows their own view of the question.
        expect(Math.sign(voter.reasons.support)).toBe(
          voter.choice === "yes" ? 1 : -1,
        );
        const enacted = (
          laws.query("bySeries", [state, m.question]) as unknown as {
            terms?: { enactedBy?: string };
          }[]
        ).some((r) => r.terms?.enactedBy === m.id);
        expect(enacted).toBe(result.approved && m.enactsOnApproval);
        return {
          title: m.title,
          question: m.question,
          yesMeans: m.yesMeans,
          named: result.named,
          groups: result.groups,
          yesShare: Math.round(result.yesShare * 1000) / 10,
          approved: result.approved,
          effectiveDate: result.effectiveDate,
        };
      });
    govReport(
      "ballot-measures",
      JSON.stringify({ seed, state, place: key, measures: report }),
    );
  });
});

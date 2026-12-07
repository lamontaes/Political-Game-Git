/**
 * Personality in the ballot measures engine (civic family): a voter's lean
 * toward change over keeping things as they are adds to their support for a
 * measure. A drawn place from all 56 (the seed picks it), with a made-up
 * measure put on its state's November ballot through the engine's own front
 * door, every resident a full person. No study gives a size for this, so the
 * decision runs at the general weight.
 */
import { describe, expect, it } from "vitest";
import { buildPopulation } from "../../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../../src/core2/life";
import { coreAPI } from "../../../../src/core2/state";
import { openLaws } from "../../../../src/core2/modules/laws";
import { openCampaigns } from "../../../../src/core2/modules/campaigns";
import { openOffices } from "../../../../src/core2/modules/offices";
import { openElections } from "../../../../src/core2/modules/elections";
import { openParties } from "../../../../src/core2/modules/parties";
import { openVoting } from "../../../../src/core2/modules/voting";
import {
  measuresOf,
  measureVoteOf,
  openBallotMeasures,
  putOnBallot,
} from "../../../../src/core2/modules/ballot-measures";
import { decisionLean } from "../../../../src/core2/trait-decisions";
import { weightOf } from "../../../support/trait-test-kit";
import { drawPlace } from "../../../../scripts/core2-year/place";

const START = "2026-10-26";
const SEED = process.env.GOLDEN_PATH_SEED ?? "d3";
const place = drawPlace(SEED, "ballot-measures-traits");

describe("ballot-measures.vote reads the voter's calibrated lean toward change", () => {
  it("each voter's support carries their trait term, and the ones who lean toward change back a measure more than the ones who lean toward keeping things", () => {
    const state = place.state;
    const key = place.key;
    const core = createLifeCore(
      buildPopulation({
        seed: SEED,
        placeKey: key,
        startedAt: START,
        minimumPeople: 900,
      }),
    );
    openLaws(core);
    openOffices(core, SEED, core.date);
    openElections(core);
    openCampaigns(core);
    openParties(core);
    openVoting(core);
    openBallotMeasures(core);
    const api = coreAPI(core);
    putOnBallot(api, {
      id: `measure:test:${state}`,
      stateKey: state,
      title: "Test measure on mail voting",
      kind: "legislative referral",
      question: "us-policy-positions:government-operations.all-mail-voting",
      yesMeans: "enact",
      electionDate: "2026-11-03",
      passShare: 0.5,
      passRule: "simple majority",
      enactsOnApproval: true,
      source: "Put on the ballot by the test to show voters weigh it",
    });
    // The town's own state's measures are decided by its named voters.
    const onBallot = measuresOf(api).filter((m) => m.stateKey === state);
    expect(onBallot.length, `${state} ${key}`).toBeGreaterThan(0);
    advanceCore(core, "2026-11-04");
    const weight = weightOf(core, "ballot-measures.vote");
    const rows = [...core.people.values()].flatMap((p) => {
      const vote = measureVoteOf(api, onBallot[0]!.id, p.id) as unknown as {
        voted: boolean;
        choice: string | null;
        reasons: { trait: number };
      } | null;
      return vote?.choice
        ? [
            {
              id: p.id,
              choice: vote.choice,
              trait: vote.reasons.trait,
              lean: decisionLean(core, p, "ballot-measures.vote", "yes", "no"),
            },
          ]
        : [];
    });
    console.log(
      `measure vote: ${state} ${key}, ${rows.length} voters, weight ${weight}`,
    );
    expect(rows.length).toBeGreaterThan(5);
    for (const row of rows)
      expect(row.trait, row.id).toBeCloseTo(weight * row.lean, 9);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const yes = rows.filter((r) => r.choice === "yes").map((r) => r.lean);
    const no = rows.filter((r) => r.choice === "no").map((r) => r.lean);
    expect(yes.length).toBeGreaterThan(0);
    expect(no.length).toBeGreaterThan(0);
    expect(mean(yes)).toBeGreaterThan(mean(no));
  }, 180_000);
});

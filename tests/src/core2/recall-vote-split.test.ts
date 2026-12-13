/**
 * A recall vote splits a counted voter record's people between remove and
 * keep by the share of their grievance, as a record's unpledged voters split
 * in a race whose choices carry no party side; a named voter votes their own
 * side; the result is the sum of the ballots (elections-recall-counted-whole-weight).
 * The place is drawn from all 56 and every place passed over is named.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { advanceCore } from "../../../src/core2/life";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { coreAPI } from "../../../src/core2/state";
import { townSeats } from "../../../src/core2/modules/offices";
import { draftBill, holdVote } from "../../../src/core2/modules/legislature";
import {
  countRecallVote,
  recallRule,
  recallsOf,
} from "../../../src/core2/modules/recalls";
import { personStance } from "../../../src/core2/campaign-views";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { governmentUnitsForPlace } from "../../../src/core2/reference/government-units";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { resolveMunicipalRecallRule } from "../../../src/core2/gov-rules/municipal-ballot-rules";
import electorateParameters from "../../../src/core2/data/electorate/parameters.json" with { type: "json" };

const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`recall-vote:${Date.now()}`).digest("hex");
const after = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

// The counted share worked from its formula, not the engine's function: a
// record's people back remove at 1 / (1 + exp(-k (a_remove - a_keep))), with
// the appeals g and -g the turnout rule reads and k = 4 / appealPerShare.
const k = 4 / electorateParameters.parameters.appealPerShare.value;
const removeShare = (g: number) => 1 / (1 + Math.exp(-k * (g - -g)));

// Why a state's places can start no recall from an ordinance vote, read from
// the rule the recall engine reads, or null where one can.
const noRecallLaw = (state: string) => {
  const rule = resolveMunicipalRecallRule(state.replace(/^US-/, ""));
  if (!rule.circulationDays) return "no recall law for its places";
  if (rule.groundsRequired === true)
    return "a recall only for cause, and an ordinance vote is none";
  return null;
};
const ownGovernment = (key: string) =>
  governmentUnitsForPlace(key).some((u) => u.unitType === "municipality");

describe("a recall vote", () => {
  it("splits a counted record by its grievance's share, a named voter votes their own side, and the result sums the ballots", () => {
    const before = setBookkeeping(false);
    try {
      const tried: string[] = [];
      let checked = false;
      for (let attempt = 0; attempt < 6 && !checked; attempt += 1) {
        let drawn = drawPlace(seed, `recall-vote:${attempt}:0`, ownGovernment);
        for (
          let redraw = 1;
          redraw < 60 && noRecallLaw(drawn.state);
          redraw += 1
        ) {
          tried.push(
            `${drawn.state} ${drawn.key} (${noRecallLaw(drawn.state)})`,
          );
          drawn = drawPlace(
            seed,
            `recall-vote:${attempt}:${redraw}`,
            ownGovernment,
          );
        }
        const place = `${drawn.state} ${drawn.key} seed ${seed}:${attempt}`;
        const lawless = noRecallLaw(drawn.state);
        if (lawless) {
          tried.push(`${place} (${lawless})`);
          continue;
        }
        const { core } = buildBenchWorld(
          `${seed}:${attempt}`,
          gameStartDate(),
          { twoLevel: true, placeKey: drawn.key },
        );
        const api = coreAPI(core);
        const council = townSeats(api).find(
          (s) => s.office.kind === "council" && s.holder?.personId,
        );
        if (!council) {
          tried.push(`${place} (no council seat held by a person)`);
          continue;
        }
        let drafts = 0;
        let passed = false;
        const divisive = [...PLATFORM_QUESTIONS].sort(
          (a, b) =>
            Math.abs(personStance(1, b)) - Math.abs(personStance(1, a)) ||
            a.localeCompare(b),
        );
        for (const question of divisive) {
          const bill = draftBill(api, {
            bodyOfficeId: council.office.id,
            sponsorId: council.holder!.personId!,
            provisions: [{ kind: "policy-question", question, value: 1 }],
          });
          drafts += 1;
          if (bill.status === "blocked") continue;
          const voted = holdVote(api, bill.id);
          passed = ["enacted", "signed", "overridden"].includes(voted.status);
          if (passed) break;
        }
        advanceCore(core, after(api.state.date, 31));
        const recall = recallsOf(api)[0];
        if (!recall || !recallRule(api)) {
          tried.push(
            `${place} (${passed ? "no recall within 31 days of the ordinance" : `no ordinance passed in ${drafts} drafts`})`,
          );
          continue;
        }

        // The vote's own count, held on the live recall in the played town.
        const { ballots, result } = countRecallVote(api, recall);
        const counted = ballots.filter((b) => b.counted && b.votes > 0);
        const named = ballots.filter((b) => !b.counted && b.votes > 0);
        expect(
          counted.length,
          `${place}: counted records voting`,
        ).toBeGreaterThan(0);
        expect(named.length, `${place}: named voters voting`).toBeGreaterThan(
          0,
        );
        for (const b of counted) {
          const share = removeShare(b.grievance);
          expect(b.remove, `${place} ${b.voterId} remove`).toBeCloseTo(
            b.votes * share,
            9,
          );
          expect(b.keep, `${place} ${b.voterId} keep`).toBeCloseTo(
            b.votes * (1 - share),
            9,
          );
          // Both sides get some of the record, whatever its grievance.
          expect(b.remove, `${place} ${b.voterId}`).toBeGreaterThan(0);
          expect(b.keep, `${place} ${b.voterId}`).toBeGreaterThan(0);
        }
        for (const b of named) {
          expect(b.votes, `${place} ${b.voterId} votes`).toBe(1);
          expect([b.remove, b.keep], `${place} ${b.voterId} side`).toEqual(
            b.grievance > 0 ? [1, 0] : b.grievance < 0 ? [0, 1] : [0, 0],
          );
        }
        const sum = (side: "remove" | "keep") =>
          ballots.reduce((n, b) => n + b[side], 0);
        expect(result, `${place}: result`).toEqual({
          remove: Math.round(sum("remove")),
          keep: Math.round(sum("keep")),
        });
        process.stdout.write(
          `recall vote split: used ${place}, recall ${recall.id}; ${counted.length} counted records and ${named.length} named voters voting, remove ${result.remove}, keep ${result.keep}; passed over ${tried.length}: ${tried.join("; ")}\n`,
        );
        checked = true;
      }
      expect(checked, `no recall started in ${tried.join("; ")}`).toBe(true);
    } finally {
      setBookkeeping(before);
    }
  }, 900_000);
});

/**
 * A poll and an ad say what they cost and reach before the player pays, and
 * the player pays exactly that: the quote changes nothing, the purchase spends
 * and reaches what it said, a quote used once is refused after, and the paid
 * poll and ad are on the campaign's receipts. Donor calls go one at a time,
 * each kept in the campaign's log. In places drawn from all 56.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { lawChain } from "../../../src/core2/modules/laws";
import { townSeats } from "../../../src/core2/modules/offices";
import {
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  openContests,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { addMonths } from "../../../src/core2/kernel/dates";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { campaignFor } from "../../../src/core2/modules/campaigns";
import {
  campaignAct,
  campaignDay,
  campaignQuote,
  campaignView,
} from "../../../src/bench/campaign";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`price-first:${Date.now()}`).digest("hex");
const MAX_PLACES = 12;

/** A resident of the drawn town running for a local office, or why there is none. */
function candidateIn(
  core: CoreState,
): { id: string; filingId: string } | string {
  const api = coreAPI(core);
  const yearOut = addMonths(core.date, 12);
  const race = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  )
    .filter(
      (c) =>
        c.level !== "federal" &&
        c.level !== "state" &&
        c.filingDeadline >= core.date &&
        (c.filingOpens ?? core.date) <= yearOut,
    )
    .sort(
      (a, b) =>
        (a.filingOpens ?? core.date).localeCompare(
          b.filingOpens ?? core.date,
        ) || a.id.localeCompare(b.id),
    )[0];
  if (!race) return "no local race opens within a year";
  advanceToRaceFiling(core, race);
  const year = Number(core.date.slice(0, 4));
  for (const person of townResidentsByCash(core, api)) {
    if (
      !person.alive ||
      person.placeId !== lawChain(api).townPlaceId ||
      year - Number(person.birthDate.slice(0, 4)) < 35 ||
      townSeats(api).some((s) => s.holder?.personId === person.id)
    )
      continue;
    core.playerId = person.id;
    for (const contest of openContests(api)) {
      if (contest.level === "federal" || contest.level === "state") continue;
      const filed = fileCandidacy(api, {
        personId: person.id,
        contestId: contest.id,
        platform: [`${PLATFORM_QUESTIONS[0]}=1`],
      });
      if (
        filed.status !== "refused" &&
        ["petitioning", "on-ballot"].includes(filed.filing.status)
      )
        return { id: person.id, filingId: filed.filing.id };
    }
  }
  return "nobody's filing for a local race took";
}

it("a poll and an ad cost and reach what the player was told, and calls are kept one by one", () => {
  const bought = new Set<string>();
  let calls = 0;
  const seen: string[] = [];
  const passed: string[] = [];
  for (let n = 0; n < MAX_PLACES; n++) {
    if (n >= 2 && bought.size === 2 && calls > 0) break;
    const place = drawPlace(runSeed, `price-first:${n}`);
    const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const runner = candidateIn(core as CoreState);
    if (typeof runner === "string") {
      passed.push(`${where}: ${runner}`);
      continue;
    }
    const { id, filingId } = runner;
    const api = coreAPI(core);
    const view = () =>
      campaignView(core as CoreState, id).campaigns.find(
        (c) => c.filing.id === filingId,
      )!;
    // Before anyone gives, nothing can be bought and nothing is charged.
    for (const kind of ["poll", "ad"])
      expect(
        campaignQuote(core as CoreState, id, filingId, kind).costMinor,
        `${kind} with no money: ${where}`,
      ).toBe(0);
    // One call at a time, each in the campaign's own record.
    for (let i = 0; i < 2; i++) {
      // Who can still be called is read again before each one.
      if (!view().outings.find((o) => o.outing === "calls")!.available) break;
      const before = view().calls.length;
      const { calls: made } = campaignDay(core as CoreState, id, {
        filingId,
        kind: "raise-money",
        oneCall: true,
      });
      if (!made.length) break;
      calls += made.length;
      expect(made.length, `one call: ${where}`).toBe(1);
      const kept = view().calls;
      expect(kept.length, `the call is kept: ${where}`).toBe(before + 1);
      expect(kept.at(-1), where).toMatchObject({
        date: core.date,
        personId: made[0]!.personId,
        givenMinor: made[0]!.givenMinor,
      });
    }
    // The candidate puts in what they can spare, through the player's own act.
    campaignAct(core as CoreState, id, {
      filingId,
      kind: "contribute",
      amountMinor: Math.min(300_000, core.people.get(id)!.liquidMinor),
    });
    for (const kind of ["ad", "poll"]) {
      const before = campaignFor(api, filingId).spentMinor;
      const quote = campaignQuote(core as CoreState, id, filingId, kind);
      expect(
        campaignQuote(core as CoreState, id, filingId, kind),
        `asking the price changes nothing: ${where}`,
      ).toEqual(quote);
      expect(campaignFor(api, filingId).spentMinor, where).toBe(before);
      if (!quote.costMinor || !quote.reach) {
        passed.push(`${where}: no ${kind} to buy`);
        continue;
      }
      const receipts = view().receipts.length;
      campaignAct(core as CoreState, id, {
        filingId,
        kind,
        quote: quote.quote,
      });
      expect(
        campaignFor(api, filingId).spentMinor - before,
        `the ${kind} cost what was said: ${where}`,
      ).toBe(quote.costMinor);
      const now = view().receipts;
      expect(now.length, `a receipt for the ${kind}: ${where}`).toBe(
        receipts + 1,
      );
      expect(
        now.some(
          (r) =>
            r.kind === kind &&
            r.costMinor === quote.costMinor &&
            r.reach === quote.reach,
        ),
        `the ${kind}'s receipt holds its price and reach: ${where}`,
      ).toBe(true);
      expect(
        () =>
          campaignAct(core as CoreState, id, {
            filingId,
            kind,
            quote: quote.quote,
          }),
        `a used price is refused: ${where}`,
      ).toThrow(/price again/);
      bought.add(kind);
      seen.push(`${where}: ${kind} ${quote.costMinor} for ${quote.reach}`);
    }
  }
  process.stdout.write(
    `price first: ${seen.join("; ")}; calls ${calls}; passed over: ${passed.join("; ") || "none"}\n`,
  );
  expect([...bought].sort(), `passed over: ${passed.join("; ")}`).toEqual([
    "ad",
    "poll",
  ]);
  expect(calls, `a donor was called; ${passed.join("; ")}`).toBeGreaterThan(0);
}, 600_000);

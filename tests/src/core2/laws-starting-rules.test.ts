/**
 * The limits and process rules a world opens with (the most one person may give a campaign, the
 * child care and home energy help limits, the governor's term limit, the meeting notice hours)
 * are what its own century of sessions left (owner, Dec 7, 2026: "No real figures in my game";
 * "It's all simulated by the game"): each amount the century's record, in the world's own pay
 * where it is money, and a state limits gifts or its governor's terms only where its own law on
 * the question says so. A drawn place and its state; each assertion names the place and seed.
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import {
  centuryAmount,
  centuryLaw,
} from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  lawChainForPlace,
  openingAmountRows,
} from "../../../src/core2/laws-starting";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";
import "../../../src/core2/modules/laws";

const GIFTS =
  "us-policy-positions:government-operations.ban-lobbying-after-office";
const TERMS =
  "us-policy-positions:government-operations.legislative-term-limits";
const GIFT_SERIES = [
  "state-contribution-limit-governor",
  "state-contribution-limit-state-senate",
  "state-contribution-limit-state-house",
  "state-contribution-limit-local",
];

it(
  "opens a drawn place's limits and process rules from its own century",
  {
    timeout: 300_000,
  },
  () => {
    const start = gameStartDate();
    const place = drawPlace(`laws-starting-rules:${Date.now()}`, "rules");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const state = lawChainForPlace(place.key).stateKey;
    setCenturyOpening(place.seed, start);
    const scale = worldOpeningScale(place.seed, start);

    // The nation's limit is its Congresses' amount in this world's dollars.
    const nation = openingAmountRows(place.seed, "US", start);
    const federal = nation.find(
      (r) => r.series === "federal-campaign-contribution-limit",
    );
    const amount = centuryAmount(
      place.seed,
      "US",
      "campaign-contribution-limit",
    );
    expect(amount?.share, where).toBeGreaterThan(0);
    expect(federal?.terms?.centuryRecordIds, where).toEqual([amount!.id]);
    expect(federal!.value! % 100, where).toBe(0);
    expect(
      Math.abs(federal!.value! - amount!.share * scale.hourlyEarnings),
      where,
    ).toBeLessThanOrEqual(
      // The share wears down with pay from its last session to day one, and rounds to $100.
      amount!.share * scale.hourlyEarnings * 0.1 + 50,
    );

    const rows = openingAmountRows(place.seed, state, start);
    const of = (series: string) => rows.find((r) => r.series === series);
    // Gifts are limited for every office, or none, as the state's own law on the question says.
    const limitsGifts = centuryLaw(place.seed, state, GIFTS)?.value === 1;
    const gifts = GIFT_SERIES.map(of);
    if (!limitsGifts)
      expect(
        gifts.filter((r) => r),
        where,
      ).toEqual([]);
    for (const row of gifts.filter((r) => r)) {
      expect(row!.unit, where).toBe("USD/election");
      expect(row!.terms?.centuryRecordIds, `${where}: ${row!.id}`).toContain(
        centuryLaw(place.seed, state, GIFTS)!.id,
      );
      // No office's limit passes the governor's.
      expect(row!.value!, where).toBeLessThanOrEqual(gifts[0]!.value!);
    }
    // The governor's term limit: a limit where the state's law limits terms, none where it does not.
    const terms = of("executive-term-limit");
    const law = centuryLaw(place.seed, state, TERMS);
    expect(terms, where).toBeDefined();
    if (law?.value === 1) {
      expect(terms!.value, where).toBeGreaterThan(0);
      expect(terms!.terms?.centuryRecordIds, where).toEqual([law.id]);
    } else expect(terms!.value, where).toBe(0);
    // Every amount names the century's record of it, and no row names a published source.
    for (const series of [
      "child-care-income-limit",
      "energy-assistance-income-limit",
      "meeting-notice-hours",
    ]) {
      const row = of(series);
      const set = centuryAmount(place.seed, state, series);
      if (!row) continue;
      expect(row.value, `${where}: ${series}`).toBeGreaterThan(0);
      expect(row.terms?.centuryRecordIds, `${where}: ${series}`).toEqual([
        set!.id,
      ]);
    }
    for (const row of [...rows, ...nation])
      expect(String(row.source), `${where}: ${row.id}`).not.toMatch(/https?:/);
    process.stdout.write(
      `RULES ${where}: federal gift limit $${federal!.value}; ${state} gifts ${limitsGifts ? `$${gifts[0]?.value} for governor` : "unlimited"}, child care $${of("child-care-income-limit")?.value ?? "none"} a month, energy ${of("energy-assistance-income-limit")?.value ?? "none"}% of the poverty line, governor ${terms!.value} terms, notice ${of("meeting-notice-hours")?.value ?? "none"} hours\n`,
    );
  },
);

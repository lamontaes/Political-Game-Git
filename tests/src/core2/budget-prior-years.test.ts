/**
 * Every government opens with its prior years' budgets in the history before
 * day one: the opening budget's lines taken back by the world's own pay that
 * year against its pay at the opening (owner, Dec 7, 2026: no real figures in
 * the game), each marked as an estimate with its source. A year the world paid
 * less has the smaller budget. Two drawn places.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { budgetsOf, governments } from "../../../src/core2/modules/budgets";
import { preStartHistory } from "../../../src/core2/pre-start";
import { coreAPI } from "../../../src/core2/state";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

for (const draw of [0, 1]) {
  it(`shows each government's prior years' budgets, estimated from the opening one (seed ${seed}:${draw})`, () => {
    const place = drawPlace(`${seed}:${draw}`, "budget-prior-years");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    setBookkeeping(false);
    try {
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      // The world's own pay, month by month up to its opening: what a year back paid.
      const months = worldOpeningScale(
        core.seed,
        core.startedAt,
      ).hourlyEarningsByMonth;
      const payBack = (years: number) =>
        months[Math.max(0, months.length - 1 - years * 12)]!;
      const adopted = preStartHistory(core, { kind: "budget.adopted" });
      for (const gov of governments(api)) {
        const rows = adopted.filter((r) => r.facts.governmentId === gov.id);
        const years = rows.map((r) => Number(r.facts.fiscalYear)).sort();
        expect(
          years.length,
          `${where}: ${gov.name} fiscal years`,
        ).toBeGreaterThanOrEqual(2);
        const opening = budgetsOf(api, gov.id)[0]!;
        const priors = rows.filter((r) => Number(r.facts.yearsBack) >= 1);
        expect(
          priors.length,
          `${where}: ${gov.name} prior years`,
        ).toBeGreaterThan(0);
        for (const prior of priors) {
          const back = Number(prior.facts.yearsBack);
          expect(prior.facts.fiscalYear, where).toBe(opening.fiscalYear - back);
          expect(prior.source.tag, where).toBe("ESTIMATED");
          expect(prior.source.citation, where).toContain("budget-world-base");
          // The ratio the record names is the world's opening pay over its pay that year.
          const then = payBack(back);
          const now = payBack(0);
          expect(
            Number(prior.facts.payRatio),
            `${where}: ${gov.name} pay ratio ${back} year(s) back`,
          ).toBeCloseTo(now / then, 9);
          for (const [line, minor] of Object.entries(opening.spendingMinor)) {
            const was = Number(prior.facts[`spending.${line}`]);
            const label = `${where}: ${gov.name} ${line} ${back} year(s) back (paid ${then} an hour, ${now} at the opening)`;
            // Each line moves with the world's pay: the opening line times pay then over pay now.
            expect(
              Math.abs(was - (minor * then) / now),
              label,
            ).toBeLessThanOrEqual(1);
            // A year the world paid less had the smaller line, and a year it paid more the larger.
            if (then < now) expect(was, label).toBeLessThanOrEqual(minor);
            if (then > now) expect(was, label).toBeGreaterThanOrEqual(minor);
          }
        }
      }
    } finally {
      setBookkeeping(true);
    }
  }, 600_000);
}

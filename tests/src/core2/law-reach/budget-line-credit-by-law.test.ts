/**
 * A spending line two governments' laws changed credits each law with its own
 * share of the line's reach (pool item
 * laws-budget-line-reach-credited-to-latest-measure): the state raises welfare
 * and Medicaid, the town's council and the county board then pass their own
 * welfare ordinances, and after
 * the treasury's next close the assistance benefit's people are credited to
 * each law by its share of the change, the state's holding the most. In places
 * drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one). The
 * town's and county's ordinances are put to their budgets directly, as the
 * test does the state's raise: at Eveleth, Minnesota the council and the county
 * board passed their own welfare ordinances in those weeks, and in six drawn
 * places in a row no local law did, so the case cannot rely on a world to pass
 * them. A place with no state welfare line, no town or county welfare line, or
 * no one the benefit reaches is named and passed over. Before the fix the
 * town's ordinance took the whole reach.
 */
import { randomBytes } from "node:crypto";
import { drawPlace } from "../../../../scripts/core2-year/place";
import { afterAll, expect, it } from "vitest";
import { buildBenchWorld } from "../../../../src/bench/world";
import { setBookkeeping } from "../../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../../src/core2/kernel/dates";
import { advanceCore } from "../../../../src/core2/life";
import {
  amendBudget,
  governments,
} from "../../../../src/core2/modules/budgets";
import { coreAPI } from "../../../../src/core2/state";
import { budgetToday } from "../../../../src/core2/law-reach/group-a-money";
import { rowsOf } from "../../../../src/core2/law-reach/group-b-store";
import type { PersonReach } from "../../../../src/core2/law-reach/group-b-store";
import { lawReach } from "../../../../src/core2/law-reach/applied";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Each draw is about 30 s and the case's limit is 70 s, so two places. */
const DRAWS = 2;
const KEY = "budget-line:welfareAndMedicaid";
const STATE_LAW = "test:state-welfare";
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

/** One drawn place: null when its case was proved, else why it was passed over. */
function playPlace(draw: number): string | null {
  const place = drawPlace(seed, `budget-line-credit-by-law:${draw}`);
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  const { core, placeId } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const state = governments(api).find((g) => g.level === "state");
  const line = state
    ? budgetToday(api, state)?.spendingMinor.welfareAndMedicaid
    : undefined;
  if (!state || !line) return `${where}: no state welfare line`;
  amendBudget(api, {
    governmentId: state.id,
    line: "welfareAndMedicaid",
    deltaMinor: Math.round(line / 10),
    measureId: STATE_LAW,
    carry: true,
  });
  // The town's and the county's own welfare ordinances, each a tenth of the
  // size of the state's raise on its own line (a constructed case: no draw
  // reliably has a council or a board pass one in the weeks).
  const localLaws: string[] = [];
  for (const gov of governments(api)) {
    if (gov.level === "state" || gov.level === "federal") continue;
    const own = budgetToday(api, gov)?.spendingMinor.welfareAndMedicaid;
    if (!own) continue;
    const law = `test:${gov.level}-welfare`;
    if (localLaws.includes(law)) continue;
    amendBudget(api, {
      governmentId: gov.id,
      line: "welfareAndMedicaid",
      deltaMinor: Math.max(1, Math.round(own / 100)),
      measureId: law,
      carry: true,
    });
    localLaws.push(law);
  }
  if (!localLaws.length) return `${where}: no town or county welfare line`;
  // Past the treasury's next closes.
  advanceCore(core, addDays(makeIsoDate(core.date), 40));
  const open = rowsOf<PersonReach>(api, "people").filter(
    (r) => r.key === KEY && r.endedOn === null,
  );
  if (!open.length) return `${where}: the benefit reaches no one`;
  const credits = open[0]!.credits ?? {};
  const local = Object.keys(credits).filter((law) => law !== STATE_LAW);
  if (!local.length) return `${where}: no town or county law credits the line`;
  // The state's raise holds the largest share, and carries the rows.
  expect(open.every((r) => r.lawId === STATE_LAW)).toBe(true);
  for (const law of local)
    expect(credits[law]!, law).toBeLessThan(credits[STATE_LAW]!);
  // Each law's own page names the people it reaches now (and any it
  // reached before, which a law's page counts too): the state's and each
  // ordinance's.
  const now = open.filter((r) => core.people.has(r.personId)).length;
  for (const law of [STATE_LAW, ...local])
    expect(lawReach(api, law, placeId).fullPeople, law).toBeGreaterThanOrEqual(
      now,
    );
  return null;
}

it(`credits a state raise and the town's own ordinances on one line each with its share (seed ${seed})`, () => {
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const passed = playPlace(draw);
    if (passed === null) return;
    tried.push(passed);
  }
  throw new Error(
    `no drawn place had a town or county law on the welfare line (seed ${seed}): ${tried.join("; ")}`,
  );
}, 70_000);

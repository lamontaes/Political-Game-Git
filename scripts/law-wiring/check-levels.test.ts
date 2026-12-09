/**
 * The law checker changes a law at the level it is asked to (pool item
 * laws-checker-tests-every-level): a law the town, the state and Congress can
 * all pass is graded at each, not only as a town law. Pinned to Eveleth,
 * Minnesota (checker seed take-effect-2), where the town keeps a budget. The
 * minimum wages are the world's own (owner, Dec 7, 2026: "No real figures in
 * my game"), so each case reads the amount the change started from, and the
 * state's raise is set a tenth over the town's lowest pay so it can reach
 * someone.
 * Measured Nov 14 on the Train at 8b6c8903: the two controls about 105 s, each
 * case about 38 s; the limits are about twice that.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../src/bench/world";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { gameStartDate } from "../../src/core2/game-start";
import { residentsRuntime } from "../../src/core2/residents-reads";
import { allLaws } from "./catalog";
import {
  checkLaw,
  drawLawPlace,
  runControl,
  startTraces,
  type Control,
} from "./check";

const drawn = drawLawPlace("take-effect-2");
const law = (key: string) => allLaws().find((l) => l.key === key)!;
const RENT = "us-policy-positions:housing-land-use.rent-stabilization";

/** "minimum-wage <from> -> <to> at <level>": the change's two amounts, in cents an hour. */
function raised(change: string, level: string, asked?: number) {
  const m = new RegExp(`^minimum-wage (\\d+) -> (\\d+) at ${level} `).exec(
    change,
  );
  expect(m, change).not.toBeNull();
  const [from, to] = [Number(m![1]), Number(m![2])];
  // The checker raises an amount by a tenth, or sets the amount asked.
  expect(to).toBe(asked ?? Math.round(from * 1.1));
  return from;
}

/**
 * A tenth over the lowest hourly pay among the town's counted jobs on day one:
 * a state floor there reaches workers in this world, whatever floor the
 * world's own history left (Dec 9, 2026: at every place drawn for the law
 * checker every job paid more than a tenth over the floor in force, so a
 * tenth's raise reached nobody).
 */
function overLowestPay(drawn: ReturnType<typeof drawLawPlace>): number {
  const { core } = buildBenchWorld(drawn.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: drawn.key,
  });
  const pays = [...(residentsRuntime(core)?.jobs.values() ?? [])]
    .filter((job) => job.endsAt === undefined && (job.hourlyMinor ?? 0) > 0)
    .map((job) => job.hourlyMinor!);
  expect(pays.length, `${drawn.name}: counted jobs`).toBeGreaterThan(0);
  return Math.round(Math.min(...pays) * 1.1);
}
let stateWage = 0;

let laws: Control;
let lines: Control;

describe(`the law checker changes a law at the level asked (${drawn.name}, ${drawn.seed})`, () => {
  // Two control worlds now run their history from 1925 before day one; measured Dec 9 at about 200 s for both and up to 120 s a case, alone on a 4-core cloud machine.
  beforeAll(() => {
    setBookkeeping(false);
    startTraces();
    laws = runControl(drawn, allLaws(), true);
    lines = runControl(drawn, allLaws(), false);
  }, 480_000);

  it("is drawn where the case was measured", () => {
    expect(drawn.name).toBe("Eveleth, Minnesota");
  });

  it("lists every level of the chain that may pass a law", () => {
    expect(laws.levels.get("minimum-wage")).toEqual([
      "city",
      "county",
      "state",
      "federal",
    ]);
    // The catalog lets a town or a state pass rent rules, not a county.
    expect(laws.levels.get(RENT)).toEqual(["city", "state"]);
    expect(laws.levels.get("budget-line:police")).toEqual([
      "city",
      "county",
      "state",
    ]);
  });

  it("raises the state's minimum wage as the state's own row, and it reaches workers", () => {
    const asked = overLowestPay(drawn);
    const r = checkLaw(drawn, law("minimum-wage"), laws, "state", asked);
    expect(r.level).toBe("state");
    stateWage = raised(r.change, "state", asked);
    expect(r.change).toMatch(/ at state \(law:US-MN:state:/);
    expect(r.change).not.toMatch(/governs/);
    expect(r.reach.open).toBeGreaterThan(0);
  }, 300_000);

  it("raises the federal minimum wage as Congress's own row, and says a higher state floor still governs", () => {
    const r = checkLaw(drawn, law("minimum-wage"), laws, "federal");
    const federalWage = raised(r.change, "federal");
    expect(r.change).toMatch(/ at federal \(law:US:federal:/);
    // The state's floor governs where this world left it above the raised federal one.
    const raisedFederal = Math.round(federalWage * 1.1);
    if (stateWage > raisedFederal)
      expect(r.change).toMatch(/; law:US-MN:state:minimum-wage:\S+ governs$/);
    if (stateWage < raisedFederal) expect(r.change).not.toMatch(/governs/);
  }, 300_000);

  it("enacts a yes-or-no law at the state only, and it reaches renters", () => {
    const r = checkLaw(drawn, law(RENT), laws, "state");
    expect(r.change).toMatch(/^enacted at state \(law:US-MN:state:/);
    expect(r.reach.open).toBeGreaterThan(0);
  }, 300_000);

  it("changes the state government's own budget line, not the town's", () => {
    const r = checkLaw(drawn, law("budget-line:police"), lines, "state");
    expect(r.change).toMatch(/^US-MN police /);
  }, 300_000);
});

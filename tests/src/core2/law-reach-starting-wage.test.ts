/**
 * The state's answer to "raise the minimum wage" at the opening, as the
 * world's own century left it, describes the law in force: the opening
 * raises nothing (audit: a $15 wage once took effect the day after the
 * opening with no bill). Any of the 56 places, whatever its century's answer.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { placeLocalities } from "../../../src/core2/places";
import { LAWS_MODULE_ID, lawInForce } from "../../../src/core2/modules/laws";
import { centuryLaw } from "../../../src/core2/modules/elections";
import { placeStateKeys } from "../../../src/core2/places";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { LawRowInput } from "../../../src/core2/laws-starting";

const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`starting-wage:${Date.now()}`).digest("hex");
const KEY = "us-policy-positions:labor-workforce.raise-minimum-wage";
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}

describe("the opening's minimum wage", () => {
  it("stands: the century's answer on raising it raises nothing at the opening", () => {
    const states = [...placeStateKeys()]
      .filter((state) => [...placeLocalities(state)].length)
      .sort();
    const state = pick(states, "state");
    const places = [...placeLocalities(state)].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    const key = pick(places, "place").key;
    const where = `seed ${seed}, ${state} place ${key}, century's answer ${
      centuryLaw(seed, state, KEY)?.value ?? "none"
    }`;
    const core = buildBenchWorld(seed, gameStartDate(), {
      twoLevel: true,
      placeKey: key,
    }).core;
    const api = coreAPI(core);
    const opening = lawInForce(api, "minimum-wage").levels.find(
      (l) => l.level === "state",
    )?.row?.value;
    advanceCore(core, addDays(makeIsoDate(core.date), 3));
    const enacted = (
      api
        .moduleState(LAWS_MODULE_ID)
        .table("laws")
        .query("bySeries", [state, "minimum-wage"]) as unknown as LawRowInput[]
    ).filter((r) => String(r.terms?.enactedBy ?? "").endsWith(":starting"));
    expect(
      enacted.map((r) => r.id),
      where,
    ).toEqual([]);
    expect(
      lawInForce(api, "minimum-wage").levels.find((l) => l.level === "state")
        ?.row?.value,
      where,
    ).toBe(opening);
  }, 600_000);
});

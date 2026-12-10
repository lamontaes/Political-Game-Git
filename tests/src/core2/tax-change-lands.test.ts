// @vitest-environment node
/** A tax a law adds to someone's pay lands on them as a felt change, by record id, and only the law's change counts. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { lawChainForPlace } from "../../../src/core2/laws-starting";
import { advanceCore } from "../../../src/core2/life";
import { withholdingOf } from "../../../src/core2/modules/budgets";
import {
  enactLaw,
  lawChain,
  lawInForce,
} from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const CASES: readonly (readonly [string, string, string])[] = [
  [
    "Prairie Village, Kansas",
    "2057575",
    "8aadc4eadb2fce04f3477fe846529b657c108aa220a4db232645bdb8486b87b8",
  ],
  ["a drawn city", "", ""],
];

for (const [label, key, seed] of CASES)
  it(
    `${label}: a city income tax lands on named workers as a felt change (replay ${replay})`,
    { timeout: 1_800_000 },
    () => {
      const bookkeeping = setBookkeeping(false);
      const passed: string[] = [];
      let shown = false;
      try {
        for (let attempt = 0; attempt < (key ? 1 : 5); attempt += 1) {
          const place = key
            ? { name: label, key, seed }
            : drawPlace(replay, `tax-change-lands:${attempt}`, (k) => {
                try {
                  return lawChainForPlace(k).incorporated;
                } catch {
                  return false;
                }
              });
          const world = buildBenchWorld(place.seed, gameStartDate(), {
            placeKey: place.key,
            twoLevel: true,
          });
          const api = coreAPI(world.core);
          // A paycheck's "why" is kept only for the player's circle and people
          // in focus (keepsWhy), so a felt change is read on the people in
          // focus: every full person in the world, stipend holders and
          // commuters among them. Where none of the player's circle is paid
          // in town (Prairie Village, Kansas, seed 8aadc4ea...), no one's
          // record would be kept without it.
          for (const person of world.core.people.values())
            if (person.alive) world.core.focusPersonIds.add(person.id);
          const chain = lawChain(api);
          const city = chain.levels.find((l) => l.level === "city")!;
          const state = chain.levels.find((l) => l.level === "state")!;
          // A month of pay passes under the old law before the tax begins.
          advanceCore(world.core, addDays(makeIsoDate(api.state.date), 35));
          const effectiveDate = addDays(makeIsoDate(api.state.date), 1);
          enactLaw(api, {
            jurisdiction: state.jurisdiction,
            level: "state",
            series: "local-income-tax-authority",
            value: 1,
            effectiveDate,
            measureId: "tax-lands-grant",
            citation: "Test: the state grants local income tax authority",
          });
          // A point above the city's own rate, which the world may open with already.
          const before =
            lawInForce(api, "income-tax").levels.find(
              (l) => l.level === "city" && !l.setAside,
            )?.row?.value ?? 0;
          const income = enactLaw(api, {
            jurisdiction: city.jurisdiction,
            level: "city",
            series: "income-tax",
            value: before + 1,
            unit: "percent-flat",
            effectiveDate,
            measureId: "tax-lands-income",
            citation: "Test: the city's income tax",
          });
          advanceCore(world.core, addDays(makeIsoDate(effectiveDate), 60));
          const landed = [...world.core.durableLog.values()].filter(
            (row) =>
              row.kind === "law.effect-landed" &&
              row.facts?.lawId === income.id,
          );
          process.stdout.write(
            `TAX-LANDS ${place.name} (${place.key}, seed ${place.seed}): income row ${income.id}: ${landed.length} workers felt it, e.g. ${landed[0]?.id} for ${landed[0]?.personIds?.[0]} (mood ${Number(landed[0]?.moodImpulse).toFixed(4)})\n`,
          );
          if (!landed.length) {
            passed.push(`${place.name}: no kept pay record changed`);
            continue;
          }
          for (const row of landed)
            expect(Number(row.moodImpulse), `${row.id} is a loss`).toBeLessThan(
              0,
            );
          shown = true;
          break;
        }
        expect(
          shown,
          `a worker felt the new tax; passed over ${passed.join("; ")}`,
        ).toBe(true);
      } finally {
        setBookkeeping(bookkeeping);
      }
    },
  );

// A short week under the withholding floor takes nothing at a level, and the
// next full week takes it again: no law changed, so nothing lands. Before, a
// line that dropped out and came back landed its law twice, each time a mood
// and stress impulse and, once heard of, a Journal line (King William,
// Virginia, seed c201bbff-d974-43cf-8b16-058cbfc31d36: the federal income tax
// 13 times in a year). The test draws places and waits until some worker's
// pay has had a line drop out and come back; it names every place passed over.
it(
  `a law lands on a worker once, however their pay rises and falls (replay ${replay})`,
  { timeout: 1_200_000 },
  () => {
    const bookkeeping = setBookkeeping(false);
    const passed: string[] = [];
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const place = drawPlace(replay, `tax-lands-once:${attempt}`);
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const world = buildBenchWorld(place.seed, gameStartDate(), {
          placeKey: place.key,
          twoLevel: true,
        });
        const api = coreAPI(world.core);
        for (const person of world.core.people.values())
          if (person.alive) world.core.focusPersonIds.add(person.id);
        // A line that a paycheck lacks between two that carry it.
        let gap: string | undefined;
        for (let month = 0; month < 6 && !gap; month += 1) {
          advanceCore(world.core, addDays(makeIsoDate(api.state.date), 30));
          for (const person of world.core.people.values()) {
            const pays = withholdingOf(api, person.id)
              .filter((r) => r.payrollReceiptId.startsWith("work-payroll"))
              .sort((a, b) => a.date.localeCompare(b.date));
            const keys = (i: number) =>
              new Set(pays[i]!.lines.map((l) => `${l.level}|${l.tax}`));
            for (let i = 1; i + 1 < pays.length && !gap; i += 1)
              for (const key of keys(i - 1))
                if (!keys(i).has(key) && keys(i + 1).has(key))
                  gap = `${person.id}: ${key} missing on ${pays[i]!.date}`;
            if (gap) break;
          }
        }
        if (!gap) {
          passed.push(`${where}: no line dropped out and came back`);
          continue;
        }
        const landed = new Map<string, string[]>();
        for (const row of world.core.durableLog.values())
          if (row.kind === "law.effect-landed")
            for (const personId of row.personIds) {
              const key = `${personId} ${String(row.facts?.lawId)}`;
              landed.set(key, [...(landed.get(key) ?? []), row.id]);
            }
        const twice = [...landed].filter(([, ids]) => ids.length > 1);
        process.stdout.write(
          `TAX-LANDS-ONCE ${where}: ${gap}; ${landed.size} landings, ${twice.length} twice; passed over ${passed.join("; ") || "none"}\n`,
        );
        expect(
          twice.map(([key, ids]) => `${key}: ${ids.join(", ")}`),
          where,
        ).toEqual([]);
        return;
      }
      throw new Error(
        `No worker's pay dropped a line and took it back in three places: ${passed.join("; ")}`,
      );
    } finally {
      setBookkeeping(bookkeeping);
    }
  },
);

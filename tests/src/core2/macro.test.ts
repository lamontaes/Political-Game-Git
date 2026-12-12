/** M1-02 module checks on a small recorded fixture; the generated-world proof is scripts/core2/tooling/macro-proof.ts. */
import { describe, expect, it } from "vitest";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { coreAPI, createCore } from "../../../src/core2/state";
import {
  MACRO_MODULE,
  countryOutlook,
  linkCreditLineToPrime,
  macroCoreData,
  withCentralBank,
} from "../../../src/core2/modules/macro";
import {
  centuryMonths,
  historyMonths,
  countryMacroMonth,
  type MacroMonth,
} from "../../../src/core2/macro-model";
import { checkBands } from "../../../scripts/core2/tooling/macro-bands";
import {
  experiencedInflationPct,
  votersOn,
  generateBoard,
  BOARD,
} from "../../../src/core2/central-bank-board";
import { medianTransactionBalance } from "../../../src/core2/starting-cash";
import { dollarsOfPayHours } from "../../../src/core2/world-opening-scale";
import { parameter } from "../../../src/core2/parameters";
import type { CoreInput, CoreModule, Source } from "../../../src/core2/types";
import { allCountryStates } from "../../../src/core2/macro-reads";

const data = macroCoreData();
const p = (key: string) => parameter(key, data.parameters);
const source: Source = {
  tag: "ESTIMATED",
  asOf: "2021-01-01",
  citation: "Technical fixture records.",
  estimatedFrom: "Macro module fixture only.",
};
const place = "place:macro-fixture";
const drawnSeed = (label: string) =>
  `${label}-${Math.random().toString(36).slice(2, 10)}`;
function opening(startedAt = "2021-01-01", seed = "macro-fixture"): CoreInput {
  return withCentralBank({
    seed,
    startedAt,
    people: [],
    households: [],
    jobs: [],
    organizations: ["organization:shop", "organization:bank"].map((id) => ({
      id,
      name: id,
      placeId: place,
      kind: "employer",
      liquidMinor: 1_000_000,
      source: { ...source, asOf: startedAt },
    })),
    finance: {
      contracts: [],
      facilities: [
        {
          id: "facility:shop-line",
          borrowerId: "organization:shop",
          lenderId: "organization:bank",
          limitMinor: 500_000,
          active: true,
          annualInterestParameter: "zero",
          source: { ...source, asOf: startedAt },
        },
      ],
      businesses: [],
      gaps: [],
    },
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
  });
}

/** The module a world with no government carries to name a board member: the first candidate (the world's own appointer is the president and Senate). */
const firstCandidateAppointer: CoreModule = {
  id: "test-board-appointer",
  boardAppointer: () => ({ index: 0, reasons: {} }),
};

describe("national economy", () => {
  it("opens on the last month of the world's own century, the last complete month before the start", () => {
    const seed = drawnSeed("opening");
    const rows = historyMonths("2021-01-01", seed, p);
    expect(rows.length, seed).toBeGreaterThanOrEqual(13);
    expect(rows.at(-1), seed).toBe(centuryMonths("2021-01-01", seed, p).at(-1));
    expect(rows.at(-1)!.month, seed).toBe("2020-12");
  });
  it("a simulated two years follows from the states' sum; the 1990-2026 bands are reported beside it", () => {
    // The module's own months from worlds drawn on three start dates.
    const worlds: [string, string][] = [
      ["2021-01-01", drawnSeed("two-years")],
      ["2026-10-01", drawnSeed("two-years")],
      ["2025-01-20", drawnSeed("two-years")],
    ];
    for (const [start, seed] of worlds) {
      const where = `start ${start} seed ${seed}`;
      const core = createCore(opening(start, seed), {
        data,
        modules: [MACRO_MODULE],
      });
      advanceCore(core, `${Number(start.slice(0, 4)) + 2}${start.slice(4)}`);
      const months = [
        ...coreAPI(core).moduleState("macro").table("months").rows(),
      ].sort((a, b) =>
        String(a.month).localeCompare(String(b.month)),
      ) as unknown as MacroMonth[];
      // Every simulated month follows from the one before it: the normal rate
      // and expected inflation move toward what was lived, never away.
      const simulated = months.filter((row) => row.kind === "simulated");
      expect(simulated.length, where).toBeGreaterThan(12);
      for (const row of simulated) {
        const before = months[months.indexOf(row) - 1]!;
        const lived = before.unemploymentPct - before.naturalUnemploymentPct;
        const moved =
          row.naturalUnemploymentPct - before.naturalUnemploymentPct;
        expect(Math.sign(moved) * Math.sign(lived) >= 0, where).toBe(true);
        const lessons = before.inflationPct - before.expectedInflationPct;
        const learned = row.expectedInflationPct - before.expectedInflationPct;
        expect(Math.sign(learned) * Math.sign(lessons) >= 0, where).toBe(true);
      }
      // The real 1990-2026 band, beside the causes, as a comparison line only.
      const own = checkBands(months, p).filter((row) => !row.baseIsHistory);
      const outside = own.filter((row) => !row.inside);
      console.log(
        `macro bands ${where}: ${own.length - outside.length} of ${own.length} 12-month changes inside the real band${
          outside.length
            ? `; outside: ${outside
                .map((row) => JSON.stringify(row))
                .slice(0, 3)
                .join(" ")}`
            : ""
        }`,
      );
    }
  });
  it("in the century, unemployment above the normal rate is output below trend (Okun)", () => {
    const seed = drawnSeed("okun");
    for (const row of centuryMonths("2021-01-01", seed, p)) {
      if (row.unemploymentPct === row.naturalUnemploymentPct) continue;
      expect(Math.sign(row.outputGapPct), `${seed} ${row.month}`).toBe(
        row.unemploymentPct > row.naturalUnemploymentPct ? -1 : 1,
      );
    }
  });
  it("the country tier holds every state as counts, and the national row is their sum", () => {
    const seed = `tier-${Math.random().toString(36).slice(2, 10)}`;
    const core = createCore(opening("2026-10-01", seed), {
        data,
        modules: [MACRO_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2026-12-31");
    const where = `seed ${seed}`;
    const states = allCountryStates(api);
    expect(states, where).toHaveLength(56);
    expect(
      api.moduleState("macro").table("countryStates").rows(),
      where,
    ).toHaveLength(56);
    const latest = api
      .moduleState("macro")
      .table("months")
      .rows()
      .filter((row) => row.kind === "simulated")
      .sort((a, b) => String(a.month).localeCompare(String(b.month)))
      .at(-1)!;
    let workers = 0,
      seekers = 0;
    for (const state of states)
      for (const cell of state.cells) {
        workers += cell.workers;
        seekers += cell.seekers;
      }
    expect(workers, where).toBeGreaterThan(0);
    expect(
      Number(latest.unemploymentPct),
      `${where} ${latest.month}`,
    ).toBeCloseTo((100 * seekers) / (workers + seekers), 6);
  });
  it("however many openings there are, some people are still looking: no state reaches zero out of work", () => {
    // The second session's check in Broadland, South Dakota (Nov 10, 2026) read a state at
    // 0.0% out of work a year in; left alone, three territories reached zero within three
    // years, because every seeker was hired in a month once openings outnumbered them.
    const seed = `seekers-${Math.random().toString(36).slice(2, 10)}`;
    const core = createCore(opening("2025-01-20", seed), {
        data,
        modules: [MACRO_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2025-01-21");
    const years = 5;
    const outlook = countryOutlook(api, years * 12);
    let lowest = { pct: 100, usps: "", month: "" };
    for (const [usps, points] of Object.entries(outlook.states))
      for (const point of points)
        if (point.unemploymentPct < lowest.pct)
          lowest = { pct: point.unemploymentPct, usps, month: point.month };
    const where = `seed ${seed}: ${lowest.usps} at ${lowest.month}`;
    process.stderr.write(
      `${where}: the lowest share out of work at any year's end in ${years} years is ${lowest.pct.toFixed(3)}%\n`,
    );
    // More than one seeker in ten thousand people in the labor force.
    expect(lowest.pct, where).toBeGreaterThan(0.01);
  });
  it("no state's public budgets jump from one year to the next when nothing has changed", () => {
    // Before Nov 10, 2026 every state but the town's own got its first recorded law phase on
    // January 1, 2026 rather than from the start, and a territory's budget rose nine tenths
    // in a year. Left alone, a budget follows revenue, and revenue follows pay and prices.
    const seed = `budgets-${Math.random().toString(36).slice(2, 10)}`;
    const core = createCore(opening("2025-01-20", seed), {
        data,
        modules: [MACRO_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2025-01-21");
    const outlook = countryOutlook(api, 4 * 12);
    let most = { rise: 0, usps: "", month: "" };
    for (const [usps, points] of Object.entries(outlook.states))
      for (let at = 1; at < points.length; at++) {
        const rise = points[at]!.budgetYear / points[at - 1]!.budgetYear - 1;
        if (rise > most.rise) most = { rise, usps, month: points[at]!.month };
      }
    const where = `seed ${seed}: ${most.usps} to ${most.month}`;
    process.stderr.write(
      `${where}: the largest rise of any state's budgets in a year, left alone, is ${(most.rise * 100).toFixed(1)}%\n`,
    );
    expect(most.rise, where).toBeLessThan(0.25);
  });
  it("the outlook is the months the game then lives, and it writes nothing", () => {
    const seed = `outlook-${Math.random().toString(36).slice(2, 10)}`;
    const core = createCore(opening("2025-01-20", seed), {
        data,
        modules: [MACRO_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2025-01-21");
    const where = `seed ${seed}`;
    const kept = () => JSON.stringify(api.moduleState("macro").snapshot());
    const before = kept();
    const years = 3;
    const outlook = countryOutlook(api, years * 12);
    // Read-only: the same tables, the same day.
    expect(kept(), where).toBe(before);
    expect(core.date, where).toBe("2025-01-21");
    expect(outlook.nation, where).toHaveLength(years + 1);
    expect(Object.keys(outlook.states), where).toHaveLength(56);
    expect(outlook.monthsWithProblems, where).toBe(0);
    expect(outlook.moneyDrift, where).toBeLessThan(1e-9);
    // With nothing else changing, the world then plays the same months.
    advanceCore(core, "2028-01-31");
    const lived = new Map(
      (
        api
          .moduleState("macro")
          .table("months")
          .rows() as unknown as MacroMonth[]
      ).map((row) => [row.month, row]),
    );
    for (const point of outlook.nation) {
      const row = lived.get(point.month)!;
      expect(row, `${where} ${point.month}`).toBeDefined();
      expect(point.unemploymentPct, `${where} ${point.month}`).toBeCloseTo(
        row.unemploymentPct,
        6,
      );
      expect(point.inflationPct, `${where} ${point.month}`).toBeCloseTo(
        row.inflationPct,
        6,
      );
      expect(point.hourlyPay, `${where} ${point.month}`).toBeCloseTo(
        row.hourlyEarnings,
        6,
      );
    }
    // Each state's last point is the state as the tier then keeps it.
    const last = outlook.nation.at(-1)!.month;
    expect(last, where).toBe("2028-01");
    for (const state of allCountryStates(api)) {
      const point = outlook.states[state.usps]!.at(-1)!;
      let people = state.children;
      for (const cell of state.cells) people += cell.people;
      expect(point.people, `${where} ${state.usps}`).toBeCloseTo(people, 3);
      expect(point.budgetYear, `${where} ${state.usps}`).toBeCloseTo(
        state.ledger.budgetYear,
        0,
      );
    }
  });
  it("a higher policy rate raises the long rates the bank quotes, with no draws", () => {
    const start = historyMonths("2026-10-01", drawnSeed("rates"), p).at(-1)!;
    const nation = {
      unemploymentPct: start.unemploymentPct,
      priceIndex: 1,
      jobs: 1,
      hourlyPay: 1,
      realOutput: 1,
      busy: 0,
    };
    const run = (rate: number) => {
      let row = start;
      for (let i = 0; i < 12; i++)
        row = countryMacroMonth(
          row,
          { row: start, nation },
          nation,
          undefined,
          rate,
          p,
        );
      return row;
    };
    expect(run(5).mortgage30Pct).toBeGreaterThan(run(3).mortgage30Pct);
    expect(run(5).treasury10Pct).toBeGreaterThan(run(3).treasury10Pct);
    expect(run(4)).toEqual(run(4));
  });
  it("carries no fiscal multiplier or budget impulse: output moves with the money actually paid and spent (owner, Oct 16)", () => {
    const keys = Object.keys(data.parameters).filter((key) =>
      /multiplier|budgetimpulse/i.test(key),
    );
    expect(keys).toEqual([]);
    const start = historyMonths("2026-10-01", drawnSeed("rates"), p).at(-1)!;
    const nation = {
      unemploymentPct: start.unemploymentPct,
      priceIndex: 1,
      jobs: 1,
      hourlyPay: 1,
      realOutput: 1,
      busy: 0,
    };
    const row = countryMacroMonth(
      start,
      { row: start, nation },
      nation,
      undefined,
      4,
      p,
    ) as unknown as Record<string, unknown>;
    expect(
      Object.keys(row).filter((key) => /budget|fiscal/i.test(key)),
    ).toEqual([]);
  });
});

describe("the board", () => {
  it("opens every member with the cash a family at the seat's pay keeps, from the SCF, never an empty wallet", () => {
    const seed = `board-cash-${Math.random().toString(36).slice(2, 10)}`;
    const board = generateBoard({ seed, startedAt: "2021-01-01" }, p);
    expect(board.people).toHaveLength(19);
    const expected = Math.round(
      medianTransactionBalance(
        dollarsOfPayHours(BOARD.memberPay.annualPayHours, seed, "2021-01-01"),
        { seed, startedAt: "2021-01-01" },
      ) * 100,
    );
    for (const person of board.people)
      expect(person.liquidMinor, `${person.id} (seed ${seed})`).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });
  it("seats seven governors and twelve presidents, twelve voting, leaning by lived inflation", () => {
    const world = { seed: drawnSeed("board"), startedAt: "2021-01-01" };
    const board = generateBoard(world, p);
    expect(board.members).toHaveLength(19);
    expect(votersOn("2021-03-17", board.members)).toHaveLength(12);
    // Lived in the world's own prices: an older and a younger member learned different lessons.
    const older = experiencedInflationPct(1950, 2021, world, p),
      younger = experiencedInflationPct(1975, 2021, world, p);
    expect(older, world.seed).not.toBe(younger);
    const sorted = [...board.members].sort(
      (a, b) => a.experiencedInflationPct - b.experiencedInflationPct,
    );
    expect(sorted.at(-1)!.inflationLean).toBeGreaterThan(
      sorted[0]!.inflationLean,
    );
    expect(generateBoard(world, p)).toEqual(board);
  });
  it("publishes monthly conditions, records every vote with its reasons, and reprices a linked line on the effective date", () => {
    const core = createCore(opening("2026-10-01"), {
        data,
        modules: [MACRO_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2026-10-01");
    linkCreditLineToPrime(api, "facility:shop-line", 1.5, {
      ...source,
      asOf: "2026-10-01",
    });
    const opened =
      core.finance.facilities.get("facility:shop-line")!.annualInterestRate!;
    advanceCore(core, "2026-12-31");
    const store = api.moduleState("macro");
    const simulated = store
      .table("months")
      .rows()
      .filter((row) => row.kind === "simulated");
    expect(simulated.length).toBeGreaterThan(0);
    const conditions = core.finance.conditionsByPlace.get(place)!;
    expect(conditions.map((row) => row.at)).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
    const meetings = ["meeting:2026-11-04", "meeting:2026-12-16"].map(
      (id) =>
        store.table("meetings").get(id)! as unknown as {
          toRatePct: number;
          fromRatePct: number;
          effectiveAt: string;
        },
    );
    for (const id of ["meeting:2026-11-04", "meeting:2026-12-16"]) {
      const votes = store.table("votes").query("byMeeting", [id]);
      expect(votes).toHaveLength(12);
      for (const vote of votes)
        expect(vote).toMatchObject({
          pulls: expect.any(Object),
          desiredRatePct: expect.any(Number),
        });
    }
    const repricings = store
      .table("repricings")
      .query("byFacility", ["facility:shop-line"]);
    const moved = meetings.filter((row) => row.toRatePct !== row.fromRatePct);
    expect(repricings).toHaveLength(moved.length);
    for (const [i, row] of moved.entries())
      expect(repricings[i]).toMatchObject({ date: row.effectiveAt });
    const line = core.finance.facilities.get("facility:shop-line")!;
    expect(line.annualInterestRate).toBeCloseTo(
      (meetings.at(-1)!.toRatePct + p("macroPrimeSpreadPct") + 1.5) / 100,
    );
    if (moved.length) expect(line.annualInterestRate).not.toBe(opened);
  });
});

describe("each world's own economy (owner, Oct 27: realistic, not real)", () => {
  const FIGURES = [
    "unemploymentPct",
    "inflationPct",
    "payrollJobsThousands",
    "hourlyEarnings",
    "realOutput",
    "policyRatePct",
    "treasury10Pct",
    "mortgage30Pct",
  ] as const;
  it("opens two worlds on different months from the same start", () => {
    const start = "2025-01-20",
      seedA = drawnSeed("world"),
      seedB = drawnSeed("world");
    const a = historyMonths(start, seedA, p);
    const b = historyMonths(start, seedB, p);
    expect(a.map((row) => row.month)).toEqual(b.map((row) => row.month));
    const open = a.at(-1)!,
      other = b.at(-1)!;
    // The policy rate moves in whole steps, so two worlds can share one; the rest are their own.
    for (const key of FIGURES.filter((key) => key !== "policyRatePct"))
      expect(open[key], `${seedA} ${seedB} ${open.month} ${key}`).not.toBe(
        other[key],
      );
  });
  it("draws the same months again from the same seed", () => {
    const seed = drawnSeed("world");
    expect(historyMonths("2025-01-20", seed, p), seed).toEqual(
      historyMonths("2025-01-20", seed, p),
    );
  });
});

describe("history before the start (M1-14, the economy's part)", () => {
  it("keeps a 2026 world's months since January 2021, the tail of its century", () => {
    const seed = drawnSeed("kept");
    const rows = historyMonths("2026-10-01", seed, p);
    const century = centuryMonths("2026-10-01", seed, p);
    expect(rows[0]!.month, seed).toBe(
      `${2026 - p("macroHistoryKeptYears")}-01`,
    );
    expect(rows.at(-1)!.month, seed).toBe("2026-09");
    expect(rows, seed).toEqual(century.slice(-rows.length));
  });
  it("leaves a member in place while no one names a successor, then fills the seat once an appointer does", () => {
    const run = (appointer: boolean) => {
      // The world's own appointer is the president and Senate (the
      // government opens it); this test world has no government, so it
      // names the first candidate itself.
      const core = createLifeCore(opening("2021-01-01"), {
          data,
          modules: [
            MACRO_MODULE,
            ...(appointer ? [firstCandidateAppointer] : []),
          ],
        }),
        api = coreAPI(core);
      advanceCore(core, "2021-01-02");
      const members = () =>
        api.moduleState("macro").table("members").query("all", [true]);
      const before = members().find((row) => row.seatId === "governor:1")!;
      advanceCore(core, "2022-03-01");
      return {
        before,
        after: members().find((row) => row.seatId === "governor:1")!,
      };
    };
    const none = run(false);
    expect(none.after.personId).toBe(none.before.personId);
    const named = run(true);
    expect(named.after.personId).not.toBe(named.before.personId);
  });
  it("fills a governor's seat when the term ends and reappoints reserve bank presidents under the retirement age", () => {
    const core = createLifeCore(opening("2021-01-01"), {
        data,
        modules: [MACRO_MODULE, firstCandidateAppointer],
      }),
      api = coreAPI(core);
    advanceCore(core, "2021-01-02");
    const members = () =>
      api.moduleState("macro").table("members").query("all", [true]);
    const before = new Map(members().map((row) => [row.seatId, row]));
    advanceCore(core, "2022-03-01");
    const after = members();
    expect(after).toHaveLength(19);
    for (const row of after)
      expect(String(row.termEndsAt) >= core.date).toBe(true);
    // Governor seat 1's term ended January 31, 2022: a new member for 14 years.
    const seat = after.find((row) => row.seatId === "governor:1")!;
    expect(seat.personId).not.toBe(before.get("governor:1")!.personId);
    expect(seat).toMatchObject({
      appointedAt: "2022-02-01",
      termEndsAt: "2036-01-31",
    });
    expect(core.people.get(String(seat.personId))).toBeTruthy();
    expect(
      core.eventIds.has(
        `event:economy.board-appointment:2022-02-01:governor:1`,
      ),
    ).toBe(true);
    // Presidents' five-year terms ran to February 28, 2021: each is reappointed or replaced at 65.
    for (const row of after.filter((r) => r.seatKind === "president")) {
      expect(row.termEndsAt).toBe("2026-02-28");
      const old = before.get(String(row.seatId))!;
      const person = core.people.get(String(old.personId))!;
      const age = 2021 - Number(person.birthDate.slice(0, 4));
      if (row.personId === old.personId) expect(age).toBeLessThanOrEqual(65);
    }
    const leans = after.map((row) => Number(row.inflationLean));
    expect(Math.min(...leans)).toBeLessThan(0);
    expect(Math.max(...leans)).toBeGreaterThan(0);
  });
});

describe("a custom world's economy (M6-04)", () => {
  it("opens on the player's chosen national figures and runs by the same rules from there", () => {
    const base = opening("2021-01-01");
    const core = createCore(
        {
          ...base,
          placeMetadata: {
            ...base.placeMetadata,
            customEconomy: JSON.stringify({
              unemploymentPct: 9,
              inflationPct: 4,
              policyRatePct: 3,
            }),
          },
        },
        { data, modules: [MACRO_MODULE] },
      ),
      api = coreAPI(core);
    advanceCore(core, "2021-03-15");
    const months = [...api.moduleState("macro").table("months").rows()].sort(
      (a, b) => String(a.month).localeCompare(String(b.month)),
    );
    const opened = months.find((row) => row.month === "2020-12")!;
    expect(opened).toMatchObject({
      unemploymentPct: 9,
      inflationPct: 4,
      policyRatePct: 3,
    });
    // Okun's law: output sits below trend for unemployment above its natural rate.
    expect(Number(opened.outputGapPct)).toBeLessThan(0);
    const latest = months.at(-1)!;
    expect(latest.kind).toBe("simulated");
    expect(Number(latest.unemploymentPct)).toBeGreaterThan(8);
  });
});

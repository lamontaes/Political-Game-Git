/**
 * Estate and inheritance taxes as law series (the homelessness package, GOV
 * part): an estate pays the federal and its state's estate tax in force
 * above the exemption, each heir's share pays the state's inheritance tax by
 * their relation, every cent lands in a named treasury, and a bill that
 * changes the rate or exemption changes what the next estate pays. The
 * estate taxes a world opens with are its own century's (owner, Dec 7, 2026:
 * "No real figures in my game"); no state opens with an inheritance tax
 * (stopgap SG-LAWS-income-tax-schedule-shape), so a test enacts one.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { placeLocalities } from "../../../src/core2/places";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { coreAPI, registerModule } from "../../../src/core2/state";
import type { CoreEventInput } from "../../../src/core2/types";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { stancesOf } from "../../../src/core2/modules/views";
import { settleEstate, heirsOf } from "../../../src/core2/estates";
import { buyListedHome } from "../../support/housing-sale-buyer-fixture";
import { homeSaleOf } from "../../../src/core2/housing-sale";
import { townOutsideOf } from "../../../src/core2/opening-outside-market";
import {
  assessInheritanceTax,
  estateTaxes,
  GOVERNMENT_HEIR,
  inheritanceTax,
  scheduleTax,
} from "../../../src/core2/laws-death-taxes";
import { shapedRate } from "../../../src/core2/modules/legislature";
import { enactLaw } from "../../../src/core2/modules/laws";
import {
  openingAmountRows,
  type LawRowInput,
} from "../../../src/core2/laws-starting";
import "../../../src/core2/electorate-century";

const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`death-taxes:${Date.now()}`).digest("hex");
// The states whose law this world opens with an estate tax in, from its own century.
const STATES = corePlaceStateIdentities()
  .map((state) => state.jurisdictionKey)
  .filter((k) => placeLocalities(k).length > 0);
const rows: Record<string, readonly LawRowInput[]> = Object.fromEntries(
  STATES.map((k) => [k, openingAmountRows(seed, k, gameStartDate())]),
);
const taxing = STATES.filter((k) =>
  rows[k]!.some((r) => r.series === "estate-tax"),
).sort();
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}

describe("estate and inheritance taxes", () => {
  it("tax the amount above the exemption, the rate sliding to the top", () => {
    // A tax of 40 percent on every dollar above a $15 million exemption.
    expect(
      scheduleTax(
        20_000_000_00,
        { exemption: 15_000_000, minRate: 40, slideOver: 0 },
        40,
      ),
    ).toBe(2_000_000_00);
    // Below the exemption, nothing.
    expect(
      scheduleTax(1_000_000_00, { exemption: 2_000_000, minRate: 0.8 }, 16),
    ).toBe(0);
    // Halfway up a slide from 10 to 20 percent, the average rate is 12.5.
    expect(
      scheduleTax(
        1_500_000_00,
        {
          exemption: 1_000_000,
          minRate: 10,
          maxRate: 20,
          slideOver: 1_000_000,
        },
        20,
      ),
    ).toBe(500_000 * 12.5);
  });

  it("a bill keeps the schedule, scaling its rates, and may set a new exemption", () => {
    const state = pick(taxing, "bill-state");
    const row = rows[state]!.find((r) => r.series === "estate-tax")!;
    const shaped = shapedRate(row, {
      kind: "law-amount",
      series: row.series,
      value: row.value! / 2,
      exemption: 9_000_000,
    })!;
    expect(shaped, state).not.toBeNull();
    expect(shaped.terms.exemption).toBe(9_000_000);
    const terms = row.terms as Record<string, unknown>;
    expect(shaped.terms.minRate).toBeCloseTo((terms.minRate as number) / 2, 3);
  });

  it("a state that adopts a death tax by setting only a rate taxes the whole amount at that rate", () => {
    const states = STATES.filter((k) => !taxing.includes(k)).sort();
    const state = pick(states, "adopting-state");
    const key = pick(
      [...placeLocalities(state)].sort((a, b) => a.key.localeCompare(b.key)),
      "adopting-place",
    ).key;
    const where = `seed ${seed}, ${state} place ${key}`;
    const core = buildBenchWorld(seed, gameStartDate(), {
      twoLevel: true,
      placeKey: key,
    }).core;
    const api = coreAPI(core);
    expect(inheritanceTax(api, state, "sibling", 100_000_00), where).toBeNull();
    const [inheritanceLaw, estateLaw] = (
      ["inheritance-tax", "estate-tax"] as const
    ).map((series) =>
      enactLaw(api, {
        jurisdiction: state,
        level: "state",
        series,
        value: 5,
        effectiveDate: core.date,
        measureId: `test:adopt-${series}`,
        citation: "A bill that sets only a rate",
      }),
    );
    // Five percent of a $100,000 share, in cents, with no exemption, under
    // the row the bill wrote.
    const heir = inheritanceTax(api, state, "sibling", 100_000_00);
    expect(heir?.amountMinor, where).toBe(5_000_00);
    expect(heir?.lawId, where).toBe(inheritanceLaw!.id);
    const estate = estateTaxes(api, state, 100_000_00).find(
      (t) => t.jurisdiction === state,
    );
    expect(estate?.amountMinor, where).toBe(5_000_00);
    expect(estate?.lawId, where).toBe(estateLaw!.id);
    console.log(
      `rate-only death taxes: ${where}: ${heir!.lawId} ${heir!.amountMinor}, ${estate!.lawId} ${estate!.amountMinor}`,
    );
    const marked = "SG-LAW-government-heir-exempt-assumed";
    // A bill that adopts the tax carries no statute's term: assumed exempt
    // and marked.
    api.state.stopgapHits.delete(marked);
    expect(
      assessInheritanceTax(api, state, GOVERNMENT_HEIR, 100_000_00)
        ?.amountMinor,
      where,
    ).toBe(0);
    expect(api.state.stopgapHits.has(marked)).toBe(true);
    // A state whose own statute taxes a government heir taxes it: the engine
    // reads the term, so the same estate pays where the law says it does.
    const other = pick(
      states.filter((k) => k !== state),
      "taxing-government-state",
    );
    const schedule = { exemption: 0, minRate: 7 };
    enactLaw(api, {
      jurisdiction: other,
      level: "state",
      series: "inheritance-tax",
      value: 7,
      effectiveDate: core.date,
      measureId: "test:taxed-government-heir",
      citation: "A statute with no exemption for a government heir",
      terms: {
        classes: {},
        others: schedule,
        governmentHeir: { exempt: false },
      },
    });
    expect(
      assessInheritanceTax(api, other, GOVERNMENT_HEIR, 100_000_00)
        ?.amountMinor,
      `${where}, ${other}`,
    ).toBe(7_000_00);
    // A drawn world builds in 32 to 84 seconds (measured); the case below has the same limit.
  }, 600_000);

  it("a played world's estate pays the taxes in force to named treasuries, every cent balanced, and the heirs learn which law took it", () => {
    const state = pick(taxing, "state");
    const places = [...placeLocalities(state)].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    const key = pick(places, "place").key;
    const where = `seed ${seed}, ${state} place ${key}`;
    // The played world: every module installed, the views engine included.
    const core = buildBenchWorld(seed, gameStartDate(), {
      twoLevel: true,
      placeKey: key,
    }).core;
    const api = coreAPI(core);
    const decedent = [...core.people.values()]
      // A decedent paid by an outside flow (a pension)
      // crashes the finance day after their death on main (reported to
      // OPUS-CORE on the PR); this test's subject is the taxes.
      .filter(
        (p) =>
          p.alive &&
          heirsOf(api, p).heirs.length &&
          !core.finance.incomeContractsByPerson.get(p.id)?.size,
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    expect(decedent, `${where}: no one with living kin`).toBeDefined();
    // An estate past every exemption in force, so every estate tax applies
    // (an edge case a played town rarely holds): $20 million or twice the
    // highest exemption this world's law sets, whichever is more.
    // The settlement and the heirs' notices, as they happen (the durable log
    // keeps only what the player could see).
    const heard: CoreEventInput[] = [];
    registerModule(core, {
      id: "test:estate-reader",
      eventKinds: ["estate.settled", "law.effect-learned"],
      onEvent: (_api, event) => {
        heard.push(event);
      },
    });
    const exemptions = [
      ...rows[state]!,
      ...openingAmountRows(seed, "US", gameStartDate()),
    ]
      .filter((r) => r.series === "estate-tax")
      .map((r) => Number((r.terms as { exemption?: number }).exemption ?? 0));
    const estateDollars = Math.max(20_000_000, 2 * Math.max(...exemptions));
    api.updatePerson(decedent!.id, { liquidMinor: estateDollars * 100 });
    api.updatePerson(decedent!.id, { alive: false });
    settleEstate(api, decedent!.id, "event:death");
    // Probate runs its course; then the estate settles.
    advanceCore(
      core,
      addDays(makeIsoDate(core.date), api.parameter("probateDays") + 1),
    );
    // An estate whose house is still for sale stays open: a buyer takes it, and probate closes at its next look.
    const listed = homeSaleOf(api, decedent!.householdId);
    if (listed?.status === "listed") {
      buyListedHome(
        api,
        listed.id,
        townOutsideOf(core.organizations.values(), listed.placeId)!.id,
      );
      advanceCore(core, addDays(makeIsoDate(core.date), 35));
    }
    const log = heard;
    // A wealthy estate may pass in two settlements: the living trust's at
    // death and probate's after; the taxes are figured on the whole.
    const settlements = log.filter(
      (e) =>
        e.kind === "estate.settled" && e.facts?.decedentId === decedent!.id,
    );
    expect(settlements.length, `${where}: no settlement`).toBeGreaterThan(0);
    // An estate this large sits well past the trust midpoint: part of it
    // passed by the decedent's living trust, at death, outside probate.
    expect(
      settlements.some((e) => e.facts!.by === "trust"),
      `${where}: no trust settlement`,
    ).toBe(true);
    const estate = settlements.reduce(
      (n, e) => n + Number(e.facts!.estateMinor),
      0,
    );
    const paidRows = settlements.flatMap((e) =>
      String(e.facts!.heirs)
        .split(" ")
        .map((row) => {
          const at = row.lastIndexOf("=");
          return {
            toId: row.slice(0, at),
            amountMinor: Number(row.slice(at + 1)),
          };
        }),
    );
    // One row per payee: the sum of what each received across settlements.
    const paid = [
      ...paidRows
        .reduce(
          (m, row) => m.set(row.toId, (m.get(row.toId) ?? 0) + row.amountMinor),
          new Map<string, number>(),
        )
        .entries(),
    ].map(([toId, amountMinor]) => ({ toId, amountMinor }));
    // Every cent went somewhere: the treasuries and the heirs.
    expect(
      paid.reduce((n, p) => n + p.amountMinor, 0),
      where,
    ).toBe(estate);
    expect(core.people.get(decedent!.id)!.liquidMinor).toBe(0);
    const toTreasuries = paid
      .filter((p) => p.toId.startsWith("organization:"))
      .reduce((n, p) => n + p.amountMinor, 0);
    // The estate tax is figured on the whole estate as it stood at death.
    const estateTax = estateTaxes(
      api,
      state,
      Number(settlements[0]!.facts!.baseMinor),
    );
    expect(estateTax.map((t) => t.jurisdiction)).toContain("US");
    const learned = log.filter(
      (e) =>
        e.kind === "law.effect-learned" &&
        String(e.id).includes(`:${decedent!.id}:`),
    );
    // Each heir's inheritance tax is the law in force on their whole share.
    const relation = (id: string) =>
      decedent!.pastFacts
        ?.find(
          (f) => f.kind.startsWith("family:") && f.facts?.otherPersonId === id,
        )
        ?.kind.slice("family:".length) ?? "";
    let inheritance = 0;
    // What each heir was taxed, across the trust's and probate's settlements.
    const tookBy = new Map<string, number>();
    for (const e of learned.filter((e) => e.topic === "inheritance-tax"))
      tookBy.set(
        e.personIds[0]!,
        (tookBy.get(e.personIds[0]!) ?? 0) + Number(e.facts!.amountMinor),
      );
    for (const [heirId, took] of tookBy) {
      const received = paid.find((p) => p.toId === heirId)?.amountMinor ?? 0;
      expect(
        inheritanceTax(api, state, relation(heirId), received + took)
          ?.amountMinor,
        `${where}: ${heirId}`,
      ).toBe(took);
      inheritance += took;
    }
    expect(toTreasuries, where).toBe(
      estateTax.reduce((n, t) => n + t.amountMinor, 0) + inheritance,
    );
    // Each heir read the estate's accounting, and holds a stance on each law
    // that took from their share, citing it.
    const heirs = paid.filter((p) => core.people.has(p.toId));
    expect(heirs.length, where).toBeGreaterThan(0);
    for (const heir of heirs) {
      if (!core.people.get(heir.toId)?.alive) continue;
      const stance = stancesOf(api, heir.toId).find(
        (st) => st.topic === "estate-tax",
      );
      expect(stance?.desiredChange, `${where}: ${heir.toId}`).toBe("repeal");
      expect(
        stance!.causes.some((c) =>
          c.learnedFrom?.startsWith("event:event:estate.accounting:"),
        ),
        `${where}: ${heir.toId} cites no accounting`,
      ).toBe(true);
    }
  }, 600_000);
});

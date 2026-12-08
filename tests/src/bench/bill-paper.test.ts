import { buildBenchWorld } from "../../../src/bench/world";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import startingLaw from "../../../src/core2/data/laws/starting-law.json" with { type: "json" };
import { placeStateKey } from "../../../src/core2/place-map";
import {
  LEGISLATURE_MODULE_ID,
  billJurisdiction,
  employerCosts,
  memberKey,
  members,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { policyAuthority } from "../../../src/core2/policy-authority";
import { POLICY_QUESTIONS } from "../../../src/core2/policy-answers";
import { coreAPI } from "../../../src/core2/state";
import { enactLaw, lawChain } from "../../../src/core2/modules/laws";
import { spokenDesignation } from "../../../src/english/bill-names";
import { billPaper, seatAct, seatView } from "../../../src/bench/legislature";

// A bill opens as one paper document read from its own records: the
// designation and title in plain words, the sponsor by name, each section with
// the estimate the records give for it, the floor date and whip, and the vote
// and signature records when the body has made them. The bench world, a place
// drawn from all 56 on a seed nobody chose.
const seed =
  process.env.BILL_PAPER_SEED ??
  process.env.GOLDEN_PATH_SEED ??
  randomBytes(8).toString("hex");
// A wage bill is drafted only where the state lets its places set a wage: the
// states whose law in force grants local minimum-wage authority (the starting
// law's rows), read from the records, not named here.
const GRANTS_LOCAL_WAGE = new Set(
  Object.entries(
    (
      startingLaw as unknown as {
        jurisdictions: Record<string, { series: string; value: unknown }[]>;
      }
    ).jurisdictions,
  )
    .filter(([, rows]) =>
      rows.some((r) => r.series === "local-minimum-wage-authority" && r.value),
    )
    .map(([state]) => state),
);
const grantsLocalWage = (key: string) =>
  GRANTS_LOCAL_WAGE.has(placeStateKey(key) ?? "");
const place = drawPlace(seed, "bill-paper", grantsLocalWage);
/** The amount, in minor units, the spending bill sets for its budget line. */
const BUDGET_LINE_AMOUNT_MINOR = 10000;
/** The weeks in a year that `employerCosts` pays a job's scheduled hours for. */
const WEEKS_A_YEAR = 52;

describe(`a bill on paper (${place.name}, seed ${seed})`, () => {
  it("reads the filed bill from its records, with the estimate beside each section", () => {
    // A town where a wage bill is drafted, not blocked: places are drawn
    // from the states that grant local wage authority, and the draw goes on
    // to the next place until one drafts, bounded.
    let found:
      | {
          world: ReturnType<typeof buildBenchWorld>;
          api: ReturnType<typeof coreAPI>;
          council: { id: string; kind: string };
          where: string;
          key: string;
          seed: string;
          first: string;
          bill: { id: string; number: string };
          wageNow: number;
        }
      | undefined;
    for (let i = 0; i < 10 && !found; i += 1) {
      const draw = i
        ? drawPlace(`${seed}:${i}`, "bill-paper", grantsLocalWage)
        : { name: place.name, key: place.key, seed };
      const world = buildBenchWorld(draw.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: draw.key,
      });
      const api = coreAPI(world.core);
      const offices = api
        .moduleState("core2-offices-v1")
        .table("offices")
        .rows() as unknown as { id: string; kind: string }[];
      const council = ["council", "township-board", "county-board"]
        .map((kind) => offices.find((o) => o.kind === kind))
        .find((o) => o !== undefined);
      if (!council) continue;
      const [first] = members(api, council.id);
      if (!first) continue;
      const wage = seatView(world.core, memberKey(first)).amounts.find(
        (a) => a.series === "minimum-wage",
      );
      const bill = seatAct(world.core, memberKey(first), {
        kind: "draft",
        officeId: council.id,
        series: "minimum-wage",
        value: (wage?.current ?? 0) + 200,
      }) as { id: string; number: string; status: string };
      if (bill.status !== "drafted") continue;
      found = {
        world,
        api,
        council,
        where: draw.name,
        key: draw.key,
        seed: draw.seed,
        first: memberKey(first),
        bill,
        wageNow: wage?.current ?? 0,
      };
    }
    expect(found, "a place where a wage bill is drafted").toBeTruthy();
    const { world, api, council, where, key, first, bill, wageNow } = found!;
    const drawn = found!.seed;
    expect(where.length, bill.id).toBeGreaterThan(0);
    const level = council.kind === "county-board" ? "county" : "city";
    const paper = billPaper(world.core, bill.id);
    expect(paper.number, bill.id).toBe(bill.number);
    expect(paper.title.length, bill.id).toBeGreaterThan(0);
    expect(
      `${paper.title} ${paper.sections.map((s) => s.text).join(" ")}`,
    ).not.toMatch(/[{}]|undefined|NaN/);
    expect(paper.sponsor.length, bill.id).toBeGreaterThan(0);
    expect(paper.sections.length, bill.id).toBeGreaterThan(0);
    expect(paper.sections[0]!.text ?? "", bill.id).toMatch(/^Section 1\. /);
    // The floor date and whip the rows used to carry, now on the paper.
    expect(paper.floorDate, bill.id).toBeTruthy();
    expect(paper.whip.length, bill.id).toBeGreaterThan(0);
    // The estimate names the law record the section amends, with the values
    // the record gives before and after.
    // Where the world's century left no floor at any level, the bill amends no law and says so.
    const estimate = paper.sections[0]!.estimate;
    if (wageNow > 0)
      expect(
        estimate.statute ?? estimate.lawId,
        `${bill.id} names the law it changes`,
      ).toBeTruthy();
    else
      expect(
        estimate.statute ?? estimate.lawId ?? null,
        `${bill.id} names no law where none was in force`,
      ).toBeNull();
    expect(estimate.afterValue, bill.id).toBe(wageNow + 200);
    // The fiscal note at drafting (DECISION-REGISTER, "How laws reach
    // people", Sept 26: every bill gets a fiscal note when drafted). The
    // paper's estimate is the bill's own cost estimate; its workers are the
    // open work commitments paid under the new floor, counted here from the
    // employers' own records and named by commitment id, employer by
    // employer as employerCosts counts them; its yearly pay is what those
    // employers' rows add to.
    const bills = api.moduleState(LEGISLATURE_MODULE_ID).table("bills");
    const open = [...world.core.work.commitments.values()].filter(
      (c) => c.endsAt === undefined,
    );
    expect(open.length, "open work commitments on record").toBeGreaterThan(0);
    const noteOf = (billId: string) => {
      const row = bills.get(billId) as unknown as BillRow;
      const floor = row.provisions.find(
        (p) => p.kind === "law-amount" && p.series === "minimum-wage",
      )!.value;
      const raised = open.filter((c) => c.hourlyMinor < floor);
      const ids = raised.map((c) => c.id).sort();
      const note = billPaper(world.core, billId).estimate;
      expect(note, billId).toEqual({
        workers: row.costEstimate.workersRaised,
        payMinor: row.costEstimate.annualPayMinor,
        note: row.costEstimate.note,
      });
      expect(note.workers, `${billId} raises ${ids.join(", ")}`).toBe(
        ids.length,
      );
      const byEmployer = new Map<string, number>();
      for (const c of raised)
        byEmployer.set(
          c.organizationId,
          (byEmployer.get(c.organizationId) ?? 0) + 1,
        );
      const costs = employerCosts(api, row);
      expect(
        new Map([...costs].map(([org, cost]) => [org, cost.workers])),
        `${billId} employer by employer`,
      ).toEqual(byEmployer);
      expect(
        [...costs.values()].reduce((sum, cost) => sum + cost.annualMinor, 0),
        `${billId} the employers' rows add to the note`,
      ).toBe(note.payMinor);
      // The pay, from the commitments themselves rather than the engine: each
      // raised job's yearly change is the new floor less its hourly pay, times
      // its scheduled weekly minutes over 60, times the weeks a year the engine
      // pays. The engine rounds each employer's running total to a whole minor
      // unit as it adds each job, so the note sits within half a minor unit
      // per raised job of the exact sum.
      const exactMinor = raised.reduce(
        (sum, c) =>
          sum +
          (floor - c.hourlyMinor) *
            (c.expectedWeeklyMinutes / 60) *
            WEEKS_A_YEAR,
        0,
      );
      expect(
        Math.abs(note.payMinor - exactMinor),
        `${billId} the note's ${note.payMinor} minor a year is the raised jobs' own pay change, ${exactMinor} minor, within the engine's rounding of half a minor unit for each of ${ids.length} jobs`,
      ).toBeLessThanOrEqual(raised.length / 2);
      if (ids.length) expect(note.payMinor, billId).toBeGreaterThan(0);
      else expect(note.payMinor, billId).toBe(0);
      expect(
        note.note.length,
        `${billId} the note says what it counts`,
      ).toBeGreaterThan(0);
      console.log(
        `fiscal note: ${where} (${key}, root seed ${seed}, place seed ${drawn}) bill ${billId} floor ${floor} minor/hour: ${note.workers} workers, ${note.payMinor} minor a year (the jobs' own pay change ${exactMinor.toFixed(2)}), ${costs.size} employers; commitments ${ids.join(", ") || "none"}`,
      );
      return ids.length;
    };
    // A floor that raises nobody in this town says so: the draft goes on
    // to a floor above the lowest open pay on record, so the note is checked
    // with workers in it.
    if (!noteOf(bill.id)) {
      const lowest = Math.min(...open.map((c) => c.hourlyMinor));
      const raise = seatAct(world.core, first, {
        kind: "draft",
        officeId: council.id,
        series: "minimum-wage",
        value: lowest + 200,
      }) as { id: string; status: string };
      expect(raise.status, raise.id).toBe("drafted");
      expect(noteOf(raise.id), raise.id).toBeGreaterThan(0);
    }
    // A second bill before the same body opens the same paper.
    const question = Object.keys(POLICY_QUESTIONS).find(
      (q) => policyAuthority(api, q, level).allowed,
    )!;
    expect(question, "a question this body may act on").toBeTruthy();
    const other = seatAct(world.core, first, {
      kind: "draft",
      officeId: council.id,
      question,
      value: 1,
    }) as { id: string; number: string };
    const otherPaper = billPaper(world.core, other.id);
    expect(otherPaper.number, other.id).toBe(other.number);
    expect(otherPaper.sections.length, other.id).toBeGreaterThan(0);
    expect(otherPaper.floorDate, other.id).toBeTruthy();
    // A spending bill opens too, its line with its amount.
    const line = seatView(world.core, first)
      .bodies.flatMap((b) => b.menus)
      .flatMap((m) => m.items)
      .find((item) => item.line && item.allowed !== false)?.line;
    expect(line, "a budget line this body may set").toBeTruthy();
    const budget = seatAct(world.core, first, {
      kind: "draft",
      officeId: council.id,
      line: line!,
      value: BUDGET_LINE_AMOUNT_MINOR,
    }) as { id: string; number: string };
    const budgetPaper = billPaper(world.core, budget.id);
    expect(budgetPaper.sections.length, budget.id).toBeGreaterThan(0);
    expect(budgetPaper.sections[0]!.estimate.line, budget.id).toBe(line);
    // Each line says its own name and amount for the year (rounded as people say it), not the
    // bill's one purpose again.
    expect(budgetPaper.sections[0]!.text, budget.id).toMatch(
      /: about \$[\d,]+( million| billion| thousand)? for the year/i,
    );
    expect(budgetPaper.sections[0]!.text, budget.id).not.toMatch(
      /the government's spending/,
    );
    // The paper carries the amount the bill sets for its line, as filed,
    // and its note says it moves no pay rather than standing blank.
    const budgetRow = bills.get(budget.id) as unknown as BillRow;
    const set = budgetRow.provisions.find(
      (p) => p.kind === "budget-line" && p.line === line,
    )!;
    // The player types the line's new amount; the section records the change
    // on the amount in force (the engine adds the change to the line), so the
    // law sets the line to what was typed, and the paper says that amount.
    expect((set.of ?? 0) + set.value, budget.id).toBe(BUDGET_LINE_AMOUNT_MINOR);
    expect(
      budgetPaper.sections[0]!.estimate.lineNewMinor,
      `${budget.id} carries the amount it sets its line to`,
    ).toBe(BUDGET_LINE_AMOUNT_MINOR);
    expect(budgetPaper.estimate, budget.id).toEqual({
      workers: budgetRow.costEstimate.workersRaised,
      payMinor: budgetRow.costEstimate.annualPayMinor,
      note: budgetRow.costEstimate.note,
    });
    expect(budgetPaper.estimate.note.length, budget.id).toBeGreaterThan(0);
    console.log(
      `budget line: ${where} (${key}, root seed ${seed}, place seed ${drawn}) bill ${budget.id} line ${line} amount ${budgetPaper.sections[0]!.estimate.lineNewMinor} minor, note ${budgetPaper.estimate.workers} workers ${budgetPaper.estimate.payMinor} minor`,
    );
  }, 600_000);

  it("an amending bill's estimate names the bill that passed the law, as its section text does", () => {
    const tried: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const draw = drawPlace(
        `${seed}:amend:${i}`,
        "bill-paper",
        grantsLocalWage,
      );
      const where = `${draw.name} (${draw.key}), place seed ${draw.seed}`;
      const world = buildBenchWorld(draw.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: draw.key,
      });
      const api = coreAPI(world.core);
      const offices = api
        .moduleState("core2-offices-v1")
        .table("offices")
        .rows() as unknown as { id: string; kind: string }[];
      const council = ["council", "township-board", "county-board"]
        .map((kind) => offices.find((o) => o.kind === kind))
        .find((o) => o !== undefined);
      const [first] = council ? members(api, council.id) : [];
      if (!council || !first) {
        tried.push(`${where}: no body with a member`);
        continue;
      }
      const wage = seatView(world.core, memberKey(first)).amounts.find(
        (a) => a.series === "minimum-wage",
      );
      const draft = (value: number) =>
        seatAct(world.core, memberKey(first), {
          kind: "draft",
          officeId: council.id,
          series: "minimum-wage",
          value,
        }) as { id: string; number: string; status: string };
      const earlier = draft((wage?.current ?? 0) + 200);
      if (earlier.status !== "drafted") {
        tried.push(`${where}: the body may not set it`);
        continue;
      }
      const row = api
        .moduleState(LEGISLATURE_MODULE_ID)
        .table("bills")
        .get(earlier.id) as unknown as BillRow;
      // The earlier law sits at the body's own level of the law chain, read
      // from the bill's record: a town or township board legislates for its
      // township, not for the place inside it.
      const jurisdiction = billJurisdiction(api, row);
      const at = lawChain(api).levels.find(
        (l) => l.jurisdiction === jurisdiction,
      );
      if (!at) {
        tried.push(`${where}: no level for ${jurisdiction}`);
        continue;
      }
      // The law that bill enacted is in force: its row names the enacting bill.
      enactLaw(api, {
        jurisdiction: at.jurisdiction,
        level: at.level,
        series: "minimum-wage",
        value: (wage?.current ?? 0) + 200,
        effectiveDate: world.core.date,
        measureId: earlier.id,
        citation: `Bill ${earlier.id}`,
        terms: { enactedByBill: earlier.id },
      });
      const amending = draft((wage?.current ?? 0) + 400);
      if (amending.status !== "drafted") {
        tried.push(`${where}: the amending bill is blocked`);
        continue;
      }
      const paper = billPaper(world.core, amending.id);
      const spoken = spokenDesignation(row.number, row.form.kind);
      expect(
        paper.sections[0]!.estimate.statute,
        `${where}: ${amending.id} amends the law ${earlier.id} enacted`,
      ).toBe(spoken);
      expect(spoken, where).toMatch(/[A-Za-z]+ \S+/);
      expect(paper.sections[0]!.estimate.statute ?? "", where).not.toMatch(
        /https?:/,
      );
      process.stdout.write(
        `bill-paper amends: ${where}: ${amending.id} amends "${spoken}" (${earlier.id})\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place drafted an amending bill: ${tried.join("; ")}`,
    );
  }, 600_000);
});

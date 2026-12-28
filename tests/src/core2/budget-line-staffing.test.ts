/**
 * A budget line that pays for people (police, fire, corrections,
 * administration, schools) reaches them in a played world: a raise funds the
 * employer for more positions, it posts openings, and the jobs engine fills
 * them from named and counted seekers alike, each hire recorded as the line's
 * reach; a cut withdraws what is unfilled and lays off the line's own hires
 * first, each recorded, and back at its base no hire stays recorded as the
 * raise's. A place is drawn from all 56 on a seed nobody chose
 * (STAFFING_LINE_SEED pins one); a place whose employer has no staff to copy
 * a job from is redrawn.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { budgetToday } from "../../../src/core2/law-reach/group-a-money";
import {
  currentStaff,
  reachParameter,
  STAFFING,
  townOrganizations,
} from "../../../src/core2/law-reach/group-a-records";
import {
  roleTemplateJob,
  staffingOf,
} from "../../../src/core2/law-reach/group-a-staffing";
import { advanceCore } from "../../../src/core2/life";
import { amendBudget, governments } from "../../../src/core2/modules/budgets";
import {
  fundedOpenings,
  hiredOnLineInForceSince,
} from "../../../src/core2/modules/jobs";
import { countedJobsOf } from "../../../src/core2/residents-economy";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.STAFFING_LINE_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

for (const key of Object.keys(STAFFING))
  it(`${key}: a raise hires through the jobs engine, a cut lays off the line's hires first`, () => {
    const line = key.slice("budget-line:".length);
    const tried: string[] = [];
    for (let draw = 0; draw < 12; draw += 1) {
      const place = drawPlace(`${seed}:${key}:${draw}`, "staffing-line");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      let built: ReturnType<typeof buildBenchWorld>;
      try {
        built = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        // A place where no player can live is passed over by name.
        if (!(error instanceof NoPlayerHereError)) throw error;
        tried.push(`${where}: ${error.message}`);
        continue;
      }
      const { core } = built;
      const api = coreAPI(core);
      const gov = STAFFING[key]!.levels.map((level) =>
        governments(api).find(
          (g) =>
            g.level === level &&
            (budgetToday(api, g)?.spendingMinor[line] ?? 0) > 0,
        ),
      ).find((g) => g);
      const employers = townOrganizations(api, STAFFING[key]!.employers);
      // Named staff and counted workers alike hold the funded positions.
      // Staff a department takes on meanwhile toward what its line in force
      // pays (the patrol engine's police hiring) are the base line's, not
      // the raise's, and are not counted here.
      const opened = core.date;
      const staff = () =>
        employers.reduce(
          (n, o) =>
            n +
            currentStaff(api, o.id).filter(
              (s) => !hiredOnLineInForceSince(s.jobId, o.id, opened),
            ).length +
            countedJobsOf(core, o.id).filter(
              (j) => !hiredOnLineInForceSince(j.id, o.id, opened),
            ).length,
          0,
        );
      const held = staff();
      if (!gov) {
        tried.push(`${where}: no government carries ${line}`);
        continue;
      }
      const amount = budgetToday(api, gov)!.spendingMinor[line]!;
      if (!employers.length || held < 1) {
        // No such employer with staff in town (a volunteer fire company, a
        // county jail elsewhere): the positions the raise funds stand on the
        // government's own record, and nobody is hired here.
        if (employers.length) {
          tried.push(
            `${where}: ${line} employer has no staff to copy a job from`,
          );
          continue;
        }
        // A raise of at least one position's cost, so a small town's line
        // funds a whole position.
        amendBudget(api, {
          governmentId: gov.id,
          line,
          deltaMinor: Math.max(
            amount,
            reachParameter("publicPositionAnnualMinor"),
          ),
          measureId: `test:${line}:up`,
        });
        advanceCore(core, addDays(makeIsoDate(core.date), 2));
        const row = staffingOf(api, key, gov.organizationId, gov.id);
        expect(
          row?.positions,
          `${where}: ${line} on the record`,
        ).toBeGreaterThan(0);
        expect(
          appliedOn(api, key).some(
            (r) =>
              r.targetId === gov.organizationId && r.what === "staff-funded",
          ),
          `${where}: ${line} applied to the government`,
        ).toBe(true);
        return;
      }
      amendBudget(api, {
        governmentId: gov.id,
        line,
        deltaMinor: amount,
        measureId: `test:${line}:up`,
      });
      // The employer posts its openings the next morning; the jobs engine's
      // weekly matching fills them from whoever is looking. A town where
      // nobody takes one in twelve weeks has no seeker for it: redraw.
      advanceCore(core, addDays(makeIsoDate(core.date), 1 + 7));
      for (let week = 1; week < 12 && staff() <= held; week += 1)
        advanceCore(core, addDays(makeIsoDate(core.date), 7));
      if (staff() <= held) {
        tried.push(`${where}: no seeker took a ${line} opening in 12 weeks`);
        continue;
      }
      const funded = employers.reduce(
        (n, o) => n + Math.round(staffingOf(api, key, o.id, gov.id)!.positions),
        0,
      );
      const up = staff();
      const posted = employers.reduce(
        (n, o) => n + fundedOpenings(api, o.id, key).length,
        0,
      );
      const hired = appliedOn(api, key).filter(
        (r) => r.what === "hired-on-budget-line",
      );
      const detail = `${where}: ${line} ${amount} doubled; ${held} staff, ${funded} funded, ${up} now, ${posted} still posted, hires ${hired.map((r) => `${r.id} (${r.target})`).join(", ")}`;
      expect(funded, detail).toBeGreaterThan(held);
      // Every position the raise funds is held by a new hire or still posted.
      expect(up - held + posted, detail).toBe(funded - held);
      expect(up, detail).toBeGreaterThan(held);
      // Each hire is recorded as the line's reach, named or counted, and is
      // one of the employer's workers now.
      expect(hired.length, detail).toBe(up - held);
      for (const row of hired)
        expect(
          employers.some((o) =>
            row.target === "group"
              ? countedJobsOf(core, o.id).some(
                  (j) => j.personId === row.targetId,
                )
              : currentStaff(api, o.id).some(
                  (s) => s.personId === row.targetId,
                ),
          ),
          `${detail}: ${row.id}`,
        ).toBe(true);
      // Back to the base: the unfilled openings are withdrawn and the
      // line's own hires are let go, each recorded.
      amendBudget(api, {
        governmentId: gov.id,
        line,
        deltaMinor: -amount,
        measureId: `test:${line}:base`,
      });
      advanceCore(core, addDays(makeIsoDate(core.date), 2));
      const down = staff();
      const laidOff = appliedOn(api, key).filter(
        (r) => r.what === "laid-off-budget-cut",
      );
      expect(
        employers.reduce(
          (n, o) => n + fundedOpenings(api, o.id, key).length,
          0,
        ),
        detail,
      ).toBe(0);
      expect(down, detail).toBeLessThan(up);
      expect(laidOff.length, detail).toBe(up - down);
      expect(
        laidOff.filter((l) => hired.some((h) => h.targetId === l.targetId))
          .length,
        `${detail}: laid off ${laidOff.map((r) => r.targetId).join(", ")}`,
      ).toBe(Math.min(hired.length, laidOff.length));
      // Back at its base the line pays for no raise: no hire stays recorded
      // as the raise's (one the base had room for holds a base position).
      expect(
        appliedOn(api, key)
          .filter((r) => r.what === "hired-on-budget-line")
          .map((r) => r.id),
        detail,
      ).toEqual([]);
      return;
    }
    throw new Error(`no drawn place had the pieces: ${tried.join("; ")}`);
  }, 3_600_000);

/**
 * An employer the line pays for that opened with nobody on staff (a school or
 * town office with an empty payroll) has no staff to grow by a ratio, so a
 * raise is the money over a year of the role's pay, as another public
 * employer of its kind in this world pays it, or with none, as another
 * payroll in this world pays the kind's main role. A raise of at least one
 * such year posts an opening the jobs engine fills, recorded as the line's
 * reach, and putting the line back lays that hire off. A place is drawn from
 * all 56 on a seed nobody chose (the same STAFFING_LINE_SEED pins one); a
 * place where every line's employer has staff, or nobody in the world holds
 * the role, is passed over by name.
 */
it("an employer with no paid staff hires for a raised line and lets the hire go when it is put back", () => {
  const tried: string[] = [];
  for (let draw = 0; draw < 16; draw += 1) {
    const place = drawPlace(`${seed}:unstaffed:${draw}`, "staffing-line");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let built: ReturnType<typeof buildBenchWorld>;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      tried.push(`${where}: ${error.message}`);
      continue;
    }
    const { core } = built;
    const api = coreAPI(core);
    const onStaff = (organizationId: string) =>
      currentStaff(api, organizationId).length +
      countedJobsOf(core, organizationId).length;
    const why: string[] = [];
    const passOver = (reason: string) => {
      why.push(reason);
      return null;
    };
    const found = Object.keys(STAFFING)
      .map((key) => {
        const rule = STAFFING[key]!;
        const employers = townOrganizations(api, rule.employers);
        if (!employers.length) return passOver(`${key} has no employer`);
        if (employers.some((o) => onStaff(o.id) > 0))
          return passOver(`${key}'s employer has staff`);
        const template = roleTemplateJob(api, employers[0]!.id, rule.employers);
        if (!template)
          return passOver(`nobody in the world holds ${key}'s role`);
        const gov = rule.levels
          .map((level) =>
            governments(api).find(
              (g) => g.level === level && budgetToday(api, g),
            ),
          )
          .find((g) => g);
        if (!gov) return passOver(`no government carries ${key}`);
        return { key, employers, template, gov };
      })
      .find((x) => x);
    if (!found) {
      tried.push(`${where}: ${why.join(", ")}`);
      continue;
    }
    const { key, employers, template, gov } = found;
    const line = key.slice("budget-line:".length);
    // At least one year of the role's pay for each unstaffed employer.
    const raise = Math.ceil(
      (template.hourlyMinor ?? 0) *
        template.hoursDaily *
        api.parameter("jobsDaysPerYear") *
        employers.length,
    );
    const staff = () => employers.reduce((n, o) => n + onStaff(o.id), 0);
    amendBudget(api, {
      governmentId: gov.id,
      line,
      deltaMinor: raise,
      measureId: `test:${line}:unstaffed-up`,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 1 + 7));
    for (let week = 1; week < 12 && staff() === 0; week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const funded = employers.reduce(
      (n, o) => n + Math.round(staffingOf(api, key, o.id, gov.id)!.positions),
      0,
    );
    const hired = appliedOn(api, key).filter(
      (r) => r.what === "hired-on-budget-line",
    );
    const up = staff();
    const posted = employers.reduce(
      (n, o) => n + fundedOpenings(api, o.id, key).length,
      0,
    );
    const detail = `${where}: ${line} raised ${raise} at ${employers.map((o) => o.id).join(", ")} copying ${template.id} (${template.occupationClassification ?? template.title}); ${funded} funded, ${up} now, ${posted} still posted, hires ${hired.map((r) => `${r.id} (${r.target})`).join(", ")}`;
    // The raise funds positions at an employer that had none, and posts them.
    expect(funded, detail).toBeGreaterThan(0);
    expect(up + posted, detail).toBe(funded);
    if (up === 0) {
      tried.push(`${where}: no seeker took a ${line} opening in 12 weeks`);
      continue;
    }
    // Each hire is recorded as the line's reach and is the employer's worker now.
    expect(hired.length, detail).toBe(up);
    for (const row of hired)
      expect(
        employers.some((o) =>
          row.target === "group"
            ? countedJobsOf(core, o.id).some((j) => j.personId === row.targetId)
            : currentStaff(api, o.id).some((s) => s.personId === row.targetId),
        ),
        `${detail}: ${row.id}`,
      ).toBe(true);
    // Back to the base: the hires are let go, each recorded, and nothing stays posted.
    amendBudget(api, {
      governmentId: gov.id,
      line,
      deltaMinor: -raise,
      measureId: `test:${line}:unstaffed-base`,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 2));
    const laidOff = appliedOn(api, key).filter(
      (r) => r.what === "laid-off-budget-cut",
    );
    expect(staff(), detail).toBe(0);
    expect(
      employers.reduce((n, o) => n + fundedOpenings(api, o.id, key).length, 0),
      detail,
    ).toBe(0);
    expect(
      laidOff.map((r) => r.targetId).sort(),
      `${detail}: laid off ${laidOff.map((r) => r.id).join(", ")}`,
    ).toEqual(hired.map((r) => r.targetId).sort());
    expect(
      appliedOn(api, key)
        .filter((r) => r.what === "hired-on-budget-line")
        .map((r) => r.id),
      detail,
    ).toEqual([]);
    process.stdout.write(
      `UNSTAFFED LINE ${detail}; laid off ${laidOff.map((r) => r.id).join(", ")}; passed over: ${tried.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place had an unstaffed employer: ${tried.join("; ")}`,
  );
}, 3_600_000);

/**
 * The wage a policy question sets: a "yes" on raising the minimum wage writes
 * the new wage as law at the level that passed it, effective the next day, and
 * the wage engine (wage-floor.ts) raises every job under it; a repeal writes
 * the old wage back (pay already raised stays: a repeal lowers the floor, not
 * anyone's pay). The engine reads where each question stands each time it
 * decides, level by level.
 */
import {
  mechanicRow,
  putMechanic,
  reachTable,
  tomorrow,
  type MechanicRow,
} from "./laws-in-force";
import { reachParameter } from "./modules/justice";
import { appliedOn, lawNoLongerApplies } from "./law-reach/applied";
import { enactLaw, lawChain, lawInForce, yesLevels } from "./modules/laws";
import { latestMacroMonth } from "./macro-reads";
import { worldOpeningScale } from "./world-opening-scale";
import type { CoreAPI } from "./types";
import { storedLawRowsOfSeries } from "./modules/laws-reads";

export const FEDERAL_KEY =
  "us-federal-positions:labor-commerce.raise-federal-minimum-wage";
export const RAISE_KEY =
  "us-policy-positions:labor-workforce.raise-minimum-wage";

/** The minimum wage recorded at one level today (null where none is). */
function levelWage(api: CoreAPI, jurisdiction: string): number | null {
  const level = lawInForce(api, "minimum-wage").levels.find(
    (l) => l.jurisdiction === jurisdiction,
  );
  return level?.row?.value ?? null;
}

/** Set the wage at one level from tomorrow, remembering what it was. */
function setLevelWage(
  api: CoreAPI,
  key: string,
  level: { level: string; jurisdiction: string },
  target: number,
  lawId: string,
  effectiveDate: string = tomorrow(api.state.date),
): void {
  const id = `${key}:${level.jurisdiction}`;
  const held = mechanicRow(api, id);
  if (held?.active) return;
  // The wage this level held before: its own row, or, where the level's floor
  // in force here is written under another jurisdiction (a territory's own
  // federal rate, 29 USC 206(a)(3), sits under the territory, not "US"), that
  // level's floor in force, so a repeal writes it back.
  const prior =
    levelWage(api, level.jurisdiction) ??
    lawInForce(api, "minimum-wage").levels.find((l) => l.level === level.level)
      ?.row?.value ??
    null;
  if (prior !== null && prior >= target) return;
  enactLaw(api, {
    jurisdiction: level.jurisdiction,
    level: level.level as Parameters<typeof enactLaw>[1]["level"],
    series: "minimum-wage",
    value: target,
    unit: "minor/hour",
    effectiveDate,
    measureId: lawId,
    citation: `Minimum wage set by ${lawId}`,
  });
  putMechanic(api, {
    id,
    key,
    active: true,
    since: api.state.date,
    facts: {
      jurisdiction: level.jurisdiction,
      level: level.level,
      priorMinor: prior ?? -1,
      targetMinor: target,
      lawId,
    },
  });
}

/** Write the remembered wage back at each level this policy raised. */
function restoreWages(
  api: CoreAPI,
  key: string,
  lawId: string,
  keep: ReadonlySet<string> = new Set(),
): void {
  const rows = reachTable(api, "mechanics").query("byKey", [
    key,
  ]) as unknown as MechanicRow[];
  for (const row of rows) {
    if (!row.active || keep.has(String(row.facts.jurisdiction))) continue;
    const prior = Number(row.facts.priorMinor);
    const level = {
      level: String(row.facts.level),
      jurisdiction: String(row.facts.jurisdiction),
    };
    if (prior > 0)
      enactLaw(api, {
        jurisdiction: level.jurisdiction,
        level: level.level as Parameters<typeof enactLaw>[1]["level"],
        series: "minimum-wage",
        value: prior,
        unit: "minor/hour",
        effectiveDate: tomorrow(api.state.date),
        measureId: lawId,
        citation: `Minimum wage restored by ${lawId}`,
      });
    // A level that had no wage of its own before the raise has none again.
    else endOwnWage(api, level, lawId);
    putMechanic(api, {
      id: row.id,
      key,
      active: false,
      since: api.state.date,
      facts: { ...row.facts, repealedBy: lawId },
    });
  }
}

/**
 * The question no longer stands at a level that has a wage of its own: that
 * wage ends and the next level up governs, the way a state with no minimum
 * wage of its own reads the federal one. Workers keep the pay they have (a
 * lower floor raises no one and cuts no one); a new hire or opening reads the
 * floor in force. Each worker whose floor this was is no longer under it.
 */
function endOwnWage(
  api: CoreAPI,
  level: { level: string; jurisdiction: string },
  lawId: string,
): void {
  const own = lawInForce(api, "minimum-wage").levels.find(
    (l) => l.level === level.level && l.jurisdiction === level.jurisdiction,
  )?.row;
  if (!own || !((own.value ?? 0) > 0)) return;
  enactLaw(api, {
    jurisdiction: level.jurisdiction,
    level: level.level as Parameters<typeof enactLaw>[1]["level"],
    series: "minimum-wage",
    value: 0,
    unit: "minor/hour",
    effectiveDate: tomorrow(api.state.date),
    measureId: lawId,
    citation: `Minimum wage of its own ended by ${lawId}`,
  });
  for (const row of appliedOn(api, "minimum-wage"))
    if (row.lawId === own.id)
      lawNoLongerApplies(api, "minimum-wage", row.targetId);
}

/** Whether a level once said yes to a question and its latest word is no. */
function repealedAt(
  api: CoreAPI,
  jurisdiction: string,
  question: string,
): boolean {
  const rows = [...storedLawRowsOfSeries(api, question, jurisdiction)]
    .filter((r) => r.effectiveDate <= api.state.date)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  return rows.at(-1)?.value === 0 && rows.some((r) => r.value === 1);
}

/** The nation's question: the floor it names is written at the federal level while it stands. */
export function holdFederalWage(
  api: CoreAPI,
  change: { readonly lawId: string },
): void {
  const federal = lawChain(api).levels.find((l) => l.level === "federal");
  if (!federal) return;
  const standing = yesLevels(api, FEDERAL_KEY).length > 0;
  // The opening's answer describes the law in force: the century's sessions set the floor they
  // left (`centuryAmount`), so a yes at the opening is no new raise.
  if (standing && change.lawId.endsWith(":starting")) return;
  if (standing)
    setLevelWage(
      api,
      FEDERAL_KEY,
      federal,
      minimumWageTarget(api, "federal"),
      change.lawId,
    );
  else restoreWages(api, FEDERAL_KEY, change.lawId);
}

/** The states' question: each level that says yes writes its raised wage; the others are restored. */
export function holdRaisedWage(
  api: CoreAPI,
  change: { readonly lawId: string },
): void {
  const yes = yesLevels(api, RAISE_KEY).filter((l) => l.level !== "federal");
  restoreWages(
    api,
    RAISE_KEY,
    change.lawId,
    new Set(yes.map((l) => l.jurisdiction)),
  );
  // A level that answered yes, whose wage the researched law gave it (no
  // raise of this policy's to undo), and answers no now has no wage of its own.
  for (const at of lawChain(api).levels)
    if (
      at.level !== "federal" &&
      !yes.some((l) => l.jurisdiction === at.jurisdiction) &&
      !mechanicRow(api, `${RAISE_KEY}:${at.jurisdiction}`) &&
      repealedAt(api, at.jurisdiction, RAISE_KEY)
    )
      endOwnWage(api, at, change.lawId);
  for (const level of yes) {
    // A state whose researched answer at the opening is yes already has the
    // raised wage it researched (the minimum-wage series): that answer
    // describes the law in force, not a new raise (audit, Maine and South
    // Dakota: a $15 wage took effect the day after the opening with no bill).
    if (level.lawId.endsWith(":starting")) continue;
    // The raise's standard, or where the floor in force already meets it, the
    // next step above that floor: a raise always raises.
    const floor = governingWage(api, level.jurisdiction);
    const step =
      Math.ceil(
        (floor * (1 + reachParameter("minimumWageNextStepShare"))) / 25,
      ) * 25;
    setLevelWage(
      api,
      RAISE_KEY,
      level,
      Math.max(minimumWageTarget(api, "state"), step),
      level.lawId,
    );
  }
}

/**
 * The floor a raise in play writes at a level: a share of the world's own average hourly pay this
 * month (or on its first day, before its economy keeps a month), to the nearest quarter. The
 * share is the relationship research gives; the dollars are the world's (owner, Dec 7, 2026:
 * "No real figures in my game").
 */
export function minimumWageTarget(
  api: CoreAPI,
  level: "federal" | "state",
): number {
  const hourly =
    latestMacroMonth(api)?.hourlyEarnings ??
    worldOpeningScale(api.state.seed, api.state.startedAt).hourlyEarnings;
  const share = reachParameter(
    level === "federal"
      ? "federalMinimumWageTargetShare"
      : "stateMinimumWageTargetShare",
  );
  return Math.round((hourly * share * 100) / 25) * 25;
}

/**
 * The minimum wage that governs at a level today: the highest floor of that
 * level and every level above it in the town's chain (a city's own, its
 * county's, its state's, the federal).
 */
function governingWage(api: CoreAPI, jurisdiction: string): number {
  const levels = lawChain(api).levels;
  const at = levels.findIndex((l) => l.jurisdiction === jurisdiction);
  return Math.max(
    0,
    ...levels
      .slice(0, at < 0 ? levels.length : at + 1)
      .map((l) => levelWage(api, l.jurisdiction) ?? 0),
  );
}

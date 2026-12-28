/**
 * Ordinary crime, courts, jail and prison, firearm laws, civilian oversight
 * and fire service for the town, at both tiers (one model, two tiers). Once a
 * month the crimes the crime engine recorded and the police were told of
 * (its month record for the town) become expected arrests by offense: the
 * share cleared rises with the police hours the town's lines pay (the patrol
 * engine's month row) for each crime reported that month, shared
 * across age bands in proportion to the recorded ages of every person. The
 * cases are filed, decided and served in the justice engine (one case and
 * sentence engine, engine map E13); this engine brings the arrests, posts and
 * returns bail and pays for the days. A case runs the law in force: the juvenile age
 * picks the court, the bail law and the defendant's cash pick who waits in
 * custody, stand-your-ground and the duty to retreat pick which self-defense
 * claims end at charging, and the sentence is jail or prison paid for by the
 * county or state treasury. Firearm laws reach the households that keep a
 * gun (each household's own pull from its place, money, head and the crime it
 * met, firearm-ownership.ts), their compliance costs and permit fees move
 * through the journal, the oversight board costs the city, immigration
 * partnership holds arrested noncitizens for agents, and the police, fire and
 * corrections lines set how much service the departments give.
 *
 * Minor quality-of-life offenses (disorderly conduct, drunkenness, liquor law
 * violations, loitering, vagrancy and drug possession) are six more streams,
 * one per category: police start them, so no victimization stands behind
 * them. Their count is each category's strength times the police hours the
 * town's lines pay (the patrol engine's month row) times the town's own
 * minor-offending weight per resident (its people by age): more police time
 * makes more of these arrests, a cut fewer, and a younger town has more.
 * Every category takes the same ages and case outcomes.
 *
 * Every application is recorded with `lawApplied` where the engine reads
 * the law. Nothing here is rolled: counts come from rates and the person's
 * or group's recorded facts.
 */
import parameters from "./data/public-safety/parameters.json" with { type: "json" };
import { ageOn } from "./modules/health";
import { parameter } from "./parameters";
import { fundBalance, fundGroups } from "./modules/health";
import { fundOf } from "./modules/residents";
import { isNoncitizen } from "./modules/people";
import { citizenShareOf } from "./modules/voting";
import {
  carryPull,
  countedGroupGuns,
  handgunBuyPull,
  householdKeepPull,
  ownLine,
  personCarryPull,
  RISK_TRAIT,
} from "./firearm-ownership";
import { transfer, transferSplit } from "./budgets-treasury";
import { justiceParameter } from "./justice-law";
import {
  countedEvidence,
  countedSentence,
  countedVerdict,
  dangerHeldShare,
  priorArrests,
  type CountedSentence,
} from "./justice-counted";
import { END_CASH_BAIL } from "./justice-pretrial";
import { appliedOn, lawApplied, lawNoLongerApplies } from "./law-reach/applied";
import type { ModuleRow } from "./module-data";
import { daysBetweenText } from "./kernel/dates";
import {
  BUDGETS_MODULE_ID,
  lineWithoutBills,
  budgetsOf,
  governments,
  lineChangedBy,
  type GovernmentRow,
} from "./modules/budgets";
import { LAWS_MODULE_ID, lawChain, lawInForce } from "./modules/laws";
import { engineOpening, sizeIn, WEB_LINKS } from "./outcome-web-model";
import { OUTCOME_WEB_MODULE_ID, placeOutcome } from "./modules/outcome-web";
import {
  CRIME_TYPES,
  latestCrimeMonth,
  type CrimeMonth,
} from "./modules/crime";
import { patrolMonth } from "./patrol-reads";
import { patrolToday } from "./modules/police-patrol";
import {
  countedCases,
  countedCustodyServing,
  courtWaitDays,
  decideCountedCase,
  escrowOf,
  fileCountedCases,
  recordDocket,
  type CountedCaseRow,
  type CountedFacility,
} from "./modules/justice";
import { residentsRuntime } from "./modules/residents";
import {
  authorizedOfficers,
  clearedShare,
  fundedPoliceHours,
} from "./police-clearance";
import { ownedHomes } from "./housing-reads";
import { MORTGAGE_PREFIX } from "./housing-mortgages";
import type { CoreAPI, CoreState, PersonId, Source } from "./types";

export const PUBLIC_SAFETY_MODULE_ID = "core2-public-safety-v1";

const P = "us-policy-positions:justice-public-safety.";
export const OVERSIGHT = `${P}civilian-oversight-of-police`;
export const IMMIGRATION = `${P}partner-with-federal-immigration-enforcement`;
export const CASH_BAIL = END_CASH_BAIL;
export const JUVENILE_AGE = `${P}raise-juvenile-court-age`;
export const CHILD_ACCESS = `${P}child-access-prevention`;
export const CARRY_PERMIT = `${P}permit-to-carry-concealed`;
export const HANDGUN_AGE = `${P}raise-handgun-purchase-age`;
export const STAND_GROUND = `${P}stand-your-ground`;
export const POLICE_LINE = "budget-line:police";
export const FIRE_LINE = "budget-line:fire";
export const CORRECTIONS_LINE = "budget-line:corrections";

interface Row {
  readonly value: number;
}
const PARAMS = parameters.parameters as unknown as Readonly<
  Record<string, Row>
>;
export function safetyParameter(key: string): number {
  const row = PARAMS[key];
  if (!row) throw new Error(`Untagged public-safety parameter: ${key}`);
  return row.value;
}
const BANDS = parameters.ageProfile.bands;
/** The minor-offense categories and each one's arrests per patrol hour at a minor-offending weight of one per resident. */
export const LOW_LEVEL_CATEGORIES = parameters.lowLevelArrests.categories;
/** Each age band's arrest ratio for the minor offenses, aligned with `BANDS`. */
const LOW_LEVEL_RATIOS: readonly number[] =
  parameters.ageProfile.lowLevel.ratios;

/**
 * The researched link a held defendant's conviction stands on (Dobbie,
 * Goldin and Yang 2018): detention raises the chance of conviction by its
 * size. The court reads the link's own row, so the size lives in one place.
 */
const DETENTION_LINK = WEB_LINKS.find(
  (link) => link.key === "pretrial-detention-to-conviction",
)!;

/** The offenses with a victim, each the crime engine's kind of victimization it follows. */
const OFFENSES = [
  { key: "assault", crime: "assault", violent: true },
  { key: "robbery", crime: "robbery", violent: true },
  { key: "burglary", crime: "burglary", violent: false },
  { key: "property", crime: "other-property", violent: false },
] as const;

/**
 * The minor offenses police start themselves: disorderly conduct,
 * drunkenness, liquor law violations, loitering, vagrancy and drug possession.
 * Public safety makes them from the police hours and the town's people.
 */
const LOW_LEVEL = "lowlevel" as const;
type OffenseKey = (typeof OFFENSES)[number]["key"] | typeof LOW_LEVEL;

const table = (api: CoreAPI, name: string) =>
  api.moduleState(PUBLIC_SAFETY_MODULE_ID).table(name);

const sourceOf = (
  api: CoreAPI,
  citation: string,
  estimatedFrom?: string,
): Source => ({
  tag: estimatedFrom ? "ESTIMATED" : "SOURCED",
  citation,
  asOf: api.state.date,
  ...(estimatedFrom ? { estimatedFrom } : {}),
});

// ---- law and budget reads ---------------------------------------------------

/** The statute in force on a question that says yes, else null. */
function lawIdOf(api: CoreAPI, key: string): string | null {
  if (!api.state.modules.has(LAWS_MODULE_ID)) return null;
  const law = lawInForce(api, key);
  return law.value === 1 && law.governing ? law.governing.id : null;
}

/** The government of the first of these levels the world has. */
function govAt(
  api: CoreAPI,
  levels: readonly GovernmentRow["level"][],
): GovernmentRow | null {
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return null;
  const all = governments(api);
  for (const level of levels) {
    const gov = all.find((g) => g.level === level);
    if (gov) return gov;
  }
  return null;
}

interface Service {
  /** The town's lines today against their adopted base year, bounded. */
  readonly ratio: number;
  /** The measure that last changed the line (a bill, an ordinance, an adoption), when one did. */
  readonly lawId: string | null;
}

/**
 * A department's service: the town's own governments' budget lines today
 * against the lines they began the year with (a city's and a county's police
 * lines both police the town), or the state's line where neither the city
 * nor the county has one. The measure that last changed any of them is the
 * statute the service stands on.
 */
function serviceOf(
  api: CoreAPI,
  line: string,
  levels: readonly GovernmentRow["level"][],
): Service {
  const floor = safetyParameter("serviceFloor");
  const ceiling = safetyParameter("serviceCeiling");
  const local = levels
    .filter((l) => l !== "state")
    .map((l) => govAt(api, [l]))
    .filter((g): g is GovernmentRow => g !== null);
  const state = govAt(api, ["state"]);
  const govs = local.length ? local : state ? [state] : [];
  const date = api.state.date;
  const name = line.slice("budget-line:".length);
  let base = 0;
  let now = 0;
  let changed: { measureId: string; date: string } | null = null;
  for (const gov of govs) {
    const budget = budgetsOf(api, gov.id)
      .filter((b) => b.startsOn <= date)
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
    if (!budget) continue;
    // Against the line with no bill passed: a raise a bill carries into the
    // adopted lines moves the service every year it stays in the line.
    base += lineWithoutBills(api, gov, budget.fiscalYear, name);
    now += budget.spendingMinor[name] ?? 0;
    const change = lineChangedBy(api, gov.id, name);
    if (
      change &&
      (!changed ||
        change.date > changed.date ||
        (change.date === changed.date && change.measureId > changed.measureId))
    )
      changed = change;
  }
  const ratio = base > 0 ? Math.min(ceiling, Math.max(floor, now / base)) : 1;
  return { ratio, lawId: changed?.measureId ?? null };
}

// ---- the town's people, both tiers ------------------------------------------

export interface FullPerson {
  readonly id: PersonId;
  readonly householdId: string;
  readonly age: number;
  readonly band: number;
  readonly noncitizen: boolean;
  readonly gunHome: boolean;
  /** The household's pull toward keeping a gun (firearm-ownership.ts). */
  readonly keepPull: number;
  readonly childHome: boolean;
}

export interface GroupCensus {
  readonly index: number;
  readonly id: string;
  /** People 12 and older by age band. */
  readonly band: number[];
  /** Noncitizens by age band. */
  readonly nonCitizen: number[];
  readonly people: number;
  readonly households: number;
  /** Adults aged 21 and older, 18 to 20, and young people, before the gun-home share. */
  readonly adults21: number;
  readonly adults18to20: number;
  readonly childHouseholds: number;
  readonly youth: number;
  readonly youthTeens: number;
  /** What the group's people hold, in minor units. */
  readonly cash: number;
  /** How the group's households hold their homes (counted-groups tenure). */
  readonly tenure: string;
  /** The group's pull toward keeping a gun, the share of its households that do, the crime met per household and its monthly income per adult (firearm-ownership.ts). */
  readonly keepPull: number;
  readonly gunShare: number;
  readonly victimizationsPerHousehold: number;
  readonly monthlyIncomePerAdult: number;
}

export interface Census {
  readonly placeId: string;
  readonly stateKey: string;
  readonly full: FullPerson[];
  readonly groups: GroupCensus[];
  readonly people12: number;
  readonly households: number;
  readonly residents: number;
  readonly bandTotals: number[];
}

const bandOf = (age: number): number => {
  for (let i = 0; i < BANDS.length; i++) if (age < BANDS[i]!.below) return i;
  return BANDS.length - 1;
};

/** The town as the engine reads it each month: its named people and counted groups, by the facts the laws select on. */
export function takeCensus(api: CoreAPI): Census {
  const core = api.state as CoreState;
  const chain = lawChain(api);
  const placeId = chain.townPlaceId;
  const date = core.date;
  const citizenShare = citizenShareOf(
    core.placeMetadata.placeKey as string | undefined,
    chain.stateKey.slice(3),
    core.seed,
  );
  const minAge = safetyParameter("offendingAgeFrom");
  const playerHome = core.playerId
    ? core.people.get(core.playerId)?.householdId
    : undefined;
  const full: FullPerson[] = [];
  const bandTotals = BANDS.map(() => 0);
  let people12 = 0,
    households = 0,
    residents = 0;
  const homes = new Map<string, PersonId[]>();
  for (const id of core.peopleByPlace.get(placeId) ?? []) {
    const p = core.people.get(id);
    if (!p?.alive) continue;
    homes.set(p.householdId, [...(homes.get(p.householdId) ?? []), id]);
  }
  for (const [householdId, ids] of homes) {
    households += 1;
    const ages = ids.map((id) => ageOn(core.people.get(id)!.birthDate, date));
    const childHome = ages.some((a) => a < safetyParameter("childAgeBelow"));
    const keepPull = householdKeepPull(api, householdId);
    const gunHome = keepPull >= ownLine(api, `firearms:${householdId}`);
    ids.forEach((id, i) => {
      residents += 1;
      const age = ages[i]!;
      if (age < minAge) return;
      people12 += 1;
      const band = bandOf(age);
      bandTotals[band]! += 1;
      // The player's own household is not scripted into the case flow.
      if (householdId === playerHome) return;
      full.push({
        id,
        householdId,
        age,
        band,
        noncitizen: isNoncitizen(core.seed, id, citizenShare),
        gunHome,
        keepPull,
        childHome,
      });
    });
  }
  // Counted groups: each member's packed age, weighted by their household.
  const groups = new Map<number, GroupCensus>();
  const guns = countedGroupGuns(api, placeId);
  const rt = residentsRuntime(core);
  if (rt) {
    const store = rt.store;
    for (const h of store.liveHouseholds()) {
      if (h.placeId !== placeId) continue;
      const weight = store.weightOf(h);
      const members = store.countedMembers(h);
      if (!members.length) continue;
      let g = groups.get(h.group);
      if (!g) {
        g = {
          index: h.group,
          id: store.groups[h.group]!.id,
          band: BANDS.map(() => 0),
          nonCitizen: BANDS.map(() => 0),
          people: 0,
          households: 0,
          adults21: 0,
          adults18to20: 0,
          childHouseholds: 0,
          youth: 0,
          youthTeens: 0,
          cash: 0,
          tenure: store.groups[h.group]!.tenure,
          keepPull: guns.get(store.groups[h.group]!.id)?.keepPull ?? 0,
          gunShare: guns.get(store.groups[h.group]!.id)?.share ?? 0,
          victimizationsPerHousehold:
            guns.get(store.groups[h.group]!.id)?.victimizationsPerHousehold ??
            0,
          monthlyIncomePerAdult:
            guns.get(store.groups[h.group]!.id)?.monthlyIncomePerAdult ?? 0,
        };
        groups.set(h.group, g);
      }
      const ages = members.map((m) => ageOn(store.born[m]!, date));
      const child = ages.some((a) => a < safetyParameter("childAgeBelow"));
      (g as { households: number }).households += weight;
      (g as { cash: number }).cash += rt.funded
        ? 0
        : members.reduce((n, m) => n + (store.liquid[m] ?? 0), 0) * weight;
      if (child) (g as { childHouseholds: number }).childHouseholds += weight;
      members.forEach((m, i) => {
        const age = ages[i]!;
        const w = weight;
        (g as { people: number }).people += w;
        residents += w;
        if (age >= safetyParameter("youthDeathAgeFrom") && age < 20)
          (g as { youth: number }).youth += w;
        if (age >= safetyParameter("youthSuicideAgeFrom") && age < 20)
          (g as { youthTeens: number }).youthTeens += w;
        if (age >= safetyParameter("permitAge"))
          (g as { adults21: number }).adults21 += w;
        else if (age >= parameter("votingAge"))
          (g as { adults18to20: number }).adults18to20 += w;
        if (age < minAge) return;
        const band = bandOf(age);
        g!.band[band]! += w;
        people12 += w;
        bandTotals[band]! += w;
        if (isNoncitizen(core.seed, store.ids[m]!, citizenShare))
          g!.nonCitizen[band]! += w;
      });
      households += weight;
    }
  }
  if (rt?.funded)
    for (const g of groups.values())
      (g as { cash: number }).cash = fundBalance(api, rt, g.index);
  return {
    placeId,
    stateKey: chain.stateKey,
    full,
    groups: [...groups.values()],
    people12,
    households,
    residents,
    bandTotals,
  };
}

// ---- money ------------------------------------------------------------------

/** The outside account (main) public money buys from: the town's, else any. */
function outsideOf(api: CoreAPI): string | null {
  const town = lawChain(api).townPlaceId;
  const org = [...api.state.organizations.values()]
    .filter((o) => o.outsideFlow !== undefined)
    .sort(
      (a, b) =>
        Number(b.placeId === town) - Number(a.placeId === town) ||
        a.id.localeCompare(b.id),
    )[0];
  return org ? api.accounts().main(org.id) : null;
}

interface Levy {
  readonly id: string;
  readonly to: string;
  readonly reason: string;
  readonly source: Source;
  readonly groups: ReadonlyMap<number, number>;
  readonly people: ReadonlyMap<PersonId, number>;
}

/** Charge counted groups and full people what they owe, as much as they hold; returns what each paid. */
function levy(
  api: CoreAPI,
  input: Levy,
): {
  groups: Map<number, number>;
  people: Map<PersonId, number>;
} {
  const core = api.state as CoreState;
  const paid = {
    groups: new Map<number, number>(),
    people: new Map<PersonId, number>(),
  };
  const rt = residentsRuntime(core);
  if (rt && input.groups.size) {
    fundGroups(api, rt);
    const lines: { accountId: string; deltaMinor: number }[] = [];
    let total = 0;
    for (const [group, want] of input.groups) {
      const pay = Math.min(Math.round(want), fundBalance(api, rt, group));
      if (pay <= 0) continue;
      lines.push({ accountId: fundOf(api, rt, group), deltaMinor: -pay });
      paid.groups.set(group, pay);
      total += pay;
    }
    if (total > 0) {
      lines.push({ accountId: input.to, deltaMinor: total });
      transferSplit(core, api, {
        id: input.id,
        lines,
        reasonKey: input.reason,
        source: input.source,
      });
    }
  }
  const accounts = api.accounts();
  for (const [personId, want] of input.people) {
    if (want < 1 || !core.people.has(personId)) continue;
    const receipt = accounts.transfer({
      id: `${input.id}:${personId}`,
      from: accounts.main(personId),
      to: input.to,
      amountMinor: Math.round(want),
      reasonKey: input.reason,
      source: input.source,
      partial: true,
    });
    if (receipt.paidMinor > 0) paid.people.set(personId, receipt.paidMinor);
  }
  return paid;
}

/** A treasury pays outside vendors; returns what it paid. */
function treasuryPays(
  api: CoreAPI,
  gov: GovernmentRow | null,
  id: string,
  reason: string,
  amountMinor: number,
  source: Source,
): number {
  const outside = outsideOf(api);
  const amount = Math.round(amountMinor);
  if (!gov || !outside || amount < 1) return 0;
  const accounts = api.accounts();
  return transfer(api.state as CoreState, api, {
    id,
    from: accounts.main(gov.organizationId),
    to: outside,
    amountMinor: amount,
    reasonKey: reason,
    source,
    partial: true,
  }).paidMinor;
}

/**
 * The treasury that pays what a law moves, recorded on the law's key: the
 * county (else the city or state) is charged the added cost of cases a law
 * sends to juvenile court, spared the days it keeps people out of jail, and
 * so on, as the counted groups the money is for are. Paid out is negative.
 */
function treasuryApplied(
  api: CoreAPI,
  key: string,
  lawId: string,
  what: string,
  amountMinor: number,
): void {
  const gov = govAt(api, ["county", "city", "state"]);
  if (!gov || Math.abs(amountMinor) < 1) return;
  lawApplied(api, {
    key,
    lawId,
    targetId: gov.id,
    target: "government",
    engine: PUBLIC_SAFETY_MODULE_ID,
    what,
    amountMinor,
  });
}

// ---- records ----------------------------------------------------------------

/** A counted case as public safety builds it, before the justice engine files it. */
type CaseRow = Omit<
  CountedCaseRow,
  "kind" | "defendantId" | "prosecutorOfficeId" | "status" | "sentenceId"
> & {
  readonly offense: OffenseKey;
};

export interface SafetyMonth {
  readonly id: string;
  readonly month: string;
  /** The town and day the month stands for (the outcome web reads engine rows by place). */
  readonly placeId: string;
  readonly date: string;
  /** Officers per 1,000 residents: the people the town's police line employs (the patrol engine's row). */
  readonly officersPer1000: number;
  readonly arrests: number;
  /**
   * The police hours the town's police are paid for this month (the patrol
   * engine's month row: its staff's hours, limited by what the lines in force
   * pay), its row id, and those hours per crime reported to police this
   * month: what the clearance of each reported crime stands on.
   */
  readonly patrolHours: number;
  readonly patrolRecordId: string;
  readonly hoursPerReport: number;
  /** The minor-offense arrests among them, and the rate they were made at (arrests per 1,000 residents a year). */
  readonly lowLevelArrests: number;
  readonly lowLevelRatePer1000: number;
  readonly juvenileCases: number;
  readonly detained: number;
  readonly convicted: number;
  readonly incarcerated: number;
  readonly jailDays: number;
  readonly detainerHolds: number;
  readonly policeService: number;
  readonly correctionsService: number;
  readonly fireService: number;
  readonly fireIncidents: number;
  readonly youthFirearmDeathsExpected: number;
  readonly youthFirearmSuicidesExpected: number;
  readonly pretrialDetainedPer100k: number;
}

const monthOf = (date: string) => date.slice(0, 7);
function addMonths(month: string, n: number): string {
  const total =
    Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

interface Carry {
  readonly id: string;
  readonly arrest: Readonly<Record<string, number>>;
  readonly permit: number;
  readonly buy: number;
  /** A young adult whose handgun pull reached their line: bought, or refused under an age limit. */
  readonly bought?: boolean;
  readonly fire: number;
  readonly storage: boolean;
  readonly holder: boolean;
}

const carryOf = (api: CoreAPI, id: string): Carry =>
  (table(api, "carry").get(id) as unknown as Carry | undefined) ?? {
    id,
    arrest: {},
    permit: 0,
    buy: 0,
    fire: 0,
    storage: false,
    holder: false,
  };

// ---- the month --------------------------------------------------------------

interface Tally {
  arrests: number;
  patrolHours: number;
  patrolRecordId: string;
  hoursPerReport: number;
  /** Of those, the minor offenses (each category's strength times the police hours and the town's minor-offending weight). */
  lowLevelArrests: number;
  /** The rate they were made at, arrests per 1,000 residents a year, and the web month it stood on. */
  lowLevelRatePer1000: number;
  juvenileCases: number;
  detained: number;
  convicted: number;
  incarcerated: number;
  jailDays: number;
  detainerHolds: number;
}

/** The full residents' share of the town, as one unnamed group for the case flow. */
function namedResidents(api: CoreAPI, census: Census): GroupCensus {
  const core = api.state as CoreState;
  const band = BANDS.map((_, b) =>
    Math.max(
      0,
      census.bandTotals[b]! - census.groups.reduce((n, g) => n + g.band[b]!, 0),
    ),
  );
  const nonCitizen = BANDS.map(() => 0);
  let cash = 0;
  for (const p of census.full) {
    if (p.noncitizen) nonCitizen[p.band]! += 1;
    cash += core.people.get(p.id)?.liquidMinor ?? 0;
  }
  const people = band.reduce((n, v) => n + v, 0);
  return {
    index: -1,
    id: "named-residents",
    band,
    nonCitizen: nonCitizen.map((v, b) => Math.min(v, band[b]!)),
    people,
    households: 0,
    adults21: 0,
    adults18to20: 0,
    childHouseholds: 0,
    youth: 0,
    youthTeens: 0,
    cash,
    tenure: "none",
    // No gun rule reads this case-flow group: its people are the full ones.
    keepPull: 0,
    gunShare: 0,
    victimizationsPerHousehold: 0,
    monthlyIncomePerAdult: 0,
  };
}

/** One month of the town's public safety, run on the sixth. */
export function runSafetyMonth(api: CoreAPI): void {
  const core = api.state as CoreState;
  if (!core.modules.has(LAWS_MODULE_ID)) return;
  const month = monthOf(core.date);
  if (table(api, "months").get(`safety:${month}`)) return;
  const census = takeCensus(api);
  if (!census.people12) return;
  const police = serviceOf(api, POLICE_LINE, ["city", "county", "state"]);
  const fire = serviceOf(api, FIRE_LINE, ["city", "county", "state"]);
  const corrections = serviceOf(api, CORRECTIONS_LINE, [
    "county",
    "city",
    "state",
  ]);
  const tally: Tally = {
    arrests: 0,
    patrolHours: 0,
    patrolRecordId: "",
    hoursPerReport: 0,
    lowLevelArrests: 0,
    lowLevelRatePer1000: 0,
    juvenileCases: 0,
    detained: 0,
    convicted: 0,
    incarcerated: 0,
    jailDays: 0,
    detainerHolds: 0,
  };
  resolveDue(api, month, tally);
  // The court's docket after this month's decisions sets the wait each case
  // filed this month faces (src/core2/modules/justice.ts recordDocket).
  recordDocket(api, month, census.residents);
  arrest(api, census, month, tally);
  serveTerms(api, month, corrections, tally);
  firearms(api, census);
  oversight(api, census);
  const fireIncidents = fireService(api, census, fire);
  const youth = youthHarm(api, census);
  policeApplied(api, census, police);
  retireGoneGroups(api, census);
  const open = countedCases(api, "charged").reduce((n, c) => n + c.detained, 0);
  table(api, "months").put({
    id: `safety:${month}`,
    month,
    placeId: census.placeId,
    date: core.date,
    officersPer1000: officersPer1000(
      api,
      census.placeId,
      census.residents,
      month,
    ),
    ...tally,
    policeService: police.ratio,
    correctionsService: corrections.ratio,
    fireService: fire.ratio,
    fireIncidents,
    youthFirearmDeathsExpected: youth.deaths,
    youthFirearmSuicidesExpected: youth.suicides,
    pretrialDetainedPer100k: census.residents
      ? (open / census.residents) * 100000
      : 0,
  } satisfies SafetyMonth as unknown as ModuleRow);
}

/** The world's own officers per 1,000 residents: the officers the town's police lines pay for (the patrol engine's month row, or today's police where none stands yet). */
function officersPer1000(
  api: CoreAPI,
  placeId: string,
  residents: number,
  month: string,
): number {
  if (residents <= 0) return 0;
  const patrol = patrolMonth(api, placeId, month) ?? patrolToday(api, placeId);
  return (authorizedOfficers(patrol) * 1000) / residents;
}

/**
 * The opening month's row: the town's police stand at the officers its own
 * police line employs, and the minor arrests run at the rate those officers'
 * hours make over the town's people (lowLevelStreams), though none has been
 * made yet. The hours are the line's officers at the staff's own hours a
 * head, as officersPer1000 reads the line and not the staff: a department
 * still hiring up to its line in a world's opening months is not read as
 * police too few to arrest anyone. The outcome web reads this as the level
 * every later change is measured from.
 */
export function openingSafetyMonth(api: CoreAPI): void {
  if (!api.state.modules.has(LAWS_MODULE_ID)) return;
  const chain = lawChain(api);
  const census = takeCensus(api);
  const month = monthOf(api.state.date);
  recordDocket(api, month, census.residents);
  const patrol =
    patrolMonth(api, chain.townPlaceId, month) ??
    patrolToday(api, chain.townPlaceId);
  const staff = patrol?.staff ?? 0;
  const opening: Tally = {
    arrests: 0,
    patrolHours:
      staff > 0
        ? (fundedPoliceHours(patrol) * authorizedOfficers(patrol)) / staff
        : 0,
    patrolRecordId: patrol?.id ?? "",
    hoursPerReport: 0,
    lowLevelArrests: 0,
    lowLevelRatePer1000: 0,
    juvenileCases: 0,
    detained: 0,
    convicted: 0,
    incarcerated: 0,
    jailDays: 0,
    detainerHolds: 0,
  };
  if (census.people12) lowLevelStreams(api, census, month, opening);
  table(api, "months").put({
    id: `safety:opening`,
    month: monthOf(api.state.date),
    placeId: chain.townPlaceId,
    date: api.state.date,
    officersPer1000: officersPer1000(
      api,
      chain.townPlaceId,
      census.residents,
      monthOf(api.state.date),
    ),
    arrests: 0,
    patrolHours: 0,
    patrolRecordId: "",
    hoursPerReport: 0,
    lowLevelArrests: 0,
    lowLevelRatePer1000: opening.lowLevelRatePer1000,
    juvenileCases: 0,
    detained: 0,
    convicted: 0,
    incarcerated: 0,
    jailDays: 0,
    detainerHolds: 0,
    policeService: 1,
    correctionsService: 1,
    fireService: 1,
    fireIncidents: 0,
    youthFirearmDeathsExpected: 0,
    youthFirearmSuicidesExpected: 0,
    pretrialDetainedPer100k: 0,
  } satisfies SafetyMonth as unknown as ModuleRow);
}

export { clearedShare };

/** The age at which adult court begins: raised where the juvenile age law is in force. */
function adultCourtAge(api: CoreAPI): { age: number; lawId: string | null } {
  const lawId = lawIdOf(api, JUVENILE_AGE);
  return {
    age: lawId
      ? safetyParameter("juvenileAgeRaised")
      : safetyParameter("juvenileAgeDefault"),
    lawId,
  };
}

/** One kind of offense this month: how many arrests are expected and how the age bands share them. */
interface Stream {
  readonly key: OffenseKey;
  /** Which minor-offense category the stream is (only the minor offenses have one). */
  readonly category?: string;
  readonly violent: boolean;
  readonly expected: number;
  /** Each age band's arrest ratio and the weight of the town's people under it. */
  readonly ratios: readonly number[];
  readonly weight: number;
  /** What the count was read from, kept on each case (only the minor offenses read the web). */
  readonly read?: {
    readonly patrolRecordId: string;
    readonly officers: number;
  };
  /** The crime engine's month record an offense with a victim followed. */
  readonly crimeRecordId?: string;
}

/**
 * The minor offenses this month, one stream per category. Police start these
 * arrests, so there is no victimization to clear: each category's count is
 * its strength times the police hours the town's lines paid this month (the
 * patrol engine's row) times the town's minor-offending weight per resident
 * (each age band's ratio times the people in it, both tiers). A raised line
 * that hires officers makes more of these arrests, a cut fewer, and a younger
 * town has more; no published rate is read.
 */
function lowLevelStreams(
  api: CoreAPI,
  census: Census,
  month: string,
  tally: Tally,
): Stream[] {
  const weight = LOW_LEVEL_RATIOS.reduce(
    (n, ratio, i) => n + ratio * census.bandTotals[i]!,
    0,
  );
  if (weight <= 0 || census.residents <= 0 || tally.patrolHours <= 0) {
    tally.lowLevelRatePer1000 = 0;
    return [];
  }
  const perResident = weight / census.residents;
  const read = {
    patrolRecordId: tally.patrolRecordId,
    officers: officersPer1000(api, census.placeId, census.residents, month),
  };
  const streams = LOW_LEVEL_CATEGORIES.map((c) => ({
    key: LOW_LEVEL,
    category: c.key,
    violent: false,
    expected: c.perPatrolHour * tally.patrolHours * perResident,
    ratios: LOW_LEVEL_RATIOS,
    weight,
    read,
  }));
  const all = streams.reduce((n, st) => n + st.expected, 0);
  tally.lowLevelRatePer1000 =
    (all * safetyParameter("monthsPerYear") * 1000) / census.residents;
  return streams;
}

/** The crime engine's record of the town's month, when it has made one. */
function crimeMonthOf(
  api: CoreAPI,
  placeId: string,
  month: string,
): CrimeMonth | undefined {
  const row = latestCrimeMonth(api, placeId);
  return row?.month === month ? row : undefined;
}

/** New arrests this month by offense, shared out by age and then run through charging and bail. */
function arrest(
  api: CoreAPI,
  census: Census,
  month: string,
  tally: Tally,
): void {
  const court = adultCourtAge(api);
  const syg = lawIdOf(api, STAND_GROUND);
  const bailLaw = lawIdOf(api, CASH_BAIL);
  const immigration = lawIdOf(api, IMMIGRATION);
  // Weight: the age band's arrest ratio times the people in it, both tiers.
  const weightTotal = BANDS.reduce(
    (n, b, i) => n + b.ratio * census.bandTotals[i]!,
    0,
  );
  if (weightTotal <= 0) return;
  // stopgapId: SG-LAW-justice-named-offender-acts
  api.stopgap("SG-LAW-justice-named-offender-acts");
  // Named residents' share of the arrests is folded into an unnamed batch:
  // no named person is charged from a band share.
  const pool: Census = {
    ...census,
    groups: [...census.groups, namedResidents(api, census)],
  };
  const cases: CaseRow[] = [];
  const countedHolds = new Map<number, number>();
  // Each stream is one kind of offense: its expected arrests this month and
  // the age profile that shares them out.
  const streams: Stream[] = [];
  // The crimes the crime engine recorded this month and the police were told
  // of; a month it has not recorded (no web month for the town) brings none.
  const crimes = crimeMonthOf(api, census.placeId, month);
  // The police time the lines paid this month (the patrol engine's row, on
  // the 5th), spread over every crime reported to police: a place with no
  // police hours clears nothing.
  const patrol = patrolMonth(api, census.placeId, month);
  const reports = crimes
    ? CRIME_TYPES.reduce((n, type) => n + crimes.types[type].reported, 0)
    : 0;
  tally.patrolHours = fundedPoliceHours(patrol);
  tally.patrolRecordId = patrol?.id ?? "";
  tally.hoursPerReport = reports ? tally.patrolHours / reports : 0;
  if (crimes)
    for (const offense of OFFENSES)
      streams.push({
        key: offense.key,
        violent: offense.violent,
        expected:
          crimes.types[offense.crime].reported *
          clearedShare(offense.key, tally.hoursPerReport),
        ratios: BANDS.map((b) => b.ratio),
        weight: weightTotal,
        crimeRecordId: crimes.id,
      });
  streams.push(...lowLevelStreams(api, census, month, tally));
  for (const {
    key,
    category,
    violent,
    expected,
    ratios,
    weight,
    read,
    crimeRecordId,
  } of streams) {
    if (expected <= 0) continue;
    // Counted groups and the named residents' unnamed share, by band weights.
    const byBand = new Map<
      number,
      {
        groups: Record<string, number>;
        count: number;
        nonCitizens: number;
        ix: number[];
      }
    >();
    for (const group of pool.groups)
      for (let b = 0; b < BANDS.length; b++) {
        const n = group.band[b]!;
        if (n <= 0) continue;
        const share = (expected * ratios[b]! * n) / weight;
        if (share <= 0) continue;
        const row = byBand.get(b) ?? {
          groups: {},
          count: 0,
          nonCitizens: 0,
          ix: [],
        };
        row.groups[group.id] = (row.groups[group.id] ?? 0) + share;
        row.count += share;
        row.nonCitizens += share * (group.nonCitizen[b]! / n);
        if (immigration)
          countedHolds.set(
            group.index,
            (countedHolds.get(group.index) ?? 0) +
              share * (group.nonCitizen[b]! / n),
          );
        byBand.set(b, row);
      }
    for (const [band, row] of byBand) {
      const adult = BANDS[band]!.from >= court.age;
      cases.push(
        batchCase(api, pool, {
          offense: key,
          category,
          violent,
          read,
          crimeRecordId,
          band,
          month,
          court: adult ? "adult" : "juvenile",
          count: row.count,
          groups: row.groups,
          noncitizens: row.nonCitizens,
          syg,
          bailLaw,
          juvenileLaw: court.lawId,
          evidence: countedEvidence(key, tally.hoursPerReport),
        }),
      );
    }
  }
  const filed = cases.map((posted) => postBail(api, pool, posted));
  fileCountedCases(api, filed);
  for (const c of filed) {
    tally.arrests += c.count;
    if (c.offense === LOW_LEVEL) tally.lowLevelArrests += c.count;
    if (c.court === "juvenile") tally.juvenileCases += c.count;
    tally.detained += c.detained;
  }
  if (immigration) detainers(api, pool, immigration, countedHolds, tally);
  // The county pays what each adult case costs at filing.
  courtCosts(api, cases);
}

/** Months from filing to disposition: the court docket's wait, the one the person path reads. */
const dueMonths = (api: CoreAPI) =>
  Math.max(
    1,
    Math.round(courtWaitDays(api).days / safetyParameter("daysPerMonth")),
  );

/** The middle age of a band, for reading a record by age. */
const bandAge = (band: number) =>
  (BANDS[band]!.from + Math.min(BANDS[band]!.below, BANDS[band]!.from + 30)) /
  2;

/**
 * What one case costs the treasuries: the court's own cost per case, and the
 * jail, prison or placement days its convictions serve, by the case's own
 * evidence, the defendants' money and record and the state's range.
 */
function caseCost(
  api: CoreAPI,
  offense: OffenseKey,
  court: "adult" | "juvenile",
  evidence: number,
  cash: number,
  band: number,
): number {
  const verdict = countedVerdict(api, evidence, cash);
  const sentence = countedSentence(
    api,
    lawChain(api).stateKey,
    offense,
    priorArrests(api.state, bandAge(band)),
    verdict.share,
  );
  const marginal = safetyParameter("marginalCostShare");
  if (court === "juvenile")
    return (
      safetyParameter("juvenileCourtCostPerCaseMinor") +
      verdict.share *
        sentence.incarcerated *
        placementDays(sentence) *
        safetyParameter("juvenilePerDiemMinor") *
        marginal
    );
  return (
    safetyParameter("courtCostPerCaseMinor") +
    verdict.share *
      sentence.incarcerated *
      ((1 - sentence.prison) *
        sentence.jailDays *
        safetyParameter("jailPerDiemMinor") +
        sentence.prison *
          sentence.prisonDays *
          safetyParameter("prisonPerDiemMinor")) *
      marginal
  );
}

/** A juvenile placement's days: the term the court would set, wherever an adult would serve it. */
const placementDays = (sentence: CountedSentence) =>
  (1 - sentence.prison) * sentence.jailDays +
  sentence.prison * sentence.prisonDays;

/** The share of a group's defendants who cannot post bail: a sliding scale on what its people hold against the bail. */
function unableToPost(api: CoreAPI, group: GroupCensus): number {
  if (group.people <= 0) return 1;
  const bail = justiceParameter(api, "pretrialBailMinor");
  const perPerson =
    (group.cash / group.people) * safetyParameter("liquidMedianToMean");
  return Math.min(1, Math.max(0, 1 - perPerson / bail));
}

/**
 * Counted defendants who post bail pay it as a full person does: where cash
 * bail is in force, each group's share that can post moves the bail from the
 * group's fund into the prosecuting county's court escrow, as much as the
 * fund holds, and it is held there until the case closes.
 */
function postBail(api: CoreAPI, census: Census, c: CaseRow): CaseRow {
  if (c.court !== "adult" || c.bailLawId || c.count <= 0) return c;
  const gov = govAt(api, ["county", "state"]);
  const core = api.state as CoreState;
  if (
    !gov ||
    !core.cashJournal.accounts.has(`cash:${gov.organizationId}:residual`)
  )
    return c;
  const bail = justiceParameter(api, "pretrialBailMinor");
  const byId = new Map(census.groups.map((g) => [g.id, g]));
  const scale = c.count / Object.values(c.groups).reduce((n, v) => n + v, 0);
  const wants = new Map<number, number>();
  for (const [gid, n] of Object.entries(c.groups)) {
    const g = byId.get(gid);
    // The named residents' unnamed share has no fund of its own.
    if (!g || g.index < 0) continue;
    const posting = n * scale * (1 - unableToPost(api, g));
    if (posting > 0) wants.set(g.index, posting * bail);
  }
  if (!wants.size) return c;
  const paid = levy(api, {
    id: `public-safety:bail:${c.id}`,
    to: escrowOf(api, gov.organizationId),
    reason: "public-safety:bail",
    source: sourceOf(
      api,
      "Bail is held by the court apart from the government's own funds until the case is heard; a counted group posts it for the share of its defendants who can.",
    ),
    groups: wants,
    people: new Map(),
  });
  if (!paid.groups.size) return c;
  return {
    ...c,
    bailHeld: Object.fromEntries(
      [...paid.groups].map(([group, minor]) => [String(group), minor]),
    ),
    bailTreasuryId: gov.organizationId,
  };
}

/** The case is closed: the court escrow hands each group's bail back to its fund. */
function returnCountedBail(api: CoreAPI, c: CountedCaseRow): void {
  const held = Object.entries(c.bailHeld ?? {}).filter(([, m]) => m > 0);
  const core = api.state as CoreState;
  const rt = residentsRuntime(core);
  if (!held.length || !c.bailTreasuryId || !rt) return;
  const total = held.reduce((n, [, m]) => n + m, 0);
  transferSplit(core, api, {
    id: `public-safety:bail-return:${c.id}`,
    lines: [
      { accountId: escrowOf(api, c.bailTreasuryId), deltaMinor: -total },
      ...held.map(([group, minor]) => ({
        accountId: fundOf(api, rt, Number(group)),
        deltaMinor: minor,
      })),
    ],
    reasonKey: "public-safety:bail-return",
    source: sourceOf(
      api,
      "The court returns posted bail when the case is heard, whatever the verdict.",
    ),
  });
}

function batchCase(
  api: CoreAPI,
  census: Census,
  input: {
    offense: OffenseKey;
    category?: string;
    violent: boolean;
    read?: Stream["read"];
    crimeRecordId?: string;
    band: number;
    month: string;
    court: "adult" | "juvenile";
    count: number;
    groups: Record<string, number>;
    noncitizens: number;
    syg: string | null;
    bailLaw: string | null;
    juvenileLaw: string | null;
    evidence: number;
  },
): CaseRow {
  const id = `case:${input.month}:${input.offense}${input.category ? `:${input.category}` : ""}:${input.court}:${input.band}`;
  let detained = 0;
  // Who money bail would hold, whatever the law: the detention the offense's
  // base conviction share stands at (see resolveDue).
  let heldOnMoney = 0;
  const byId = new Map(census.groups.map((g) => [g.id, g]));
  // What the defendants hold each: their groups' cash per person.
  const cashPerDefendant =
    input.count > 0
      ? Object.entries(input.groups).reduce((n, [gid, k]) => {
          const g = byId.get(gid);
          return n + (g && g.people > 0 ? (k * g.cash) / g.people : 0);
        }, 0) / input.count
      : 0;
  if (input.court === "adult") {
    // Where money bail has ended, a court holds a violent defendant for
    // danger by their record: the band's share with a felony on it.
    const dangerous = input.violent
      ? dangerHeldShare(api.state, bandAge(input.band))
      : 0;
    let avoided = 0;
    for (const [gid, n] of Object.entries(input.groups)) {
      const g = byId.get(gid)!;
      const cash = unableToPost(api, g);
      heldOnMoney += n * cash;
      detained += n * (input.bailLaw ? dangerous : cash);
      avoided += n * Math.max(0, cash - (input.bailLaw ? dangerous : cash));
    }
    if (input.bailLaw && avoided > 0) {
      const days = dueMonths(api) * safetyParameter("daysPerMonth");
      const perDiem =
        safetyParameter("jailPerDiemMinor") *
        safetyParameter("marginalCostShare");
      let spared = 0;
      for (const [gid, n] of Object.entries(input.groups)) {
        const g = byId.get(gid)!;
        const cash = unableToPost(api, g);
        const amountMinor = -(
          n *
          Math.max(0, cash - dangerous) *
          days *
          perDiem
        );
        spared += amountMinor;
        lawApplied(api, {
          key: CASH_BAIL,
          lawId: input.bailLaw,
          targetId: gid,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "released-without-bail",
          count: Math.max(1, Math.round(n * cash)),
          amountMinor,
        });
      }
      // The county that would have paid those jail days is spared them.
      treasuryApplied(
        api,
        CASH_BAIL,
        input.bailLaw,
        "jail-days-avoided",
        -spared,
      );
    }
  }
  if (input.court === "juvenile" && input.juvenileLaw) {
    // Young adults whose cases the raised age sends to juvenile court.
    let added = 0;
    for (const [gid, n] of Object.entries(input.groups)) {
      if (BANDS[input.band]!.from < safetyParameter("juvenileAgeDefault"))
        break;
      const amountMinor =
        n *
        (caseCost(
          api,
          input.offense,
          "juvenile",
          input.evidence,
          cashPerDefendant,
          input.band,
        ) -
          caseCost(
            api,
            input.offense,
            "adult",
            input.evidence,
            cashPerDefendant,
            input.band,
          ));
      added += amountMinor;
      lawApplied(api, {
        key: JUVENILE_AGE,
        lawId: input.juvenileLaw,
        targetId: gid,
        target: "group",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "case-in-juvenile-court",
        count: Math.max(1, Math.round(n)),
        amountMinor,
      });
    }
    // The county pays the added cost of those cases.
    treasuryApplied(
      api,
      JUVENILE_AGE,
      input.juvenileLaw,
      "juvenile-court-cost",
      -added,
    );
  }
  // Self-defense claims end at charging: all of them where there is no duty
  // to retreat, and the ones with no safe retreat where there is one.
  let count = input.count;
  if (input.court === "adult" && input.offense === "assault") {
    api.stopgap("SG-JUSTICE-self-defense-shares");
    const claims = input.count * safetyParameter("forceClaimShare");
    const retreat = safetyParameter("retreatPossibleShare");
    const dismissed = claims * (input.syg ? 1 : 1 - retreat);
    const saved = claims * retreat;
    count = input.count - dismissed;
    detained *= input.count > 0 ? count / input.count : 1;
    heldOnMoney *= input.count > 0 ? count / input.count : 1;
    if (input.syg) {
      let spared = 0;
      for (const [gid, n] of Object.entries(input.groups)) {
        const amountMinor =
          -(saved * (n / input.count)) *
          caseCost(
            api,
            input.offense,
            "adult",
            input.evidence,
            cashPerDefendant,
            input.band,
          );
        spared += amountMinor;
        lawApplied(api, {
          key: STAND_GROUND,
          lawId: input.syg,
          targetId: gid,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "force-claim-dismissed",
          count: Math.max(
            1,
            Math.round(n * safetyParameter("forceClaimShare") * retreat),
          ),
          amountMinor,
        });
      }
      // The county is spared the cost of the cases that end at charging.
      treasuryApplied(api, STAND_GROUND, input.syg, "cases-dismissed", -spared);
    }
  }
  return {
    id,
    month: input.month,
    offense: input.offense,
    ...(input.category ? { category: input.category } : {}),
    court: input.court,
    band: input.band,
    count,
    groups: input.groups,
    detained,
    heldOnMoney,
    noncitizens: input.noncitizens,
    bailLawId: input.bailLaw ?? "",
    ...(input.read
      ? {
          patrolRecordId: input.read.patrolRecordId,
          officersPer1000: input.read.officers,
        }
      : {}),
    ...(input.crimeRecordId ? { crimeRecordId: input.crimeRecordId } : {}),
    evidence: input.evidence,
    cashPerDefendant,
    dueMonth: addMonths(input.month, dueMonths(api)),
  };
}

/** The county pays the added defense and prosecution cost of each case it files. */
function courtCosts(api: CoreAPI, cases: readonly CaseRow[]): void {
  const adult = cases
    .filter((c) => c.court === "adult")
    .reduce((n, c) => n + c.count, 0);
  const juvenile = cases
    .filter((c) => c.court === "juvenile")
    .reduce((n, c) => n + c.count, 0);
  const cost =
    adult * safetyParameter("courtCostPerCaseMinor") +
    juvenile * safetyParameter("juvenileCourtCostPerCaseMinor");
  treasuryPays(
    api,
    govAt(api, ["county", "city", "state"]),
    `public-safety:court:${api.state.date}`,
    "public-safety:court-costs",
    cost,
    sourceOf(
      api,
      "County defense and prosecution contract cost per case (BJS Indigent Defense Systems; OJJDP Juvenile Court Statistics).",
      "Marginal county cost per adult and juvenile case.",
    ),
  );
}

/**
 * The counted cases whose month has come: the conviction, incarceration and
 * prison shares of the offense decide how many are convicted and where they
 * serve, and the justice engine records the sentence and the custody. Bail
 * goes back to the groups that posted it, whatever the verdict.
 */
function resolveDue(api: CoreAPI, month: string, tally: Tally): void {
  for (const c of countedCases(api, "charged")) {
    if (c.dueMonth > month) continue;
    const offense = c.offense as OffenseKey;
    const count = c.count;
    const terms: { facility: CountedFacility; count: number; days: number }[] =
      [];
    let convicted: number;
    let reasons: Record<string, number | string> | undefined;
    // The case's own records decide it (src/core2/justice-counted.ts): the
    // evidence the police time built, what the defendants hold, their prior
    // record and the state's range for the offense.
    const evidence = c.evidence ?? countedEvidence(offense, 0);
    const verdict = countedVerdict(api, evidence, c.cashPerDefendant ?? 0);
    const priors = priorArrests(api.state, bandAge(c.band));
    if (c.court === "adult") {
      // pretrial-detention-to-conviction: a defendant held until the case is
      // decided is convicted at the released defendant's rate times one plus
      // the link's size.
      const heldShare = c.count > 0 ? c.detained / c.count : 0;
      const detention = sizeIn(DETENTION_LINK, lawChain(api).stateKey);
      convicted = Math.min(
        count,
        count * verdict.share * (1 + detention * heldShare),
      );
      const sentence = countedSentence(
        api,
        lawChain(api).stateKey,
        offense,
        priors,
        verdict.share,
      );
      reasons = {
        link: DETENTION_LINK.key,
        ...verdict.reasons,
        releasedShare: verdict.share,
        heldShare,
        detentionSize: detention,
        ...sentence.reasons,
      };
      const incarcerated = convicted * sentence.incarcerated;
      const prison = incarcerated * sentence.prison;
      terms.push(
        {
          facility: "jail",
          count: incarcerated - prison,
          days: sentence.jailDays,
        },
        {
          facility: "prison",
          count: prison,
          days: sentence.prisonDays,
        },
      );
      tally.convicted += convicted;
      tally.incarcerated += incarcerated;
    } else {
      convicted = count * verdict.share;
      const sentence = countedSentence(
        api,
        lawChain(api).stateKey,
        offense,
        priors,
        verdict.share,
      );
      reasons = { ...verdict.reasons, ...sentence.reasons };
      terms.push({
        facility: "juvenile",
        count: convicted * sentence.incarcerated,
        days: placementDays(sentence),
      });
    }
    decideCountedCase(api, c.id, {
      convicted,
      ...(reasons ? { reasons } : {}),
      terms,
    });
    returnCountedBail(api, c);
  }
}

/** Jail and prison days the treasuries pay for this month, scaled to what the corrections line can house. */
function serveTerms(
  api: CoreAPI,
  month: string,
  corrections: Service,
  tally: Tally,
): void {
  const days = safetyParameter("daysPerMonth");
  const share = safetyParameter("marginalCostShare");
  const served = Math.min(1, corrections.ratio);
  const cases = new Map(
    [...countedCases(api, "charged"), ...countedCases(api, "decided")].map(
      (c) => [c.id, c],
    ),
  );
  const owed = { jail: 0, prison: 0, juvenile: 0 };
  let movedByLine = 0;
  // Who the corrections line houses this month, by counted group: the people
  // in pretrial custody and serving a term, with what the line's capacity
  // changed of their days' cost (nothing while the line houses everyone who is
  // held, less when it cannot).
  const housed = new Map<string, { people: number; moved: number }>();
  const house = (
    c: CountedCaseRow | undefined,
    people: number,
    moved: number,
  ) => {
    const total = c ? Object.values(c.groups).reduce((n, v) => n + v, 0) : 0;
    if (!c || total <= 0 || people <= 0) return;
    for (const [gid, n] of Object.entries(c.groups)) {
      const held = housed.get(gid) ?? { people: 0, moved: 0 };
      held.people += (people * n) / total;
      held.moved += (moved * n) / total;
      housed.set(gid, held);
    }
  };
  // Pretrial custody: detained defendants of every open adult case.
  let pretrialDays = 0;
  for (const c of countedCases(api, "charged")) {
    pretrialDays += c.detained * days;
    house(c, c.detained, 0);
  }
  owed.jail += pretrialDays * safetyParameter("jailPerDiemMinor") * share;
  // Each term's days from today to the next month's run, in advance: a term
  // is paid for the days it runs and no more.
  const today = api.state.date;
  const next = `${addMonths(month, 1)}${today.slice("YYYY-MM".length)}`;
  for (const t of countedCustodyServing(api)) {
    const billed = Math.max(
      0,
      daysBetweenText(
        t.from > today ? t.from : today,
        t.until < next ? t.until : next,
      ),
    );
    if (billed <= 0) continue;
    const perDiem =
      t.facility === "prison"
        ? safetyParameter("prisonPerDiemMinor")
        : t.facility === "juvenile"
          ? safetyParameter("juvenilePerDiemMinor")
          : safetyParameter("jailPerDiemMinor");
    owed[t.facility] += t.count * billed * served * perDiem * share;
    const cut = t.count * billed * (served - 1) * perDiem * share;
    if (t.facility !== "juvenile") movedByLine += cut;
    house(cases.get(t.caseId), t.count * served, cut);
    tally.jailDays += t.count * billed * served;
  }
  tally.jailDays += pretrialDays;
  const source = sourceOf(
    api,
    "Jail, prison and juvenile placement per diems (Vera Institute of Justice, The Price of Jails and The Price of Prisons, 2015; Justice Policy Institute, Sticker Shock 2020), marginal share.",
    "Food, medical and supplies for each added day.",
  );
  treasuryPays(
    api,
    govAt(api, ["county", "city", "state"]),
    `public-safety:jail:${month}`,
    "public-safety:jail-days",
    owed.jail,
    source,
  );
  treasuryPays(
    api,
    govAt(api, ["state", "county"]),
    `public-safety:prison:${month}`,
    "public-safety:prison-days",
    owed.prison,
    source,
  );
  treasuryPays(
    api,
    govAt(api, ["state", "county"]),
    `public-safety:juvenile:${month}`,
    "public-safety:juvenile-placement-days",
    owed.juvenile,
    source,
  );
  // The corrections line's capacity is applied to the government that pays
  // for the days and to the counted people whose days they are.
  if (corrections.lawId) {
    lawApplied(api, {
      key: CORRECTIONS_LINE,
      lawId: corrections.lawId,
      targetId: "service:corrections",
      target: "government",
      engine: PUBLIC_SAFETY_MODULE_ID,
      what: "jail-capacity-served",
      amountMinor: movedByLine,
    });
    for (const [gid, held] of housed)
      lawApplied(api, {
        key: CORRECTIONS_LINE,
        lawId: corrections.lawId,
        targetId: gid,
        target: "group",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "jail-capacity-served",
        count: Math.max(1, Math.round(held.people)),
        amountMinor: held.moved,
      });
  }
}

/** Arrested noncitizens held for immigration agents: a short hold at the county jail's cost. */
function detainers(
  api: CoreAPI,
  census: Census,
  lawId: string,
  countedHolds: ReadonlyMap<number, number>,
  tally: Tally,
): void {
  // stopgapId: SG-LAW-justice-enforcement-outcome-readers
  api.stopgap("SG-LAW-justice-enforcement-outcome-readers");
  const days = safetyParameter("detainerHoldDays");
  const perDiem =
    safetyParameter("jailPerDiemMinor") * safetyParameter("marginalCostShare");
  let total = 0;
  const byIx = new Map(census.groups.map((g) => [g.index, g]));
  for (const [ix, holds] of countedHolds) {
    const g = byIx.get(ix);
    if (!g || holds <= 0) continue;
    total += holds;
    lawApplied(api, {
      key: IMMIGRATION,
      lawId,
      targetId: g.id,
      target: "group",
      engine: PUBLIC_SAFETY_MODULE_ID,
      what: "detainer-hold",
      count: Math.max(1, Math.round(holds)),
      amountMinor: holds * days * perDiem,
    });
  }
  tally.detainerHolds += total;
  const paid = treasuryPays(
    api,
    govAt(api, ["county", "city", "state"]),
    `public-safety:detainer:${api.state.date}`,
    "public-safety:detainer-hold-days",
    total * days * perDiem,
    sourceOf(
      api,
      "8 CFR 287.7(d) detainer hold, billed at the jail's marginal day.",
      "Marginal share of the jail per diem.",
    ),
  );
  // The county that paid the holds.
  treasuryApplied(api, IMMIGRATION, lawId, "detainer-hold-cost", -paid);
}

// ---- firearm laws -----------------------------------------------------------

function firearms(api: CoreAPI, census: Census): void {
  const accounts = api.accounts();
  const outside = outsideOf(api);
  const state = govAt(api, ["state", "county"]);
  // Child access prevention: the households with a gun and a child buy a lock.
  const cap = lawIdOf(api, CHILD_ACCESS);
  if (cap && outside) {
    const price = safetyParameter("storageDeviceMinor");
    const groups = new Map<number, number>();
    const people = new Map<PersonId, number>();
    const households = new Set<string>();
    for (const p of census.full) {
      if (!p.gunHome || !p.childHome || households.has(p.householdId)) continue;
      households.add(p.householdId);
      const c = carryOf(api, p.id);
      if (c.storage) continue;
      people.set(p.id, price);
    }
    for (const g of census.groups) {
      const target = g.childHouseholds * g.gunShare;
      const held =
        (
          table(api, "storage").get(`storage:${g.id}`) as unknown as
            { households: number } | undefined
        )?.households ?? 0;
      const fresh = Math.max(0, target - held);
      if (fresh > 0) groups.set(g.index, fresh * price);
      table(api, "storage").put({
        id: `storage:${g.id}`,
        households: Math.max(held, target),
      });
      if (target > 0)
        lawApplied(api, {
          key: CHILD_ACCESS,
          lawId: cap,
          targetId: g.id,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "storage-duty",
          count: Math.max(1, Math.round(target)),
        });
    }
    const paid = levy(api, {
      id: `public-safety:storage:${api.state.date}`,
      to: outside,
      reason: "public-safety:safe-storage-device",
      source: sourceOf(
        api,
        "Gun locks and lockboxes bought to comply with a child access prevention law.",
        "Mean retail price of a lock or lockbox.",
      ),
      groups,
      people,
    });
    for (const g of census.groups) {
      const amount = paid.groups.get(g.index);
      if (amount)
        lawApplied(api, {
          key: CHILD_ACCESS,
          lawId: cap,
          targetId: g.id,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "storage-duty",
          count: Math.max(1, Math.round(g.childHouseholds * g.gunShare)),
          amountMinor: amount,
        });
    }
    for (const [personId, amount] of paid.people) {
      const c = carryOf(api, personId);
      table(api, "carry").put({ ...c, storage: true } as unknown as ModuleRow);
      lawApplied(api, {
        key: CHILD_ACCESS,
        lawId: cap,
        targetId: personId,
        target: "person",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "storage-duty",
        amountMinor: amount,
      });
    }
  }
  // Permit to carry: an adult in a gun home who wants to carry, weighed
  // against what the permit and its class cost against the household's own
  // income, applies, pays the state fee and the class, and renews each term
  // while they still want to carry.
  const permit = lawIdOf(api, CARRY_PERMIT);
  if (permit && state) {
    const ramp = safetyParameter("permitRampShare");
    const renewal = 1 / safetyParameter("permitTermMonths");
    const fee = safetyParameter("permitFeeMinor");
    const training = safetyParameter("permitTrainingMinor");
    const groupFees = new Map<number, number>();
    const groupTraining = new Map<number, number>();
    const groupCount = new Map<number, number>();
    for (const g of census.groups) {
      const adults = g.adults21 * g.gunShare;
      const want =
        1 -
        Math.exp(
          -carryPull(
            0,
            g.victimizationsPerHousehold,
            fee + training,
            g.monthlyIncomePerAdult,
          ),
        );
      const held =
        (
          table(api, "permits").get(`permits:${g.id}`) as unknown as
            { holders: number } | undefined
        )?.holders ?? 0;
      const fresh = Math.max(0, (adults * want - held) * ramp);
      // Holders who no longer want to carry let the permit lapse at renewal.
      const lapsing = Math.max(0, held - adults * want) * renewal;
      const renewing = (held - lapsing) * renewal;
      groupFees.set(g.index, (fresh + renewing) * fee);
      groupTraining.set(g.index, fresh * training);
      groupCount.set(g.index, adults);
      table(api, "permits").put({
        id: `permits:${g.id}`,
        holders: held + fresh - lapsing,
      });
    }
    const personFees = new Map<PersonId, number>();
    const personTraining = new Map<PersonId, number>();
    const adultsFull = census.full.filter((p) => p.gunHome && p.age >= 21);
    for (const p of adultsFull) {
      const c = carryOf(api, p.id);
      const person = api.state.people.get(p.id);
      if (!person) continue;
      const wants =
        personCarryPull(api, person, fee + training) >=
        ownLine(api, `carry:${p.id}`);
      if (!c.holder) {
        if (!wants) continue;
        table(api, "carry").put({
          ...c,
          permit: 0,
          holder: true,
        } as unknown as ModuleRow);
        personFees.set(p.id, fee);
        personTraining.set(p.id, training);
        continue;
      }
      // A holder renews once a term, if they still want to carry.
      const owed = c.permit + renewal;
      const due = owed >= 1 - 1e-9;
      table(api, "carry").put({
        ...c,
        permit: due ? owed - 1 : owed,
        holder: !due || wants,
      } as unknown as ModuleRow);
      if (due && wants) personFees.set(p.id, fee);
    }
    const source = sourceOf(
      api,
      "State concealed carry permit fee schedules (Giffords Law Center, Concealed Carry, 2024).",
      "Mean state application fee.",
    );
    const paidFees = levy(api, {
      id: `public-safety:permit-fee:${api.state.date}`,
      to: accounts.main(state.organizationId),
      reason: "public-safety:permit-fee",
      source,
      groups: groupFees,
      people: personFees,
    });
    if (outside)
      levy(api, {
        id: `public-safety:permit-class:${api.state.date}`,
        to: outside,
        reason: "public-safety:permit-training",
        source: sourceOf(
          api,
          "Live-fire class prices where a state requires training.",
          "Mean class price.",
        ),
        groups: groupTraining,
        people: personTraining,
      });
    for (const g of census.groups) {
      const count = groupCount.get(g.index) ?? 0;
      if (count > 0)
        lawApplied(api, {
          key: CARRY_PERMIT,
          lawId: permit,
          targetId: g.id,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "permit-fee",
          count: Math.max(1, Math.round(count)),
          amountMinor: paidFees.groups.get(g.index) ?? 0,
        });
      // Adults under 21 may not hold a permit: the refusal is the application.
      const young = g.adults18to20 * g.gunShare;
      if (young > 0)
        lawApplied(api, {
          key: CARRY_PERMIT,
          lawId: permit,
          targetId: `${g.id}:under-age`,
          target: "group",
          engine: PUBLIC_SAFETY_MODULE_ID,
          what: "permit-refused-under-age",
          count: Math.max(1, Math.round(young)),
        });
    }
    for (const [personId, amount] of paidFees.people)
      lawApplied(api, {
        key: CARRY_PERMIT,
        lawId: permit,
        targetId: personId,
        target: "person",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "permit-fee",
        amountMinor: amount,
      });
  }
  // Handgun purchase age: a young adult in a gun home is pulled toward a
  // handgun of their own over the years from 18 to 21, by their household's
  // pull and their own risk, and buys from a private seller when the pull
  // reaches their own line; where an age limit applies, the sale is refused.
  const age = lawIdOf(api, HANDGUN_AGE);
  const price = safetyParameter("handgunPriceMinor");
  const windowMonths = safetyParameter("handgunBuyWindowMonths");
  const groups = new Map<number, number>();
  const people = new Map<PersonId, number>();
  for (const g of census.groups) {
    // Each young adult who will buy does so once in the window.
    const willBuy = 1 - Math.exp(-handgunBuyPull(g.keepPull, 0));
    const buyers = (g.adults18to20 * g.gunShare * willBuy) / windowMonths;
    if (buyers <= 0) continue;
    if (age)
      lawApplied(api, {
        key: HANDGUN_AGE,
        lawId: age,
        targetId: g.id,
        target: "group",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "sale-refused-under-age",
        count: Math.max(1, Math.round(g.adults18to20 * g.gunShare)),
        amountMinor: -(buyers * price),
      });
    else groups.set(g.index, buyers * price);
  }
  for (const p of census.full) {
    if (
      !p.gunHome ||
      p.age < parameter("votingAge") ||
      p.age >= safetyParameter("permitAge")
    )
      continue;
    const c = carryOf(api, p.id);
    if (c.bought) continue;
    const risk = api.state.people.get(p.id)?.traits[RISK_TRAIT] ?? 0;
    const pull = c.buy + handgunBuyPull(p.keepPull, risk) / windowMonths;
    const buy = pull >= ownLine(api, `handgun:${p.id}`);
    table(api, "carry").put({
      ...c,
      buy: pull,
      bought: buy,
    } as unknown as ModuleRow);
    if (!buy) continue;
    if (age)
      lawApplied(api, {
        key: HANDGUN_AGE,
        lawId: age,
        targetId: p.id,
        target: "person",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "sale-refused-under-age",
        amountMinor: -price,
      });
    else people.set(p.id, price);
  }
  if (!age && outside && (groups.size || people.size))
    levy(api, {
      id: `public-safety:handgun-sales:${api.state.date}`,
      to: outside,
      reason: "public-safety:private-handgun-sale",
      source: sourceOf(
        api,
        "Private handgun sales to adults under 21 where no state age limit applies (NICS and ATF purchase data).",
        "Young adults in gun homes whose own pull toward a handgun (their household's pull and their own risk) reached their line.",
      ),
      groups,
      people,
    });
}

// ---- oversight, fire, youth harm, police -------------------------------------

function oversight(api: CoreAPI, census: Census): void {
  const lawId = lawIdOf(api, OVERSIGHT);
  if (!lawId) return;
  // stopgapId: SG-GOV-REACH-A-police-oversight
  api.stopgap("SG-GOV-REACH-A-police-oversight");
  const gov = govAt(api, ["city", "county", "state"]);
  const cost =
    (census.residents * safetyParameter("boardCostPerResidentYearMinor")) /
    safetyParameter("monthsPerYear");
  const paid = treasuryPays(
    api,
    gov,
    `public-safety:oversight:${api.state.date}`,
    "public-safety:oversight-board",
    cost,
    sourceOf(
      api,
      "Civilian oversight agency budgets (NACOLE Oversight Agency Survey 2016).",
      "Yearly cost per resident served.",
    ),
  );
  const departments = [...api.state.organizations.values()].filter(
    (o) =>
      o.placeId === census.placeId &&
      (o.classification ?? "").startsWith("service:police"),
  );
  for (const org of departments)
    lawApplied(api, {
      key: OVERSIGHT,
      lawId,
      targetId: org.id,
      target: "organization",
      engine: PUBLIC_SAFETY_MODULE_ID,
      what: "records-to-board",
      amountMinor: -paid / departments.length,
    });
  if (gov)
    lawApplied(api, {
      key: OVERSIGHT,
      lawId,
      targetId: gov.id,
      target: "government",
      engine: PUBLIC_SAFETY_MODULE_ID,
      what: "board-cost",
      amountMinor: -paid,
    });
}

/**
 * Structure fires, from each home's own record: a home burns from the people
 * living in it (cooking and heating, the causes of most home fires) at one
 * strength per resident-year, each full household carried until its owed
 * fires reach one, a counted group's households paying their expected part.
 * The loss is a share of what the home is worth (an owned home's own value,
 * else the town's owned homes as the world values them), more where the fire
 * line has been cut. Who pays is read from the home's tenure: a mortgage's
 * terms require hazard insurance, so the insurer pays; a renter's building is
 * the landlord's; an owner with no mortgage pays the loss.
 */
function fireService(api: CoreAPI, census: Census, fire: Service): number {
  const core = api.state as CoreState;
  const months = safetyParameter("monthsPerYear");
  const strength = safetyParameter("fireStrengthPerResidentYear") / months;
  const incidents = census.residents * strength;
  const outside = outsideOf(api);
  if (!outside || incidents <= 0) return incidents;
  const factor = Math.max(
    0,
    1 + safetyParameter("fireServiceLossSlope") * (1 - fire.ratio),
  );
  const share = safetyParameter("fireLossShareOfValue") * factor;
  const owned = new Map(
    ownedHomes(api, census.placeId).map((h) => [h.householdId, h.valueMinor]),
  );
  const values = [...owned.values()];
  const townHome = values.length
    ? values.reduce((a, b) => a + b, 0) / values.length
    : 0;
  const groups = new Map<number, number>();
  for (const g of census.groups)
    if (g.tenure === "other")
      groups.set(g.index, g.people * strength * townHome * share);
  const people = new Map<PersonId, number>();
  const homes = new Map<string, PersonId[]>();
  for (const id of core.peopleByPlace.get(census.placeId) ?? []) {
    const p = core.people.get(id);
    if (p?.alive)
      homes.set(p.householdId, [...(homes.get(p.householdId) ?? []), id]);
  }
  for (const [householdId, ids] of homes) {
    const head = [...ids].sort(
      (a, b) =>
        core.people
          .get(a)!
          .birthDate.localeCompare(core.people.get(b)!.birthDate) ||
        a.localeCompare(b),
    )[0]!;
    const c = carryOf(api, head);
    const owed = c.fire + ids.length * strength;
    const burns = owed >= 1 - 1e-9;
    table(api, "carry").put({
      ...c,
      fire: burns ? owed - 1 : owed,
    } as unknown as ModuleRow);
    if (!burns) continue;
    const value = owned.get(householdId);
    const mortgaged = core.finance.contracts.has(
      `${MORTGAGE_PREFIX}${householdId}`,
    );
    // Renters' and mortgaged homes are insured by their landlord and lender.
    if (value === undefined || mortgaged) continue;
    people.set(head, value * share);
  }
  const paid = levy(api, {
    id: `public-safety:fire-loss:${api.state.date}`,
    to: outside,
    reason: "public-safety:fire-repair",
    source: sourceOf(
      api,
      "A home fire's loss, a share of the home's value, paid by an owner with no mortgage (a mortgage requires hazard insurance; a rented building is the landlord's).",
      "The share of a home's value one fire costs, fitted once to NFPA Fire Loss in the United States 2022.",
    ),
    groups,
    people,
  });
  if (fire.lawId)
    for (const g of census.groups)
      lawApplied(api, {
        key: FIRE_LINE,
        lawId: fire.lawId,
        targetId: g.id,
        target: "group",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "fire-response",
        count: Math.max(1, Math.round(g.households)),
        amountMinor: paid.groups.get(g.index) ?? 0,
      });
  // A full household's head whose home burned paid the loss the department's
  // response left them with, as a counted group's households do.
  if (fire.lawId)
    for (const [personId, amount] of paid.people)
      lawApplied(api, {
        key: FIRE_LINE,
        lawId: fire.lawId,
        targetId: personId,
        target: "person",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what: "fire-response",
        amountMinor: amount,
      });
  return incidents;
}

/** A measure the outcome web keeps for the place, or its own engine's opening level where it keeps none (engineOpening). */
function webRate(api: CoreAPI, placeId: string, measure: string): number {
  const web = api.state.modules.has(OUTCOME_WEB_MODULE_ID)
    ? placeOutcome(api, placeId, measure)
    : undefined;
  return web?.value ?? engineOpening(api, placeId, measure) ?? 0;
}

/**
 * The youth firearm death and suicide measures the outcome web keeps (moved
 * by child access prevention and the handgun purchase age) become the
 * expected young people lost in the town this month.
 */
function youthHarm(
  api: CoreAPI,
  census: Census,
): { deaths: number; suicides: number } {
  const months = safetyParameter("monthsPerYear");
  const youth =
    census.groups.reduce((n, g) => n + g.youth, 0) +
    youthCount(api, safetyParameter("youthDeathAgeFrom"));
  const teens =
    census.groups.reduce((n, g) => n + g.youthTeens, 0) +
    youthCount(api, safetyParameter("youthSuicideAgeFrom"));
  const deaths =
    (webRate(api, census.placeId, "health.youth-firearm-deaths") * youth) /
    100000 /
    months;
  const suicides =
    (webRate(api, census.placeId, "health.youth-firearm-suicide") * teens) /
    100000 /
    months;
  // stopgapId: SG-LAW-justice-youth-firearm-harm
  api.stopgap("SG-LAW-justice-youth-firearm-harm");
  const cap = lawIdOf(api, CHILD_ACCESS);
  const age = lawIdOf(api, HANDGUN_AGE);
  for (const [key, lawId, what, count] of [
    [CHILD_ACCESS, cap, "youth-firearm-deaths-read", youth],
    [HANDGUN_AGE, age, "youth-firearm-suicides-read", teens],
  ] as const)
    if (lawId)
      lawApplied(api, {
        key,
        lawId,
        targetId: `youth:${census.placeId}`,
        target: "group",
        engine: PUBLIC_SAFETY_MODULE_ID,
        what,
        count: Math.max(1, Math.round(count)),
      });
  return { deaths, suicides };
}

function youthCount(api: CoreAPI, from: number): number {
  const core = api.state as CoreState;
  const place = lawChain(api).townPlaceId;
  let n = 0;
  for (const id of core.peopleByPlace.get(place) ?? []) {
    const p = core.people.get(id);
    if (!p?.alive) continue;
    const a = ageOn(p.birthDate, core.date);
    if (a >= from && a < 20) n += 1;
  }
  return n;
}

/**
 * A law's row on a counted group ends when the group has no residents left
 * in the town (its households moved, aged into another group or changed
 * work): the engine no longer applies the law to it.
 */
function retireGoneGroups(api: CoreAPI, census: Census): void {
  const live = new Set(["named-residents", ...census.groups.map((g) => g.id)]);
  for (const key of [
    POLICE_LINE,
    FIRE_LINE,
    CORRECTIONS_LINE,
    CASH_BAIL,
    IMMIGRATION,
    JUVENILE_AGE,
    CHILD_ACCESS,
    CARRY_PERMIT,
    HANDGUN_AGE,
    STAND_GROUND,
  ])
    for (const row of appliedOn(api, key)) {
      // Only a census group's own row: other group rows (the town's youth) stand for no one group.
      if (row.target !== "group" || !row.targetId.startsWith("group:"))
        continue;
      const id = row.targetId.replace(/:under-age$/, "");
      if (!live.has(id)) lawNoLongerApplies(api, key, row.targetId);
    }
}

/** The police line's service, applied to the people it polices. */
function policeApplied(api: CoreAPI, census: Census, police: Service): void {
  if (!police.lawId) return;
  for (const g of census.groups)
    lawApplied(api, {
      key: POLICE_LINE,
      lawId: police.lawId,
      targetId: g.id,
      target: "group",
      engine: PUBLIC_SAFETY_MODULE_ID,
      what: "police-service",
      count: Math.max(1, Math.round(g.people)),
    });
}

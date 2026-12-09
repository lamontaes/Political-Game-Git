/**
 * Who keeps, carries and buys a gun, from the household's own record. A
 * household's pull toward keeping a gun is one strength moved by the world's
 * own causes: how crowded its place is (the world's own residents over the
 * place's land, so a rural place keeps more), its income fifth (money buys
 * guns), the risk the household's head takes, and the crime the household has
 * met since the world opened (each victimization raises the pull). A full
 * household keeps a gun when its pull reaches its own seeded line (who the
 * household is, drawn once, never a roll in play); a counted group keeps them
 * in the share 1 - exp(-pull) its own record gives. An adult in a gun home
 * carries the same way, at the carry strength moved by their own risk, the
 * crime the household met and what a permit the law in force requires costs
 * against the household's own income; a young adult in a gun home buys a
 * handgun of their own as their pull builds over the years before 21.
 *
 * No published ownership, permit or purchase share is read: the RAND state
 * estimates, the Crime Prevention Research Center's permit count and the
 * ATF purchase rate are checks in tests (tests/src/core2/firearm-ownership.test.ts).
 */
import rows from "./data/public-safety/parameters.json" with { type: "json" };
import { stableHash } from "./kernel/ids";
import { ageInYears } from "./kernel/dates";
import { placeLandSquareMiles } from "./home-distance";
import { fullHouseholdIncomes, incomeBandOn } from "./counted-income-fifth";
import { residentsRuntime } from "./residents-reads";
import { crimeMet } from "./modules/crime";
import { registerFirearmReads } from "./firearm-reads";
import type { CoreAPI, CoreState, PersonState } from "./types";

const PARAMS = rows.parameters as unknown as Readonly<
  Record<string, { value: number }>
>;
const p = (key: string): number => {
  const row = PARAMS[key];
  if (!row) throw new Error(`Untagged firearm parameter: ${key}`);
  return row.value;
};

export const RISK_TRAIT = "people-mind-v1:risk";
/** The income fifth the strengths are measured from (the middle one). */
const MIDDLE_FIFTH = 2;
/** Months in a year, for the household's monthly income. */
const MONTHS = 12;

/** A seeded line of mean 1: who the household or person is, drawn once. */
export function ownLine(api: CoreAPI, key: string): number {
  const hex = stableHash(`${api.state.seed}:${key}`).slice(0, 12);
  return -Math.log(1 - Number.parseInt(hex, 16) / 16 ** 12);
}

interface PlaceRead {
  readonly residentsPerSquareMile: number;
  readonly incomes: Map<string, number>;
}
const placeReads = new WeakMap<
  object,
  { date: string; byPlace: Map<string, PlaceRead> }
>();

/** The world's own residents of a place (both tiers) and the place's household incomes, read once a day. */
function placeRead(api: CoreAPI, placeId: string): PlaceRead {
  const core = api.state as CoreState;
  let read = placeReads.get(core);
  if (!read || read.date !== core.date)
    placeReads.set(core, (read = { date: core.date, byPlace: new Map() }));
  const held = read.byPlace.get(placeId);
  if (held) return held;
  let residents = 0;
  for (const id of core.peopleByPlace.get(placeId) ?? [])
    if (core.people.get(id)?.alive) residents += 1;
  const store = residentsRuntime(core)?.store;
  if (store)
    for (const h of store.liveHouseholds())
      if (h.placeId === placeId)
        residents += store.weightOf(h) * store.countedMembers(h).length;
  const land =
    placeLandSquareMiles(core.placeMetadata.placeKey as string | undefined) ||
    1;
  const made = {
    residentsPerSquareMile: Math.max(1, residents) / land,
    incomes: fullHouseholdIncomes(core),
  };
  read.byPlace.set(placeId, made);
  return made;
}

/** The pull a household's place, money, head and the crime it met give toward keeping a gun. */
export function keepPull(
  residentsPerSquareMile: number,
  incomeFifth: number,
  headRisk: number,
  victimizations: number,
): number {
  return (
    p("firearmKeepStrength") *
    residentsPerSquareMile ** -p("firearmDensityElasticity") *
    Math.exp(p("firearmLogPerIncomeFifth") * (incomeFifth - MIDDLE_FIFTH)) *
    Math.exp(p("firearmLogPerRiskLevel") * headRisk) *
    (1 + p("firearmPerVictimization") * victimizations)
  );
}

/** The adult who heads a full household: its oldest living member. */
function headOf(
  core: Readonly<CoreState>,
  householdId: string,
): Readonly<PersonState> | undefined {
  let head: Readonly<PersonState> | undefined;
  for (const id of core.households.get(householdId)?.memberIds ?? []) {
    const person = core.people.get(id);
    if (!person?.alive) continue;
    if (!head || person.birthDate < head.birthDate) head = person;
  }
  return head;
}

/** A full household's pull toward keeping a gun. */
export function householdKeepPull(api: CoreAPI, householdId: string): number {
  const core = api.state as CoreState;
  const home = core.households.get(householdId);
  const placeId = home?.placeId ?? headOf(core, householdId)?.placeId ?? "";
  const place = placeRead(api, placeId);
  const head = headOf(core, householdId);
  return keepPull(
    place.residentsPerSquareMile,
    incomeBandOn(api, place.incomes.get(householdId) ?? 0),
    head?.traits[RISK_TRAIT] ?? 0,
    crimeMet(api, placeId).households.get(householdId) ?? 0,
  );
}

/** Whether a named household keeps a firearm: its own pull against its own line. */
export function householdOwnsFirearm(
  api: CoreAPI,
  householdId: string,
): boolean {
  return (
    householdKeepPull(api, householdId) >=
    ownLine(api, `firearms:${householdId}`)
  );
}

/** A counted group as the gun rules read it: its pull toward keeping a gun and its households' monthly income per adult. */
export interface GroupGuns {
  readonly keepPull: number;
  /** The share of its households that keep a gun, 1 - exp(-pull). */
  readonly share: number;
  readonly victimizationsPerHousehold: number;
  readonly monthlyIncomePerAdult: number;
}

/** Each counted group of a place: its pull and share from its income fifth and the crime it met (its head's risk read at the middle, the group's mean). */
export function countedGroupGuns(
  api: CoreAPI,
  placeId: string,
): Map<string, GroupGuns> {
  const out = new Map<string, GroupGuns>();
  const store = residentsRuntime(api.state as CoreState)?.store;
  if (!store) return out;
  const place = placeRead(api, placeId);
  const met = crimeMet(api, placeId);
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  for (const group of store.groups) {
    if (group.placeId !== placeId || !group.households.size) continue;
    let households = 0,
      income = 0,
      adults = 0;
    for (const index of group.households) {
      const h = store.households[index]!;
      if (h.gone) continue;
      const w = store.weightOf(h);
      households += w;
      income += w * (h.wagesMinorYear + h.retirementMinorYear);
      for (const m of store.countedMembers(h))
        if (ageInYears(store.born[m]!, date) >= adultAge) adults += w;
    }
    if (!households) continue;
    const victimizationsPerHousehold =
      (met.groups.get(group.id) ?? 0) / households;
    const pull = keepPull(
      place.residentsPerSquareMile,
      group.incomeBand,
      0,
      victimizationsPerHousehold,
    );
    out.set(group.id, {
      keepPull: pull,
      share: 1 - Math.exp(-pull),
      victimizationsPerHousehold,
      monthlyIncomePerAdult: income / MONTHS / Math.max(1, adults),
    });
  }
  return out;
}

/** The share of a place's counted households that keep a gun, weighted by households. */
export function countedFirearmShare(api: CoreAPI, placeId: string): number {
  const store = residentsRuntime(api.state as CoreState)?.store;
  const guns = countedGroupGuns(api, placeId);
  let households = 0,
    owning = 0;
  for (const group of store?.groups ?? []) {
    const g = guns.get(group.id);
    if (!g) continue;
    let n = 0;
    for (const index of group.households) {
      const h = store!.households[index]!;
      if (!h.gone) n += store!.weightOf(h);
    }
    households += n;
    owning += n * g.share;
  }
  return households ? owning / households : 0;
}

/**
 * The pull toward carrying a gun for an adult in a gun home: the carry
 * strength moved by their own risk and the crime their household met, and
 * lowered by what a permit the law in force requires costs against their
 * household's monthly income per adult (no permit law, no cost).
 */
export function carryPull(
  risk: number,
  victimizations: number,
  permitCostMinor: number,
  monthlyIncomePerAdultMinor: number,
): number {
  const burden = permitCostMinor / Math.max(1, monthlyIncomePerAdultMinor);
  return (
    p("carryStrength") *
    Math.exp(p("carryLogPerRiskLevel") * risk) *
    (1 + p("firearmPerVictimization") * victimizations) *
    Math.exp(-p("carryPriceWeight") * burden)
  );
}

/** A full adult's carry pull, read from their household's record. */
export function personCarryPull(
  api: CoreAPI,
  person: Readonly<PersonState>,
  permitCostMinor: number,
): number {
  const core = api.state as CoreState;
  const place = placeRead(api, person.placeId);
  const adultAge = api.parameter("votingAge");
  const adults = (
    core.households.get(person.householdId)?.memberIds ?? []
  ).filter((id) => {
    const m = core.people.get(id);
    return m?.alive && ageInYears(m.birthDate, core.date) >= adultAge;
  }).length;
  return carryPull(
    person.traits[RISK_TRAIT] ?? 0,
    crimeMet(api, person.placeId).households.get(person.householdId) ?? 0,
    permitCostMinor,
    (place.incomes.get(person.householdId) ?? 0) / MONTHS / Math.max(1, adults),
  );
}

/** The pull toward buying a handgun of one's own over the young-adult years, for a household's pull and the person's own risk. */
export function handgunBuyPull(householdPull: number, risk: number): number {
  return (
    p("handgunBuyStrength") *
    householdPull *
    Math.exp(p("carryLogPerRiskLevel") * risk)
  );
}

registerFirearmReads({ householdOwnsFirearm, countedFirearmShare });

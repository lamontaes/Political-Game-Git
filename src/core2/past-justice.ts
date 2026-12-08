/**
 * A person's justice record before the start (gap sheet, Nov 12, 2026, row
 * 4: a past never held an arrest or a charge), written when a person is
 * opened, from the same causes the live crime engine offends by: each year
 * from 12 their offending weight (their age band's arrest strength times the
 * hardship of their household's income fifth, `offendingWeight` in
 * crime-offending.ts) at one arrest strength, moved by their own reliability,
 * builds a pull toward arrest; each time it reaches their next seeded line
 * they are arrested again, up to the start. Every arrest adds to the record a
 * court weighs: a felony conviction's pull grows with each arrest on record,
 * and a prison term's with the arrests the convicted person had. The work
 * pass says whether the term fits the person's working life (`prisonTermOf`,
 * handed in): it ends a job the day the term begins and looks for work again
 * on release. Seeded generation of who a person is before the world opened
 * (their lines); no published share is read and no roll decides what anyone
 * does in play.
 */
import pastRows from "./data/past/parameters.json" with { type: "json" };
import { addDays, ageOnDate, makeIsoDate } from "./kernel/dates";
import { SeededRng } from "./kernel/rng";
import { ownPastKind } from "./own-past-kinds";
import {
  grainDate,
  ownWindowOf,
  preStartWindowOf,
  recordPreStartLater,
  wholePastOnce,
} from "./pre-start-history";
import { coreAPI } from "./state";
import type { HistoryRecord } from "./pre-start";
import { offendingWeight } from "./crime-offending";
import { fullHouseholdIncomes, incomeBandOn } from "./counted-income-fifth";
import type { CoreState, IsoDate, PersonState } from "./types";

/** An arrest before the start, told as the arrest it is: the record holds no charge. */
export const PAST_ARRESTED = ownPastKind("justice.arrested-before");
/** A felony conviction before the start. */
export const PAST_CONVICTED = ownPastKind("justice.convicted-before");
/** A prison term begun before the start. */
export const PAST_IMPRISONED = ownPastKind("justice.imprisoned-before");
/** A release from prison before the start. */
export const PAST_RELEASED = ownPastKind("justice.released-before");

/** A prison term served before the start: the day it began and the day of release. */
export interface PrisonTerm {
  from: string;
  to: string;
}

const PAST = pastRows as unknown as Readonly<Record<string, { value: number }>>;
const past = (key: string) => PAST[key]!.value;

/** The age offending is counted from (the youngest band of the arrest age profile). */
const FIRST_AGE = 12;
/** The trait that stands for conscientiousness in the people engine (data/health.json `conscientiousnessTrait`). */
const RELIABILITY_TRAIT = "people-mind-v1:reliability";
/** The income fifth whose hardship is the middle one, for a household the world has no income for. */
const MIDDLE_FIFTH = 2;

/** Household incomes, once per day the past is written. */
const incomesOn = new WeakMap<
  CoreState,
  { date: string; incomes: Map<string, number> }
>();

/** The income fifth of the household the person lives in, as the crime engine reads it (the middle fifth with no household income recorded); every reader of the past reads it here. */
export function fifthOf(
  core: Readonly<CoreState>,
  person: Readonly<PersonState>,
) {
  const state = core as CoreState;
  let held = incomesOn.get(state);
  if (!held || held.date !== core.date) {
    held = { date: core.date, incomes: fullHouseholdIncomes(state) };
    incomesOn.set(state, held);
  }
  const income = held.incomes.get(person.householdId);
  return income === undefined
    ? MIDDLE_FIFTH
    : incomeBandOn(coreAPI(state), income);
}

/** A seeded line: the pull that must build before it happens. */
const lineOf = (rng: SeededRng) => -Math.log(1 - rng.next());

/**
 * A person's first arrest, felony conviction and prison term before
 * `before`, as the days each happened; undefined for someone never arrested.
 */
export function pastArrestOf(
  core: Readonly<CoreState>,
  person: Readonly<PersonState>,
  before: string,
): { arrested: string; convicted?: string; term?: PrisonTerm } | undefined {
  const api = coreAPI(core as CoreState);
  const daysPerYear = api.parameter("daysPerMeanYear");
  const born = makeIsoDate(person.birthDate);
  const last = ageOnDate(born, makeIsoDate(before));
  if (last <= FIRST_AGE) return undefined;
  const rng = new SeededRng(core.seed).fork(`past-arrest:${person.id}`);
  const fifth = fifthOf(core, person);
  // Their own reliability (conscientiousness, -2..2) moves the pull on the log
  // scale: a steadier person is arrested less, a less steady one more.
  const own =
    past("pastArrestStrength") *
    Math.exp(
      -past("pastArrestLogPerReliabilityLevel") *
        (person.traits[RELIABILITY_TRAIT] ?? 0),
    );
  const day = (years: number) =>
    addDays(born, Math.round(years * daysPerYear)) as string;
  // The arrests: the pull, a year at a time at that year's offending weight,
  // reaching one seeded line after another.
  const arrests: string[] = [];
  const lines = rng.fork("arrest");
  let line = lineOf(lines);
  let pull = 0;
  for (let age = FIRST_AGE; age < last; age += 1) {
    const step = own * offendingWeight(age, fifth);
    if (step <= 0) continue;
    while (pull + step >= line) {
      const at = day(age + (line - pull) / step);
      if (at >= before) break;
      arrests.push(at);
      line += lineOf(lines);
    }
    pull += step;
  }
  if (!arrests.length) return undefined;
  const arrested = arrests[0]!;
  // A felony conviction: the record's pull, each arrest on it adding the
  // conviction strength, against the person's own line.
  const convictLine = lineOf(rng.fork("convicted"));
  const perArrest = past("pastConvictionPerArrest");
  const at = arrests.findIndex((_, i) => perArrest * (i + 1) >= convictLine);
  if (at < 0) return { arrested };
  const convicted = addDays(
    makeIsoDate(arrests[at]!),
    Math.round(past("pastConvictionLagYears") * daysPerYear),
  ) as string;
  if (convicted >= before) return { arrested };
  // Prison: the arrests the convicted person had, at the prison strength.
  if (past("pastPrisonPerArrest") * (at + 1) < lineOf(rng.fork("prison")))
    return { arrested, convicted };
  const released = addDays(
    makeIsoDate(convicted),
    Math.round(past("pastPrisonTermYears") * daysPerYear),
  ) as string;
  // Living at home at the start: a term not served by then was not served.
  if (released >= before) return { arrested, convicted };
  return { arrested, convicted, term: { from: convicted, to: released } };
}

/**
 * The likelihood that a person born on `birthDate`, in a household of this
 * income fifth and with these traits, holds a felony conviction from before
 * `on` by the past's own rule: their arrests come one after another at the
 * pull their offending weight builds, and each adds the conviction strength to
 * their record. For readers that count people who have no written past (the
 * counted tiers), as many times as they stand for.
 */
export function pastFelonyLikelihood(
  core: Readonly<CoreState>,
  birthDate: string,
  fifth: number,
  traits: Readonly<Record<string, number>>,
  on: string = core.date,
): number {
  const arrests = pastArrestsExpected(core, birthDate, fifth, traits, on);
  return (
    1 - Math.exp(-arrests * (1 - Math.exp(-past("pastConvictionPerArrest"))))
  );
}

/**
 * The arrests a person of this age, household and reliability has on record
 * by `on`, as the past's rule makes them: their offending weight from 12, a
 * year at a time, at the arrest strength. For readers that weigh a record
 * for people with no written past (a counted defendant's priors).
 */
export function pastArrestsExpected(
  core: Readonly<CoreState>,
  birthDate: string,
  fifth: number,
  traits: Readonly<Record<string, number>>,
  on: string = core.date,
): number {
  const last = ageOnDate(makeIsoDate(birthDate), makeIsoDate(on));
  let weight = 0;
  for (let age = FIRST_AGE; age < last; age += 1)
    weight += offendingWeight(age, fifth);
  return (
    weight *
    past("pastArrestStrength") *
    Math.exp(
      -past("pastArrestLogPerReliabilityLevel") *
        (traits[RELIABILITY_TRAIT] ?? 0),
    )
  );
}

/** The middle income fifth, for a reader with no household to read. */
export const PAST_MIDDLE_FIFTH = MIDDLE_FIFTH;

/** A person's arrest before the start, written once into their own past. */
export function pastJusticeFor(
  core: CoreState,
  people: readonly PersonState[],
  moduleId: string,
  /** The work pass's word on the person's prison term (`prisonTermOf`): only a term their working life leaves room for. */
  termOf: (person: PersonState) => PrisonTerm | undefined,
): void {
  const world = preStartWindowOf(core);
  if (!world) return;
  for (const person of people) {
    if (!person.alive || !ownWindowOf(core, person)) continue;
    if (!wholePastOnce(core, person.id, "justice")) continue;
    // The player is run by the same rule as everyone (owner, Nov 12, 2026,
    // 6:33 p.m.); choosing a past through scenes comes after early access.
    const found = pastArrestOf(core, person, core.startedAt);
    if (!found) continue;
    const term = termOf(person);
    const source = {
      tag: "ESTIMATED" as const,
      asOf: core.date,
      citation:
        "The person's own offending before the start: their age band's arrest strength times their household's hardship, at the arrest, conviction and prison strengths (src/core2/data/past/parameters.json).",
      estimatedFrom:
        "The person's own seeded lines against the pull their age, household and reliability built from 12 to the start.",
    };
    const rows: Omit<HistoryRecord, "moduleId">[] = (
      [
        [PAST_ARRESTED, found.arrested],
        [PAST_CONVICTED, found.convicted],
        [PAST_IMPRISONED, term?.from],
        [PAST_RELEASED, term?.to],
      ] as const
    ).flatMap(([kind, date]) =>
      date
        ? [
            {
              id: `${kind}:${person.id}`,
              date: (date < world.from
                ? grainDate(person, date, world.from)
                : date) as IsoDate,
              kind,
              placeId: person.placeId,
              personIds: [person.id],
              facts: { personId: person.id },
              publicRecord: false,
              source,
            },
          ]
        : [],
    );
    recordPreStartLater(core, moduleId, rows, { person: person.id });
  }
}

/**
 * The life record, part 6 (owner, Nov 8, 2026: "a girlfriend or a car
 * accident"): a serious illness or injury before the start, told as a night
 * in hospital, written when a person is opened. Each year from the adult age
 * to the start, their own causes build a pull against their own seeded line
 * (every adult's pull, and more for each condition they held that year, by
 * the health engine's one rule); a pull that reaches it is a stay, and a new
 * line begins. The strengths are fitted; no published share is read.
 * The most recent stay is told, with how many there were. Seeded generation
 * of what happened to them before the world opened; no roll decides what
 * anyone does, and no pregnancy is told (owner, Oct 20).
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
import { CONDITION_PACK, conditionsHeld } from "./condition-pack";
import healthJson from "./data/health.json" with { type: "json" };
import { fifthOf, PAST_MIDDLE_FIFTH } from "./past-justice";
import { coreAPI } from "./state";
import { stopgap } from "./stopgaps";
import type { HistoryRecord } from "./pre-start";
import type { CoreState, IsoDate, PersonState } from "./types";

/** A night or more in hospital before the start, for an illness or injury. */
export const PAST_HOSPITAL_STAY = ownPastKind("health.hospital-stay");

const PAST = pastRows as unknown as Readonly<Record<string, { value: number }>>;
const past = (key: string) => PAST[key]!.value;
const HEALTH = healthJson as unknown as {
  readonly conscientiousnessTrait: string;
  readonly behaviorConditions: readonly {
    readonly key: string;
    readonly logOddsPerLevelParameter: string;
  }[];
};

/** The pack's conditions an adult can hold (not those of birth or childhood). */
const ADULT_CONDITIONS = new Set(
  CONDITION_PACK.filter((row) => !row.infant && !row.childhood).map(
    (row) => row.key,
  ),
);

/**
 * A person's yearly pull toward a night in hospital at each age from the
 * adult age `from` to `last`: the pull every adult carries (an injury, a
 * sudden illness), growing with age, and each adult condition they hold at that age by the health
 * engine's one rule (condition-pack.ts: their own line against their age,
 * household income fifth and conscientiousness) adds its own.
 */
export function hospitalStayPulls(
  core: CoreState,
  person: Readonly<PersonState>,
  from: number,
  last: number,
): number[] {
  const api = coreAPI(core);
  const causes = {
    incomeFifthsBelowMiddle: PAST_MIDDLE_FIFTH - fifthOf(core, person),
    conscientiousness: person.traits[HEALTH.conscientiousnessTrait] ?? 0,
  };
  const slopes = new Map(
    HEALTH.behaviorConditions.map((row) => [
      row.key,
      api.parameter(row.logOddsPerLevelParameter),
    ]),
  );
  const pulls: number[] = [];
  for (let age = from; age < last; age += 1) {
    const held = conditionsHeld(core.seed, person.id, age, causes, slopes);
    let conditions = 0;
    for (const row of held) if (ADULT_CONDITIONS.has(row.key)) conditions += 1;
    pulls.push(
      past("pastHospitalStayPullPerYear") *
        Math.exp(past("pastHospitalStayLogPerYearOfAge") * (age - from)) +
        past("pastHospitalStayPullPerCondition") * conditions,
    );
  }
  return pulls;
}

/** The stays a person's lines give them before `before`: each one's age. */
export function hospitalStayAges(
  core: CoreState,
  person: Readonly<PersonState>,
  before: string,
): number[] {
  const adult = coreAPI(core).parameter("votingAge");
  const last = ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(before));
  const rng = new SeededRng(core.seed).fork(`past-hospital:${person.id}`);
  // Each stay's seeded line: the pull that must build before it.
  const lineOf = (stay: number) =>
    -Math.log(1 - rng.fork(`stay:${stay}`).next());
  const ages: number[] = [];
  let line = lineOf(0);
  let pull = 0;
  hospitalStayPulls(core, person, adult, last).forEach((year, at) => {
    pull += year;
    for (; pull >= line; line = lineOf(ages.length)) {
      ages.push(adult + at);
      pull -= line;
    }
  });
  return ages;
}

/** A person's most recent stay before the start, written once into their own past. */
export function pastHealthFor(
  core: CoreState,
  people: readonly PersonState[],
  moduleId: string,
): void {
  const world = preStartWindowOf(core);
  if (!world) return;
  const daysPerYear = coreAPI(core).parameter("daysPerMeanYear");
  for (const person of people) {
    if (!person.alive || !ownWindowOf(core, person)) continue;
    if (!wholePastOnce(core, person.id, "health")) continue;
    // stopgapId: SG-HIST-past-hospital-age-only
    stopgap("SG-HIST-past-hospital-age-only", core);
    const ages = hospitalStayAges(core, person, core.startedAt);
    const age = ages.at(-1);
    if (age === undefined) continue;
    const day = addDays(
      makeIsoDate(person.birthDate),
      Math.round((age + 0.5) * daysPerYear),
    );
    const row: Omit<HistoryRecord, "moduleId"> = {
      id: `${PAST_HOSPITAL_STAY}:${person.id}`,
      // Before the world's window, the birthday in its year; inside it, its
      // own day; never on or after the start.
      date: (day >= core.startedAt
        ? addDays(makeIsoDate(core.startedAt), -1)
        : day < world.from
          ? grainDate(person, day, world.from)
          : day) as IsoDate,
      kind: PAST_HOSPITAL_STAY,
      placeId: person.placeId,
      personIds: [person.id],
      facts: {
        personId: person.id,
        age,
        stays: ages.length,
      },
      publicRecord: false,
      source: {
        tag: "ESTIMATED",
        asOf: core.date,
        citation:
          "The person's own causes: every adult's yearly pull toward a night in hospital and each adult condition they held that year (src/core2/data/past/parameters.json pastHospitalStayPullPerYear and pastHospitalStayPullPerCondition, fitted).",
        estimatedFrom:
          "The person's own seeded lines against that yearly pull, from the adult age to the start; the most recent stay is told.",
      },
    };
    recordPreStartLater(core, moduleId, [row], { person: person.id });
  }
}

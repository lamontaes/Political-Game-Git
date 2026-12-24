/**
 * What is true when a new term's President stands up to speak, read from the
 * world's own records: how the election went, how the last term went, which
 * party holds Congress, what a disaster did, and what the President stands
 * for. Each answer keeps the ids of the records it came from. The picker
 * (inaugural-speech.ts) may use only what is answered here, so nothing in the
 * speech is made up for it. A part that needs something no record holds is
 * never said.
 */
import inauguralData from "./data/inaugural.json" with { type: "json" };
import speechOutlines from "./data/speech-outlines.json" with { type: "json" };
import { P } from "../core2/parameters";
import { markWordsStopgap } from "../core2/stopgaps";
import { partySide } from "../core2/party-sides";
import { coreStateName } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import { presidencyRaces } from "../core2/past";
import { nationalEvents } from "../core2/modules/national-events";
import type { NationalEventRow } from "../core2/national-disaster-record";
import {
  officialsIn,
  PRESIDENT_FACT,
  type OfficialRow,
} from "../core2/modules/officials";
import { joinList } from "../english/bill-names";
import {
  INAUGURAL_WORDS,
  type Hazard,
  type StandSide,
  type Trouble,
} from "../english/inaugural-words";
import { capitalized } from "../english/plain-words.mjs";
import { pronounSetOfGender, pronounWords } from "../english/pronoun-words";
import { formerPresidentName, pastTown } from "../core2/past-bodies";
import { factsMadeWith } from "./life-news";
import {
  macroHistory,
  standsAt,
  subjectOf,
  type Stand,
} from "./speech-outline";

interface Tunable {
  readonly value: number;
}
const NUMBERS = inauguralData.numbers as Readonly<Record<string, Tunable>>;
/** A number of the speech's own table (src/director/data/inaugural.json `numbers`). */
export function speechNumber(key: string): number {
  const row = NUMBERS[key];
  if (!row) throw new Error(`The opening speech has no number called ${key}`);
  return row.value;
}

/** A stand as the President would speak on it. */
export interface SpokenStand {
  readonly question: string;
  /** What they mean to do about the law as it is today. */
  readonly side: StandSide;
  readonly stand: Stand;
}

/** Everything the speech may say, and the records it stands on. */
export interface InauguralFacts {
  readonly traits: Readonly<Record<string, number>>;
  /** What is true, by the name a part asks for it, with the records that say so. */
  readonly holds: ReadonlyMap<string, readonly string[]>;
  readonly trouble: readonly Trouble[];
  readonly stands: readonly SpokenStand[];
  /** How far the President's own causes and temperament pull toward each question. */
  readonly pull: ReadonlyMap<string, number>;
  /** What the first term did, strongest first: the question, and whether they made, ended, kept or held it off. */
  readonly firstTerm: readonly {
    readonly question: string;
    readonly record: "made" | "ended";
  }[];
  /** The words the slots of a part say. */
  readonly fills: Readonly<Record<string, string>>;
  /** The disaster it may speak of. */
  readonly hazard: Hazard | null;
}

/** The hazard as the words file names it. */
const HAZARD_WORD: Readonly<Record<string, Hazard>> = {
  flood: "floods",
  storm: "storms",
  wildfire: "wildfires",
};

const PULLS = speechOutlines.subjectPull as Readonly<
  Record<string, string | readonly string[]>
>;

/** How far the recorded traits lean toward some facets, from -1 to 1. */
export function lean(
  traits: Readonly<Record<string, number>>,
  facets: readonly string[],
): number {
  const sum = facets.reduce(
    (all, key) => all + (traits[key] ?? P.zero),
    P.zero,
  );
  return sum / (facets.length * P.two);
}

/** The keys of a count, the largest first. */
const mostFirst = (counts: ReadonlyMap<string, number>): string[] =>
  [...counts.keys()].sort(
    (a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b),
  );

/** The disaster of a span of days that damaged the most homes, by its kind. */
function worstDisaster(rows: readonly NationalEventRow[]): {
  hazard: Hazard;
  states: readonly string[];
  ids: readonly string[];
} | null {
  const homes = new Map<string, number>();
  for (const row of rows)
    homes.set(row.hazard, (homes.get(row.hazard) ?? P.zero) + row.damagedHomes);
  const [worst] = mostFirst(homes);
  if (!worst || homes.get(worst)! < speechNumber("leastHomes")) return null;
  const hazard = HAZARD_WORD[worst];
  if (!hazard) throw new Error(`The opening speech has no word for a ${worst}`);
  const hit = rows.filter((row) => row.hazard === worst);
  const byState = new Map<string, number>();
  for (const row of hit)
    byState.set(
      row.stateKey,
      (byState.get(row.stateKey) ?? P.zero) + row.damagedHomes,
    );
  const states = mostFirst(byState).slice(P.zero, speechNumber("mostPlaces"));
  return {
    hazard,
    states,
    ids: hit
      .filter((row) => states.includes(row.stateKey))
      .map((row) => row.id),
  };
}

const stateName = (key: string): string => {
  const name = coreStateName(key.replace(/^US-/, ""));
  if (!name) throw new Error(`No name for the state ${key}`);
  return name;
};

/** What the last term did to jobs, prices and pay, from the country's own months. */
function lastTerm(core: CoreState, since: string) {
  const months = macroHistory(core);
  const end = months.at(-P.one);
  const start = months.find(
    (row) => row.month >= since.slice(P.zero, "YYYY-MM".length),
  );
  if (!end || !start || start === end || !start.priceIndex || !end.priceIndex)
    throw new Error(`No record of the economy since ${since}`);
  const grew = (to: number, from: number) =>
    (to / from - P.one) * coreAPI(core).parameter("macroHundred");
  return {
    jobless: end.unemploymentPct - start.unemploymentPct,
    moreJobs: end.payrollJobsThousands > start.payrollJobsThousands,
    payAhead:
      grew(end.hourlyEarnings, start.hourlyEarnings) -
      grew(end.priceIndex, start.priceIndex),
    ids: [start.id, end.id],
  };
}

/** Everything the President's opening speech may say in this world today. */
export function inauguralFacts(
  core: CoreState,
  president: PersonState,
  official: OfficialRow,
): InauguralFacts {
  const api = coreAPI(core);
  const holds = new Map<string, readonly string[]>();
  const hold = (key: string, ...ids: readonly string[]) => holds.set(key, ids);
  const fills: Record<string, string> = {};
  const words = INAUGURAL_WORDS.fills;

  // The election that put them here, and the one before it.
  if (!official.termYears)
    throw new Error("The President's term has no length");
  const { now: race, before } = presidencyRaces(core, official.termYears);
  const second = race.personTerms > P.one;
  const half = P.one / P.two;
  hold(second ? "term2" : "term1", race.id);
  hold(race.winnerShare < half ? "now.fewer" : "now.more", race.id);
  if (second)
    hold(before.winnerShare < half ? "then.fewer" : "then.more", before.id);
  else
    hold(
      race.incumbentRan
        ? "beat"
        : race.partyTerms > P.one
          ? "open.same"
          : "open.other",
      race.id,
    );
  if (race.winnerShare >= half && race.winnerShare < speechNumber("closeShare"))
    hold("close", race.id);
  if (race.noMajority) hold("nomajority", race.id);
  fills.before = words.before[second ? "term2" : "term1"];
  // A first term began by taking over from somebody, and the speech names them.
  if (!second) {
    hold("former", before.id);
    fills.former = formerPresidentName(
      api,
      pastTown(api, core.seed),
      before.presidentId,
    ).familyName;
  }

  // Who holds Congress: the President's own party against everyone else.
  const side = partySide(official.party);
  const lead = (seat: string) => {
    const rows = officialsIn(api, seat);
    const own = rows.filter((row) => partySide(row.party) === side).length;
    return own - (rows.length - own);
  };
  const house = lead("US:us-house");
  const senate = lead("US:us-senate");
  if (senate === P.zero) hold("congress.tied", official.id);
  else if (house !== P.zero)
    hold(
      house > P.zero && senate > P.zero
        ? "congress.own"
        : house < P.zero && senate < P.zero
          ? "congress.other"
          : "congress.split",
      official.id,
    );
  const [ours, theirs] =
    house > P.zero ? [words.house, words.senate] : [words.senate, words.house];
  Object.assign(fills, {
    ours,
    theirs,
    Ours: capitalized(ours),
  });

  // How the last term went for work, prices and pay.
  const run = lastTerm(core, before.termStart);
  const least = speechNumber("runLeast");
  const trouble: Trouble[] = [
    ...(run.jobless >= least ? (["jobs"] as const) : []),
    ...(-run.payAhead >= least ? (["prices"] as const) : []),
  ];
  if (trouble.length) hold("trouble", ...run.ids);
  if (trouble.length > P.one) hold("trouble.both", ...run.ids);
  else if (trouble.length) hold(`trouble.${trouble[P.zero]!}`, ...run.ids);
  else if (-run.jobless >= least && run.moreJobs) hold("good", ...run.ids);
  else hold("calm", ...run.ids);
  if (run.payAhead > P.zero && !trouble.length) hold("pay.ahead", ...run.ids);
  const worst = trouble.length > P.one ? "calm" : (trouble[P.zero] ?? "calm");
  fills["the-fix"] = words["the-fix"][worst];
  fills["good-idea"] = words["good-idea"][trouble[P.zero] ?? "calm"];

  // What they did before.
  const prior = factsMadeWith(core, president.id as PersonId).find(
    (row) => row.kind === PRESIDENT_FACT.priorOffice,
  );
  const office = prior?.facts?.office;
  const PRIOR: Readonly<Record<string, string>> = {
    "vice-president": "prior.vp",
    governor: "prior.governor",
    "us-senate": "prior.senate",
    cabinet: "prior.cabinet",
  };
  if (office && !PRIOR[office])
    throw new Error(
      `The opening speech has no words for having been ${office}`,
    );
  hold(office ? PRIOR[office]! : "prior.none", prior?.id ?? official.id);

  // The Vice President, new or the same one.
  const vice = officialsIn(api, "US:vice-president")[P.zero];
  const vicePerson = vice ? core.people.get(vice.id) : undefined;
  if (vice && vicePerson) {
    hold(
      second && vice.serviceStart <= before.termStart ? "vp.same" : "vp.new",
      vice.id,
    );
    const said = pronounWords(
      vicePerson.looks?.pronouns ??
        pronounSetOfGender(vicePerson.looks?.gender),
    );
    fills.vp = vicePerson.familyName;
    fills["vp-state"] = stateName(vice.stateKey);
    fills["vp-they"] = said?.lower ?? words.they.lower;
    fills["vp-them"] = said?.object ?? words.they.object;
    fills["vp-thinks"] = said ? words.thinks.one : words.thinks.they;
  }

  // A disaster this month, else the worst of last year.
  const events = nationalEvents(api).filter((row) => row.date <= core.date);
  // stopgapId: SG-WORDS-inaugural-no-disaster-yet
  if (!events.length) markWordsStopgap("SG-WORDS-inaugural-no-disaster-yet");
  const monthStart = `${core.date.slice(P.zero, "YYYY-MM".length)}-01`;
  const thisMonth = worstDisaster(
    events.filter((row) => row.date >= monthStart),
  );
  const year = Number(core.date.slice(P.zero, "YYYY".length)) - P.one;
  const lastYear = thisMonth
    ? null
    : worstDisaster(events.filter((row) => row.date.startsWith(`${year}-`)));
  const disaster = thisMonth ?? lastYear;
  if (disaster) {
    hold("disaster", ...disaster.ids);
    hold(thisMonth ? "dis.month" : "dis.year", ...disaster.ids);
    hold(`hz.${disaster.hazard}`, ...disaster.ids);
    if (vice && disaster.states.includes(vice.stateKey))
      hold("vp.from", vice.id, ...disaster.ids);
    const where = joinList(disaster.states.map(stateName), "and");
    fills.where = where;
    fills.hit = words.hit.replace("{where}", where);
    fills["home-hit"] = INAUGURAL_WORDS.disasters[disaster.hazard].home;
    fills.scene = INAUGURAL_WORDS.disasters[disaster.hazard].scene;
    for (const key of ["this-months", "last-years", "Last-years"] as const)
      fills[key] = words[key].replace("{disaster}", disaster.hazard);
  }

  // What they stand for on the questions the speech has words on.
  const stands = standsAt(api, official, "federal", "US")
    .filter(
      (row) =>
        INAUGURAL_WORDS.named.has(row.question) &&
        Math.abs(row.stance) >= speechNumber("leastStand"),
    )
    .map((stand): SpokenStand => ({
      question: stand.question,
      side:
        stand.stance > P.zero
          ? stand.law.inForce
            ? "keep"
            : "want"
          : stand.law.inForce
            ? "undo"
            : "wont",
      stand,
    }));
  const pull = new Map(
    stands.map(({ question, stand }) => {
      const facets = PULLS[subjectOf(question) ?? ""];
      return [
        question,
        Number(stand.signature) * speechNumber("signatureWeight") +
          (Array.isArray(facets)
            ? Math.max(P.zero, lean(president.traits, facets as string[]))
            : P.zero) *
            speechNumber("subjectWeight"),
      ];
    }),
  );
  // A law that changed the way they wanted while they were President.
  const firstTerm = second
    ? stands
        .filter(
          ({ side: at, stand }) =>
            (at === "keep" || at === "wont") &&
            stand.law.since >= before.termStart,
        )
        .sort(
          (a, b) =>
            Math.abs(b.stand.stance) - Math.abs(a.stand.stance) ||
            a.question.localeCompare(b.question),
        )
        .map(({ question, side: at }) => ({
          question,
          record: at === "keep" ? ("made" as const) : ("ended" as const),
        }))
    : [];
  return {
    traits: president.traits,
    holds,
    trouble,
    stands,
    pull,
    firstTerm,
    fills,
    hazard: disaster?.hazard ?? null,
  };
}

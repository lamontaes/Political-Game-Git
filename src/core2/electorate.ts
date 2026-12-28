/**
 * The electorate the world doesn't name, in one engine (owner, Oct 14, 2026):
 * the town's counted residents (two-level population) each vote from their
 * own record (age, traits, work hours, place in the town's lean order)
 * without being filled in as a full person, and every place outside them (the
 * rest of a county, district or state, other states) is counted on the same
 * engine at a coarser level: the town's counted voters re-placed on that
 * place's own lean and weighted to its eligible voters
 * (`electorate-places.ts`). Filled-in residents are full people and vote
 * through the named route. See docs/design/electorate-one-model.md.
 */
import {
  groupAgreement,
  groupStance,
  type StanceProfile,
  registerCountedPeople,
  registerViewLeans,
} from "./campaign-views";
import { campaignParameter, type Stance } from "./campaign-data";
import {
  appealOfShare,
  candidateReasons,
  electorateParameter,
  type CandidateInputs,
  type CandidateReasons,
  type RaceConditions,
} from "./electorate-inputs";
import { wholeShares } from "./kernel/deterministic-math";
import { interestOf, turnoutRule } from "./turnout";
import type { ElectoratePlace } from "./electorate-places";
import { placeStateKey } from "./place-map";
import { residentsRuntime } from "./residents-reads";
import { countedLean, viewOf } from "./modules/views-reads";
import { VIEWS_MODULE_ID } from "./modules/views-constants";
import { VIEWS_KEYS } from "./views-keys";
import viewsData from "./data/views/views.json" with { type: "json" };
import { coreAPI } from "./state";
import { reportOutcome } from "./trait-decisions";
import { traitProbe } from "./trait-decisions";
import type { GroupQuartersType } from "./group-quarters-types";
import type { CoreState } from "./types";
import {
  countedResidents,
  eachCountedResident,
  inIdOrder,
} from "./elections-reads";
export { countedResidents } from "./elections-reads";

export interface CountedVoter {
  readonly id: string;
  readonly birthDate: string;
  readonly placeId: string;
  /** The household they belong to (their faith and education are read from it). */
  readonly householdId: string;
  readonly traits: Readonly<Record<string, number>>;
  /** Scheduled weekly work, from their recorded commitments. */
  readonly weeklyMinutes: number;
  /** The highest hourly pay of their open work commitments; zero with no work. */
  readonly hourlyMinor: number;
  /** Real voters this record stands for (its household's weight; one where the town opened at its own count). */
  readonly weight: number;
  /** How active they are in a party, 0 to 1 (absent where they take no part). */
  readonly partyActivity?: number;
  /** The county employer they own, where they own one. */
  readonly ownedEmployerId?: string;
  /** Whole years their household has lived in its place (absent where unrecorded). */
  readonly yearsInPlace?: number;
  /** The sampled county employer they work at, where the county's sample holds one. */
  readonly employerId?: string;
  /** The group-quarters type of their room (a cell, a dormitory, a nursing-home room); absent for a household member. */
  readonly quarters?: GroupQuartersType;
}

/** The state key of the world's own town ("US-MA"), the home of its counted people. */
function townStateKey(core: CoreState): string {
  return placeStateKey(core.placeMetadata?.placeKey ?? "") ?? "";
}

/** A counted resident's survey cell (see `surveyCell`): their state's, falling back to the nation's where the survey has no state sample. */
export function countedSurveyCell(
  core: CoreState,
  voter: Pick<CountedVoter, "placeId" | "birthDate">,
) {
  return surveyCell(
    voter.placeId,
    voter.birthDate,
    core.startedAt,
    townStateKey(core),
  );
}

/**
 * One place's counted residents still counted, in the same id order as
 * `countedResidents`: their birth date and the real people their record
 * stands for, for a reader that needs no more than that.
 */
export function countedResidentsOf(
  core: CoreState,
  placeId: string,
): readonly Pick<CountedVoter, "id" | "birthDate" | "weight">[] {
  const counted = residentsRuntime(core)?.store;
  const walked: Pick<CountedVoter, "id" | "birthDate" | "weight">[] = [];
  const slot = new Int32Array(counted?.memberCount ?? 0).fill(-1);
  eachCountedResident(core, (store, h, m, id) => {
    if (store.text(store.placeIx[m]!) !== placeId) return;
    walked.push({ id, birthDate: store.born[m]!, weight: store.weightOf(h) });
    slot[m] = walked.length - 1;
  });
  return inIdOrder(counted, walked, slot);
}

/**
 * A custom world's politics settings (recorded in `worldSettings`): the
 * shift of the town's lean (-1 left to +1 right) and the turnout setting,
 * which divides every voter's cost of voting. A real world has neither.
 */
export function customPolitics(core: CoreState): {
  readonly leanShift: number;
  readonly turnout: number;
} {
  const raw = core.placeMetadata.worldSettings;
  if (typeof raw !== "string" || !raw) return { leanShift: 0, turnout: 1 };
  const politics = (
    JSON.parse(raw) as {
      politics?: { leanShift?: number; turnout?: number };
    }
  ).politics;
  return {
    leanShift: politics?.leanShift ?? 0,
    turnout: politics?.turnout ?? 1,
  };
}

/**
 * A custom world's strength for one party (`politics.partyStrength`, a
 * multiplier by party name): how hard that party's label pulls a voter whose
 * lean favors it. A name matches the party's label whether or not "Party" is
 * written; no setting, or no match, is 1.
 */
export function partyStrength(core: CoreState, party: string | null): number {
  const raw = core.placeMetadata.worldSettings;
  if (!party || typeof raw !== "string" || !raw) return 1;
  const strengths = (
    JSON.parse(raw) as {
      politics?: { partyStrength?: Readonly<Record<string, number>> };
    }
  ).politics?.partyStrength;
  if (!strengths) return 1;
  const label = party.toLowerCase();
  for (const [name, value] of Object.entries(strengths)) {
    const key = name.toLowerCase().replace(/\s*party$/, "");
    if (
      key &&
      (label === key ||
        label.startsWith(`${key} `) ||
        label === name.toLowerCase())
    )
      return value;
  }
  return 1;
}

/** Let the counted residents rank with the full people for lean. */
export function registerElectorate(core: CoreState): void {
  registerCountedPeople(core.people, () => countedResidents(core));
  // Where PEOPLE's views engine runs, a full person's lean is their own
  // view; a counted resident's is their survey cell's (state, age,
  // education and faith) spread by their personality.
  if (!core.modules.has(VIEWS_MODULE_ID)) return;
  const api = coreAPI(core);
  const counted = new Map<string, CountedVoter>();
  registerViewLeans(core.people, (person) => {
    if (core.people.has(person.id)) return viewOf(api, person.id)?.lean ?? 0;
    if (!counted.size)
      for (const row of countedResidents(core)) counted.set(row.id, row);
    const row = counted.get(person.id);
    if (!row) return 0;
    // One formula for both tiers: the lean the views engine gives the record
    // (the one it keeps when they are filled in), not a survey-cell stand-in.
    return countedLean(api, row);
  });
}

const MIN_CELL = (
  viewsData.parameters as unknown as Record<string, { value: number }>
).minimumCellRespondents!.value;
const cells = new Map<
  string,
  { mean: number; sd: number; engagement?: number }
>();
/** Each age's survey band. */
const bandByAge = new Map<number, string>();
/**
 * A counted resident's survey cell: their state's CES 2024 spread at their
 * age (the state's whole spread where the age cell is thin, the nation's
 * where the survey has no state sample), shared by everyone of that age.
 */
function surveyCell(
  placeId: string,
  birthDate: string,
  date: string,
  townState: string,
): { mean: number; sd: number; engagement?: number } {
  // The town's own counted households keep their governing unit's place id,
  // which the place lookup may not know: they are the town's people, in its state.
  const key = placeStateKey(placeId) ?? townState;
  const state = key ? key.slice(key.lastIndexOf("-") + 1) : "";
  const age =
    Number(date.slice(0, 4)) -
    Number(birthDate.slice(0, 4)) -
    (date.slice(5) < birthDate.slice(5) ? 1 : 0);
  let band = bandByAge.get(age);
  if (band === undefined) {
    band =
      VIEWS_KEYS.ageBands.find((b) => {
        const [low, high] = b.split("-");
        return age >= Number(low) && (high === "plus" || age <= Number(high));
      }) ?? VIEWS_KEYS.ageBands[0]!;
    bandByAge.set(age, band);
  }
  const id = `${state}:${band}`;
  let cell = cells.get(id);
  if (!cell) {
    const row = VIEWS_KEYS.states[state];
    const byAge = row?.byAge[band];
    cell = row
      ? byAge && byAge.n >= MIN_CELL
        ? byAge
        : row
      : VIEWS_KEYS.national;
    cells.set(id, cell);
  }
  return cell;
}

/**
 * How closely a voter follows politics (CES 2024 news interest, 0 to 1),
 * where PEOPLE's views engine runs: a full person's own, a counted
 * resident's survey cell's (state and age). Null without the engine.
 */
export function engagementOf(
  core: CoreState,
  voter: {
    readonly id: string;
    readonly birthDate?: string;
    readonly placeId?: string;
  },
): number | null {
  if (!core.modules.has(VIEWS_MODULE_ID)) return null;
  if (core.people.has(voter.id))
    return viewOf(coreAPI(core), voter.id)?.engagement ?? null;
  if (!voter.birthDate || !voter.placeId) return null;
  const cell = surveyCell(
    voter.placeId,
    voter.birthDate,
    core.startedAt,
    townStateKey(core),
  ) as {
    engagement?: number;
  };
  return cell.engagement ?? VIEWS_KEYS.national.engagement ?? null;
}

/** The nation's average engagement. */
export const NATIONAL_ENGAGEMENT = VIEWS_KEYS.national.engagement ?? 0;

/**
 * The center turnout reads a voter's engagement against: their own state's
 * average, so that following politics closely sets who in a place turns out
 * more (the old against the young, the engaged against the rest) while a
 * state's own turnout comes from its people's record (the habit seeded from
 * the state's CPS turnout), not from its survey level of news interest, which
 * does not line up with it (Mississippi follows the news least of any state
 * and votes above the national figure). The nation's where the survey has no
 * state.
 */
export function townEngagementCenter(core: CoreState): number {
  const key = townStateKey(core);
  const usps = key ? key.slice(key.lastIndexOf("-") + 1) : "";
  return VIEWS_KEYS.states[usps]?.engagement ?? NATIONAL_ENGAGEMENT;
}

/**
 * What a counted voter can know of one candidate on a ballot: the party
 * label, the candidate's public standing (appeal on the lean scale), and, for
 * the town's own people, how well known the candidate is in town and for
 * what.
 */
export interface CountedFieldEntry {
  readonly id: string;
  readonly side: number;
  /** Where a party off the two national sides stands on the lean scale; read only where set (`CandidateInputs.position`). */
  readonly position?: number;
  /** How much of a voter's party appeal the party holds (0 to 1); read only with `position`, 1 where absent. */
  readonly pull?: number;
  readonly isIncumbent: boolean;
  /** Public standing every voter in the race sees, appeal units. */
  readonly standing: number;
  /** Standing felt only in the town and the place around it (its jobs and crime). */
  readonly localStanding: number;
  /** The share of the town's named adults who have heard of the candidate. */
  readonly recognition: number;
  readonly platform: readonly Stance[];
  /**
   * A reported scandal as the town received it: the penalty in appeal units
   * times the share of the town's named adults the story reached (0 where
   * none was reported). A named voter reads their own knowledge instead.
   */
  readonly scandal?: number;
  /**
   * What the candidate's place on each form of the printed ballot brings,
   * appeal units (the first-listed edge); one form unless the law rotates
   * names (`ballot-order.ts`).
   */
  readonly ballotCues?: readonly number[];
  /**
   * Where the race's public standing already carries the average incumbency
   * advantage (a partisan state or federal race), the town's average
   * incumbent side of its adults' traits: each voter's own is read against
   * it, so their traits move them around that advantage, not on top of it.
   */
  readonly incumbentLeanCenter?: number;
  /** The groups that backed the candidate, as a counted voter who shares each one's cause hears it. */
  readonly endorsed?: readonly EndorsedBy[];
  /**
   * The candidate stands for the party that holds the seat: a counted place's own
   * conditions (`RacePlace.ownConditions`) are laid to it, as the town's are to its holder.
   */
  readonly holdsSeat?: boolean;
}

/**
 * A group's endorsement as the counted electorate hears it: the stance it
 * stood on, and the warmth it brings a voter who holds that stance fully.
 */
export interface EndorsedBy {
  readonly question: string;
  readonly position: number;
  readonly warmth: number;
}

/**
 * What the groups that backed each candidate bring a counted voter: each
 * group's warmth (`EndorsedBy`) by how firmly the voter holds the stance it
 * stood on, nothing where they hold the other side. Undefined where no group
 * backed anyone on the ballot.
 */
export function countedEndorsed(
  lean: number,
  field: readonly CountedFieldEntry[],
  profile: StanceProfile | null | undefined,
): Readonly<Record<string, number>> | undefined {
  let out: Record<string, number> | undefined;
  for (const entry of field)
    for (const by of entry.endorsed ?? []) {
      const holds = groupStance(lean, by.question, profile) * by.position;
      if (holds > 0)
        (out ??= {})[entry.id] = (out?.[entry.id] ?? 0) + by.warmth * holds;
    }
  return out;
}

/** One counted voter's appeal for a candidate, with its parts. */
export interface CountedAppeal {
  readonly total: number;
  /** The candidate's party side against the voter's own lean. */
  readonly party: number;
  /** The candidate's public standing (incumbency, record, economy...). */
  readonly standing: number;
  /** Being known in town, and for what. */
  readonly recognition: number;
  /** The incumbent side of the voter's traits. */
  readonly incumbent: number;
  /** The candidate's place on the printed ballot. */
  readonly ballot: number;
  /** A reported scandal, as far as the news reached the town and the voter trusts it. */
  readonly scandal: number;
  /** Their own "yes" at the candidate's door, as far as it still holds. */
  readonly pledge: number;
  /** What the record's decided cases left them feeling toward the candidate, as the share of the record who brought them. */
  readonly warmth?: number;
  /** What the groups whose cause they share brought them by backing the candidate (`countedEndorsed`). */
  readonly endorsed?: number;
  /** What the held yes adds beyond its weight so it keeps the candidate ahead (`liftHeldPledges`); 0 where none holds. */
  readonly pledgeLift?: number;
}

/**
 * A door "yes" that still holds decides the voter's choice in proportion to
 * how far it holds (owner, Oct 29: a yes at the door is near-binding), on a
 * sliding scale with no threshold: the pledged candidate's total is lifted by
 * `holds` times the gap to the best rival's total without any pledge, so a
 * yes held in full keeps its candidate ahead by the pledge weight whatever
 * the other reasons sum to, a yes half held closes half the gap, and one
 * fully doubted adds nothing. The one rule for a named voter's appeal
 * (voting.ts) and a counted voter's (`countedAppeal`), read by each after its
 * totals are summed. `pledge` is the weight times how far the yes holds.
 */
export function liftHeldPledges(
  appeal: Record<
    string,
    { total: number; pledge?: number; pledgeLift?: number }
  >,
  /** The door-pledge weight, when the caller has already read it for a whole count. */
  doorPledgeWeight: number = campaignParameter("doorPledgeWeight"),
): void {
  const weight = doorPledgeWeight;
  if (!(weight > 0)) return;
  for (const id in appeal) {
    const own = appeal[id]!;
    const holds = Math.min(1, (own.pledge ?? 0) / weight);
    if (holds <= 0) continue;
    let rival = -Infinity;
    for (const other in appeal)
      if (other !== id)
        rival = Math.max(
          rival,
          appeal[other]!.total - (appeal[other]!.pledge ?? 0),
        );
    const gap = rival - (own.total - (own.pledge ?? 0));
    own.pledgeLift = gap > 0 ? holds * gap : 0;
  }
  // Apply after every candidate's lift is read from the pledge-free totals.
  for (const id in appeal) {
    const own = appeal[id]!;
    if (own.pledgeLift) own.total += own.pledgeLift;
  }
}

/**
 * A counted voter's appeal for each candidate, from what the ballot and the
 * town tell them: the party label against their own lean, each candidate's
 * public standing, how well known each is in town with the platform they're
 * known for (the town's own people only), and the incumbent side of their
 * traits.
 */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** The two campaign weights a counted voter's appeal reads. */
export interface AppealWeights {
  readonly doorPledge: number;
  readonly countedRecognition: number;
}

/** Read both from the campaign parameter table now. */
export function appealWeights(): AppealWeights {
  return {
    doorPledge: campaignParameter("doorPledgeWeight"),
    countedRecognition: campaignParameter("countedRecognitionWeight"),
  };
}

/** A record of an appeal's parts before they are read, in the order every appeal holds them. */
function blankAppeal(): CountedAppeal {
  return {
    total: 0,
    party: 0,
    standing: 0,
    recognition: 0,
    incumbent: 0,
    ballot: 0,
    scandal: 0,
    pledge: 0,
    warmth: 0,
    endorsed: 0,
  };
}

/**
 * One candidate's appeal to a counted voter, part by part, written into `out` (`countedAppeal`):
 * the total is returned too, for a count that reads nothing else.
 */
function appealParts(
  entry: CountedFieldEntry,
  lean: number,
  where: Parameters<typeof countedAppeal>[2],
  weights: AppealWeights,
  out: Mutable<CountedAppeal>,
): number {
  const party =
    entry.position === undefined
      ? lean * entry.side
      : (entry.pull ?? 1) * (1 - Math.abs(lean - entry.position));
  const standing =
    entry.standing +
    (where.local ? entry.localStanding : 0) +
    (entry.holdsSeat ? (where.ownConditions ?? 0) : 0);
  const recognition = where.inTown
    ? entry.recognition *
      (weights.countedRecognition +
        groupAgreement(lean, entry.platform, where.profile))
    : 0;
  const incumbent = entry.isIncumbent
    ? where.incumbentLean - (entry.incumbentLeanCenter ?? 0)
    : 0;
  const cues = entry.ballotCues;
  const ballot = cues?.length
    ? cues[(where.ballotForm ?? 0) % cues.length]!
    : 0;
  // A local outlet's story reaches only the town's own people.
  const scandal = where.inTown ? -(entry.scandal ?? 0) * (where.trust ?? 1) : 0;
  // Their own word at the door (owner, Oct 29: a "yes" is near-binding).
  const pledge = weights.doorPledge * (where.pledges?.[entry.id] ?? 0);
  const warmth = where.warmths?.[entry.id] ?? 0;
  // The groups whose cause they share that backed the candidate (a group
  // reaches its town's own people).
  const endorsed = where.inTown ? (where.endorsed?.[entry.id] ?? 0) : 0;
  const total =
    party +
    standing +
    recognition +
    incumbent +
    ballot +
    scandal +
    pledge +
    warmth +
    endorsed;
  out.total = total;
  out.party = party;
  out.standing = standing;
  out.recognition = recognition;
  out.incumbent = incumbent;
  out.ballot = ballot;
  out.scandal = scandal;
  out.pledge = pledge;
  out.warmth = warmth;
  out.endorsed = endorsed;
  return total;
}

export function countedAppeal(
  lean: number,
  field: readonly CountedFieldEntry[],
  where: {
    readonly inTown: boolean;
    readonly local: boolean;
    readonly incumbentLean: number;
    /** The place's own conditions, appeal units, as the party that holds the seat feels them (`RacePlace.ownConditions`). */
    readonly ownConditions?: number;
    /** How much the voter trusts the press against the average reader (1); news-weighted parts scale by it. */
    readonly trust?: number;
    /** Which form of the ballot the voter holds (their precinct's place in a rotation). */
    readonly ballotForm?: number;
    /** Their faith and degree, which move their stance on the questions the survey asked. */
    readonly profile?: StanceProfile | null;
    /**
     * The candidates they told at the door they would vote for, each with
     * how far that word still holds (1 as given, toward 0 as something
     * heavy they learned since undoes it).
     */
    readonly pledges?: Readonly<Record<string, number>>;
    /**
     * How warm the voter's decided cases with each official left them, by
     * the official's id (a counted resident keeps no impression of their own).
     */
    readonly warmths?: Readonly<Record<string, number>>;
    /** What the groups whose cause they share brought them, by candidate (`countedEndorsed`). */
    readonly endorsed?: Readonly<Record<string, number>>;
    /**
     * The voter is a counted record's people, who divide among the
     * candidates as the count's rule has them (`countedShareRule`), not one
     * person who picks first place (`countedChoice`): the audit's probe
     * reads the outcome the count itself makes.
     */
    readonly divides?: boolean;
  },
  /**
   * A record this call may refill in place, for a count that reads each
   * voter's appeal once and keeps none of it (`countPlaces`): the same values
   * in the same keys, without a new record for every voter.
   */
  into?: Record<string, CountedAppeal>,
  /**
   * The two campaign weights this reads, when the caller has read them once for a whole count
   * (`countPlaces`): the same live values, without a table lookup for every voter.
   */
  weights: AppealWeights = appealWeights(),
): Record<string, CountedAppeal> {
  const appeal: Record<string, CountedAppeal> = into ?? {};
  // Whether any word given at the door holds: with none, no candidate is lifted.
  let pledged = false;
  for (const entry of field) {
    const held = (into?.[entry.id] ??
      (appeal[entry.id] = blankAppeal())) as Mutable<CountedAppeal>;
    appealParts(entry, lean, where, weights, held);
    if (held.pledge > 0) pledged = true;
  }
  // A held door yes keeps its candidate ahead, in proportion to how far it holds.
  if (pledged)
    liftHeldPledges(
      appeal as Record<string, Mutable<CountedAppeal>>,
      weights.doorPledge,
    );
  // The audit's probe (off in play) sees whether the voter backs the
  // incumbent with and without the trait term: one person's first place, or
  // the share of a counted record's people the count gives them.
  if (
    traitProbe()?.outcome &&
    field.length > 1 &&
    field.some((e) => e.isIncumbent)
  )
    reportOutcome(
      "voting.back-incumbent",
      undefined,
      where.incumbentLean,
      "probability",
      (withTerm) => {
        const totals = withTerm
          ? appeal
          : Object.fromEntries(
              Object.entries(appeal).map(([id, a]) => [
                id,
                { total: a.total - a.incumbent },
              ]),
            );
        if (where.divides) {
          const shares = countedShareRule(field)(totals);
          return field.reduce(
            (n, e) => n + (e.isIncumbent ? (shares[e.id] ?? 0) : 0),
            0,
          );
        }
        const backed = countedChoice(totals);
        return field.some((e) => e.id === backed && e.isIncumbent) ? 1 : 0;
      },
    );
  return appeal;
}

/**
 * The candidate one voter backs: the one they rank first, where something
 * separates them from the next; a lone candidate unless the voter is against
 * them (the named voters' rule in voting.ts). With nothing to separate the
 * candidates, the race is left blank. One person's choice (a named voter, a
 * household's word at a door); a counted record's voters divide by
 * `countedShares`, and the largest share is this first place.
 */
export function countedChoice(
  appeal: Readonly<Record<string, { readonly total: number }>>,
): string | null {
  // The first place and whether anyone ties it, in one pass over the keys
  // in their own order: the ranking a sort gives without the sort or a list
  // (counted for every sample voter of every place, millions of times an
  // election year).
  let best: string | null = null;
  let top = -Infinity;
  let tied = false;
  let count = 0;
  let only = "";
  for (const id in appeal) {
    count += 1;
    only = id;
    const total = appeal[id]!.total;
    if (total > top) {
      top = total;
      best = id;
      tied = false;
    } else if (total === top) tied = true;
  }
  if (count === 1) return appeal[only]!.total >= 0 ? only : null;
  return tied ? null : best;
}

/**
 * Whom a voter votes for where a ballot elects `seats` candidates at once (an
 * at-large race): the same choice rule as one seat (`countedChoice`), taken
 * to the first `seats` places. A candidate is chosen where they rank above
 * everyone left out; where a tie straddles the last place, those tied are
 * left out and the voter leaves that vote blank. With no more candidates
 * than seats, each candidate the voter is not against is chosen.
 */
export function countedChoices(
  appeal: Readonly<Record<string, { readonly total: number }>>,
  seats: number,
): readonly string[] {
  if (seats <= 1) {
    const one = countedChoice(appeal);
    return one ? [one] : [];
  }
  const ranked = Object.entries(appeal).sort(
    (a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]),
  );
  if (ranked.length <= seats)
    return ranked.filter(([, a]) => a.total >= 0).map(([id]) => id);
  const cut = ranked[seats]![1].total;
  return ranked
    .slice(0, seats)
    .filter(([, a]) => a.total > cut)
    .map(([id]) => id);
}

/**
 * How a counted record's people, each voting for up to `seats` candidates,
 * divide their votes: each candidate's part of the record is their one-seat
 * share (`countedShareRule`'s) scaled by the one factor that gives the
 * record `seats` votes a person, none above the whole record (a candidate
 * every one of its people would choose takes all of it, and the rest spread
 * over the others by their shares). With one seat it is the share itself.
 * Parts sum to `seats` (or to every candidate's whole where there are no
 * more candidates than seats).
 */
export function blockShares(
  shares: Readonly<Record<string, number>>,
  seats: number,
): Readonly<Record<string, number>> {
  const ids = Object.keys(shares);
  if (seats <= 1 || !ids.length) return shares;
  if (ids.length <= seats) {
    const all: Record<string, number> = {};
    for (const id of ids) if (shares[id]! > 0) all[id] = 1;
    return all;
  }
  // Fill from the largest share: those the scale would take past the whole
  // record are held at it, and the scale is found for the rest.
  const order = [...ids].sort(
    (a, b) => shares[b]! - shares[a]! || a.localeCompare(b),
  );
  let capped = 0;
  let rest = order.reduce((n, id) => n + shares[id]!, 0);
  let scale = rest > 0 ? seats / rest : 0;
  while (capped < order.length && shares[order[capped]!]! * scale >= 1) {
    rest -= shares[order[capped]!]!;
    capped += 1;
    scale = rest > 0 ? (seats - capped) / rest : 0;
  }
  const parts: Record<string, number> = {};
  for (const [n, id] of order.entries())
    parts[id] = n < capped ? 1 : shares[id]! * scale;
  return parts;
}

/**
 * The coefficient k of the counted share (`countedShares`), per appeal unit:
 * the one at which a candidate's share at an even two-way race moves by
 * 1/appealPerShare for each unit of appeal gap. Two candidates `a` and `b`
 * share as the logistic of the gap, s = 1 / (1 + exp(-k (a - b))), whose
 * slope ds/d(a - b) = k s (1 - s) is k/4 at the even race (s = 1/2);
 * setting that to 1/appealPerShare gives k = 4 / appealPerShare (1 at
 * appealPerShare = 4: a 0.1-unit lead is 0.525 of the record, 0.5 + 0.1/4 to
 * first order). The same k holds for any field (the multinomial logit): the
 * odds between any two candidates move as in a two-way race, while one
 * candidate's own share in an even field of N moves at k (N - 1) / N^2 per
 * unit of their own appeal (0.222 for three, 0.1875 for four, at k = 1).
 */
function countedShareCoefficient(): number {
  const even = 1 / 2;
  return 1 / (electorateParameter("appealPerShare") * even * (1 - even));
}

/**
 * How a counted record's unpledged voters divide among the candidates on a
 * ballot without party labels (CTO, Nov 1, on one model, two tiers, owner
 * ruling 4861 and no dice): a record stands for many different residents, so
 * its weight splits by each candidate's share of the appeal,
 * exp(k a_i) / sum_j exp(k a_j) at the coefficient k of
 * `countedShareCoefficient`, as counted job choices split by the selection
 * weights times the count. A small appeal gap moves a few points of the
 * record, not the whole of it; a share of the count is not a roll.
 * Candidates alike in appeal share it evenly. A lone candidate keeps the
 * choice rule's own answer (`countedChoice`): the whole record where it is
 * not against them, none where it is. Shares sum to 1 (or to nothing). A
 * named voter (one person) and a household that gave its word at a door keep
 * first place (`countedChoice`). A count reads it through
 * `countedShareRule`, which keeps first place on a ballot with party labels.
 */
export function countedShares(
  appeal: Readonly<Record<string, { readonly total: number }>>,
): Readonly<Record<string, number>> {
  return sharesAt(appeal, countedShareCoefficient());
}

/**
 * Whether a race's ballot sorts its candidates by party: their party sides
 * differ (a general election between parties). A ballot whose candidates all
 * carry the same side, a party's primary or a race without labels, does not
 * (CTO, Nov 1, 22:10 as amended for primaries).
 */
export function partyLabelled(
  field: readonly { readonly side: number }[],
): boolean {
  return field.some((entry) => entry.side !== field[0]?.side);
}

/**
 * How a counted record's people divide in one race, read once for a count
 * that applies it to every voter it holds (CTO, Nov 1, 18:20 as amended at
 * 22:10, and for primaries). Where the candidates' party sides are equal (no
 * labels, or one party's primary), by each candidate's share of their appeal
 * (`countedShares`). Where their party sides differ, the whole
 * record to its first place (`countedChoice`), as before: each place's
 * people already stand along the lean order where they split as the place
 * voted in 2024 (`orderPlacement`), so a share on top would count that
 * spread twice (D.C. would count 0.193 Republican against its 0.072).
 */
export function countedShareRule(
  field: readonly { readonly side: number }[],
): (
  appeal: Readonly<Record<string, { readonly total: number }>>,
) => Readonly<Record<string, number>> {
  if (partyLabelled(field)) {
    // stopgapId: SG-GOV-counted-lean-spread
    const whole = new Map<string, Readonly<Record<string, number>>>();
    return (appeal) => {
      const first = countedChoice(appeal);
      if (!first) return {};
      let all = whole.get(first);
      if (!all) {
        all = { [first]: 1 };
        whole.set(first, all);
      }
      return all;
    };
  }
  const k = countedShareCoefficient();
  return (appeal) => sharesAt(appeal, k);
}

function sharesAt(
  appeal: Readonly<Record<string, { readonly total: number }>>,
  k: number,
): Readonly<Record<string, number>> {
  const ids = Object.keys(appeal);
  if (ids.length <= 1) {
    const lone = countedChoice(appeal);
    return lone ? { [lone]: 1 } : {};
  }
  let top = -Infinity;
  for (const id of ids) top = Math.max(top, appeal[id]!.total);
  const shares: Record<string, number> = {};
  let sum = 0;
  // From the top appeal, so no term overflows.
  for (const id of ids) {
    const weight = Math.exp(k * (appeal[id]!.total - top));
    shares[id] = weight;
    sum += weight;
  }
  for (const id of ids) shares[id] = shares[id]! / sum;
  return shares;
}

/**
 * The town's counted voters as they stand for a place counted coarsely:
 * each one's place in the town's lean order (0 the farthest right), what
 * moves them to the polls apart from the race (duty and engagement less the
 * cost of voting that day), and the incumbent side of their traits.
 */
export interface SampleVoter {
  readonly id: string;
  readonly rank: number;
  readonly readiness: number;
  readonly incumbentLean: number;
  /** Real voters this sampled record stands for (the order's rank is by their running total). */
  readonly weight: number;
}

/** A place counted coarsely, as a race sees it. */
export type RacePlace = ElectoratePlace & {
  /** Its people are the town's (they know what the town knows). */
  readonly inTown?: boolean;
  /** Its people feel the town's jobs and crime. */
  readonly local?: boolean;
  /** Takes out the barred share. */
  readonly scale?: number;
  /** The change in the cost of voting its state has seen. */
  readonly readinessShift?: number;
  /**
   * What the party that holds the seat gains (or, below zero, loses) among the place's
   * people for the place's own conditions, appeal units: its state's jobs against the
   * nation's, by the town's own rule (`ownConditionsOf`, modules/voting.ts).
   */
  readonly ownConditions?: number;
};

/** One place's count. */
export interface PlaceResult {
  readonly id: string;
  readonly name: string;
  readonly eligible: number;
  readonly rightShare: number;
  readonly cast: number;
  readonly votes: Readonly<Record<string, number>>;
  readonly source: string;
}

/**
 * The share of a counted record's people who back the right-hand candidate in a race between two
 * party candidates counted from afar. A record stands for the people over its own stretch of the
 * lean order (half of it, `halfStretch`, either side of its rank), not one person at its rank: on
 * that stretch their lean, and so the gap between the two candidates in their eyes, runs on a
 * line (a voter's appeal moves with lean times the candidate's side, `countedAppeal`, and lean
 * with twice the distance along the order), so the people past the point where the gap turns
 * back the right, the rest the left. `gap` is the right's appeal less the left's at the record's
 * own rank; at either end of the lean scale (`atEnd`) the stretch stands whole on one side. A
 * small move in a place's lean or a candidate's pull then moves the count (CTO line 6936407513,
 * Nov 17, 2026: "count ... over a continuous lean distribution, so that small moves matter"; the
 * replacement SG-GOV-counted-lean-spread named: "A spread of leans within each counted record on
 * the lean order").
 */
export function rightPartOfRecord(
  gap: number,
  halfStretch: number,
  atEnd: boolean,
): number {
  if (atEnd || halfStretch <= 0) return gap > 0 ? 1 : gap < 0 ? 0 : 0.5;
  // Along the stretch the gap falls by four for each unit of the order: two from lean, two from
  // the two candidates' opposite sides.
  const reach = 4 * halfStretch;
  return Math.max(0, Math.min(1, (gap + reach) / (2 * reach)));
}

/**
 * Where a place's people stand on the lean order for its 2024 vote. The
 * people who feel most strongly turn out most (interest is the strength of
 * their strongest feeling), so a place whose people stood at its 2024 share
 * would vote past it, toward its majority. Placing them is a calibration of
 * the input, as the 2024 vote is the place's only record of where its people
 * stand: the right share at which these voters, with no candidate standing,
 * would split as the place did. Everything that moves in play (standing,
 * conditions, laws, the cycle) moves the vote from there.
 */
/** Points on the lean order where a sample's share is worked out once for placing places (engineering value). */
const PLACEMENT_GRID = 512;
/** Places whose position on the order is kept for the next count before the cache starts over (engineering value). */
const PLACEMENT_CACHE = 65_536;

function orderPlacement(
  voters: readonly SampleVoter[],
): (target: number) => number {
  // The one turnout rule (`turnout.ts`): with two typical candidates the gap
  // between them in a voter's eyes is twice their lean, so a voter at either
  // end of the lean scale always weighs a gap of two.
  const rule = turnoutRule();
  const atEnds = voters.map((voter) => rule(voter.readiness, 2));
  // Each record stands for an equal stretch of the order (`coarseSample`).
  const halfStretch = voters.length ? 1 / (2 * voters.length) : 0;
  // Each voter's own readiness against their own place in the order: who
  // turns out at what strength of feeling, as the count itself decides it.
  const shareAt = (right: number) => {
    let r = 0,
      all = 0;
    for (let k = 0; k < voters.length; k += 1) {
      const voter = voters[k]!;
      const lean = Math.max(-1, Math.min(1, 2 * (right - voter.rank)));
      const share =
        lean === 1 || lean === -1
          ? atEnds[k]!
          : rule(voter.readiness, 2 * Math.abs(lean));
      all += share;
      // Two typical candidates carry party labels, so each voter's people
      // back the one on their side, over the record's own stretch of the
      // order (`rightPartOfRecord`, the same division the count makes).
      r +=
        share *
        rightPartOfRecord(2 * lean, halfStretch, lean === 1 || lean === -1);
    }
    return all ? r / all : right;
  };
  // The share at each place on the order rises smoothly with it (each record
  // divides over its own stretch, `rightPartOfRecord`), so it is worked out
  // once on a fine grid and each place's position read from it, rising
  // linearly between two grid points: a count of many places with their own
  // leans (the century's districts) no longer searches the order for each.
  let grid: Float64Array | undefined;
  const cache = new Map<number, number>();
  return (target) => {
    if (!voters.length) return target;
    const hit = cache.get(target);
    if (hit !== undefined) return hit;
    if (!grid) {
      grid = new Float64Array(PLACEMENT_GRID + 1);
      for (let i = 0; i <= PLACEMENT_GRID; i += 1)
        grid[i] = shareAt(i / PLACEMENT_GRID);
    }
    let lo = 0,
      hi = PLACEMENT_GRID;
    if (target <= grid[0]!) return 0;
    if (target >= grid[hi]!) return 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (grid[mid]! < target) lo = mid;
      else hi = mid;
    }
    const span = grid[hi]! - grid[lo]!;
    const right =
      (lo + (span > 0 ? (target - grid[lo]!) / span : 0.5)) / PLACEMENT_GRID;
    // A count that moves its places' shares every year (the century's districts) would fill the
    // cache without end: it keeps only the places read lately.
    if (cache.size >= PLACEMENT_CACHE) cache.clear();
    cache.set(target, right);
    return right;
  };
}

/** A sample's coarse voters and where a place's 2024 share puts them in the order. */
interface CoarseSample {
  readonly size: number;
  readonly stakesWeight: number;
  readonly scale: number;
  readonly voters: readonly SampleVoter[];
  readonly placement: (target: number) => number;
}

/**
 * Each day's sample is one array (`electorateSample`), counted for every
 * race and state that day: its coarse voters and their placement are worked
 * out once, while the parameters they rest on hold.
 */
const coarseBySample = new WeakMap<readonly SampleVoter[], CoarseSample>();

function coarseSample(sample: readonly SampleVoter[]): CoarseSample {
  const size = Math.max(1, electorateParameter("coarseSampleVoters"));
  const stakesWeight = campaignParameter("turnoutStakesWeight");
  const scale = campaignParameter("turnoutScale");
  const hit = coarseBySample.get(sample);
  if (
    hit &&
    hit.size === size &&
    hit.stakesWeight === stakesWeight &&
    hit.scale === scale
  )
    return hit;
  // Evenly spaced through the town's voters, each record counting as many
  // places in the line as the real voters it stands for.
  const total = sample.reduce((n, v) => n + v.weight, 0);
  const step = Math.max(1, total / size);
  const voters: SampleVoter[] = [];
  let upTo = 0,
    at = 0;
  for (let i = step / 2; i < total && at < sample.length; i += step) {
    while (at < sample.length - 1 && upTo + sample[at]!.weight <= i) {
      upTo += sample[at]!.weight;
      at += 1;
    }
    voters.push(sample[at]!);
  }
  const entry = {
    size,
    stakesWeight,
    scale,
    voters,
    placement: orderPlacement(voters),
  };
  coarseBySample.set(sample, entry);
  return entry;
}

/**
 * The field of a race between party candidates as every counted voter sees it: each candidate's
 * public standing from their reasons (the one race rule), and, for a holder, the voters' own
 * incumbent lean read against `incumbentLeanCenter` (the town's average, in play).
 */
export function partyFieldEntries(
  reasons: readonly CandidateReasons[],
  field: readonly CandidateInputs[],
  incumbentLeanCenter?: number,
): readonly CountedFieldEntry[] {
  return field.map((c, i) => ({
    id: c.id,
    side: c.side,
    ...(c.position !== undefined
      ? {
          position: c.position,
          ...(c.pull !== undefined ? { pull: c.pull } : {}),
        }
      : {}),
    isIncumbent: c.incumbent,
    // The holder's standing carries the average incumbency advantage, so each
    // voter's own incumbent lean is read against the town's average, as the
    // town's own races read it.
    ...(c.incumbent && incumbentLeanCenter !== undefined
      ? { incumbentLeanCenter }
      : {}),
    standing: appealOfShare(reasons[i]!.total),
    localStanding: 0,
    recognition: 0,
    platform: [],
  }));
}

/**
 * One race between party candidates in places counted from afar: each candidate's reasons by the
 * one race rule (`candidateReasons`), then the places counted on the one count (`countPlaces`).
 * The one path for the world's races in play (voting.ts `decide`, the electors' states) and the
 * century before day one (electorate-century.ts), so both count a race the same way.
 */
export function countParties(
  sample: readonly SampleVoter[],
  places: readonly RacePlace[],
  field: readonly CandidateInputs[],
  conditions: RaceConditions,
  incumbentLeanCenter?: number,
): {
  readonly reasons: readonly CandidateReasons[];
  readonly counted: ReturnType<typeof countPlaces>;
} {
  const reasons = field.map((c) => candidateReasons(c, conditions));
  return {
    reasons,
    counted: countPlaces(
      sample,
      places,
      partyFieldEntries(reasons, field, incumbentLeanCenter),
    ),
  };
}

/** A count can run over its ballots by no more than float dust. */
const FLOAT_DUST = 1e-9;

/**
 * Stops a count whose votes come out over what its ballots allow: a ballot
 * gives a candidate one vote at most, and `seats` votes in all. Fewer is
 * lawful, because a voter may leave a choice blank.
 */
export function requireVotesWithinBallots(
  votes: Readonly<Record<string, number>>,
  ballots: number,
  seats: number,
  count: string,
): void {
  const most = ballots + ballots * FLOAT_DUST;
  let sum = 0;
  for (const id of Object.keys(votes)) {
    sum += votes[id]!;
    if (!(votes[id]! >= 0 && votes[id]! <= most))
      throw new Error(
        `${count}: ${id} has ${votes[id]} votes on ${ballots} ballots`,
      );
  }
  if (!(sum <= most * seats))
    throw new Error(
      `${count}: ${sum} votes on ${ballots} ballots for ${seats} ${seats === 1 ? "seat" : "seats"}`,
    );
}

/**
 * A count in whole people: the ballots rounded once, and the votes on them
 * divided so that they and the choices left blank come to exactly those
 * ballots' choices (largest remainders, `wholeShares`). Every count of
 * people who stand for many rounds here, so no candidate's votes are rounded
 * apart from the ballots they were cast on. A last vote with equal claims to
 * it is left blank, as a voter leaves one between equals (`countedChoices`),
 * so candidates who drew even stay even.
 */
export function wholeVotes(
  votes: Readonly<Record<string, number>>,
  ballots: number,
  seats: number,
  count: string,
): { readonly votes: Record<string, number>; readonly ballots: number } {
  requireVotesWithinBallots(votes, ballots, seats, count);
  const ids = Object.keys(votes);
  const cast = Math.round(ballots);
  const scale = ballots > 0 ? cast / ballots : 0;
  const parts = ids.map((id) => votes[id]! * scale);
  const blank = cast * seats - parts.reduce((sum, n) => sum + n, 0);
  const whole = wholeShares([...parts, Math.max(0, blank)], "none");
  return {
    votes: Object.fromEntries(ids.map((id, i) => [id, whole[i]!])),
    ballots: cast,
  };
}

/**
 * Count places outside the town's counted residents on the same engine:
 * each place's voters are the town's counted voters re-placed on the
 * place's own lean (the same rank in the order, against the place's right
 * share) and weighted to its eligible voters. They turn out by the same
 * rule (readiness and how strongly they feel about the race) and choose by
 * the same rule; nobody is filled in to do it. In a primary only those who
 * take part (party identifiers of the side, and others where it is open)
 * vote.
 */
export function countPlaces(
  sample: readonly SampleVoter[],
  places: readonly RacePlace[],
  field: readonly CountedFieldEntry[],
  primary?: {
    readonly side: number | null;
    readonly cut: number;
    readonly open: boolean;
  },
  /** Seats the ballot elects at once (an at-large race): each voter votes for up to this many. */
  seats = 1,
): {
  readonly votes: Readonly<Record<string, number>>;
  readonly cast: number;
  readonly places: readonly PlaceResult[];
  /**
   * Each place's votes before they are rounded to whole people, in the places' order: a share is
   * the division of the counted people, and only the printed counts are whole (two districts of
   * a few thousand voters otherwise print one share by the rounding alone).
   */
  readonly exact: readonly Readonly<Record<string, number>>[];
} {
  const { voters, placement } = coarseSample(sample);
  // A race between one candidate of each side, by their ids; each counted record's stretch.
  const pair =
    seats === 1 && field.length === 2 && field[0]!.side * field[1]!.side < 0
      ? field[0]!.side > 0
        ? { right: field[0]!.id, left: field[1]!.id }
        : { right: field[1]!.id, left: field[0]!.id }
      : null;
  const halfStretch = voters.length ? 1 / (2 * voters.length) : 0;
  // Two different candidates and no audit probe listening: a voter's appeal is read as the two
  // totals alone (`appealParts`, the parts `countedAppeal` reads), with no record for the voter.
  const two =
    pair && pair.right !== pair.left && !traitProbe()?.outcome
      ? {
          right: field.find((e) => e.id === pair.right)!,
          left: field.find((e) => e.id === pair.left)!,
          rightParts: blankAppeal() as Mutable<CountedAppeal>,
          leftParts: blankAppeal() as Mutable<CountedAppeal>,
        }
      : null;
  // One record refilled for every voter: each voter's appeal is read here
  // and nothing keeps it (`countedAppeal`'s `into`).
  const scratch: Record<string, CountedAppeal> = {};
  const weights = appealWeights();
  const rule = turnoutRule();
  const one = countedShareRule(field);
  const shares =
    seats > 1
      ? (appeal: Parameters<typeof one>[0]) => blockShares(one(appeal), seats)
      : one;
  const totals: Record<string, number> = {};
  const results: PlaceResult[] = [];
  const exacts: Record<string, number>[] = [];
  let cast = 0;
  // One record of where a voter stands, refilled for each voter as `scratch` is: the place's
  // parts set once a place, the voter's own parts set for each.
  const where: Mutable<Parameters<typeof countedAppeal>[2]> = {
    inTown: false,
    local: false,
    incumbentLean: 0,
    ballotForm: 0,
    divides: true,
  };
  for (const place of places) {
    const votes: Record<string, number> = {};
    let placeCast = 0;
    const weight =
      voters.length && place.eligible > 0
        ? (place.eligible * (place.scale ?? 1)) / voters.length
        : 0;
    // Where the place's people stand on the lean order: so that with no
    // candidate standing they would split as the place voted in 2024 (the
    // town's own people stand where the town's order puts them).
    const right = place.inTown ? place.rightShare : placement(place.rightShare);
    where.inTown = place.inTown ?? false;
    where.local = place.local ?? false;
    where.ownConditions = place.ownConditions;
    const shift = place.readinessShift ?? 0;
    // Two party candidates counted from afar: each record's people divide over its stretch.
    const divided = pair !== null && !place.inTown && !primary;
    let rightVotes = 0,
      leftVotes = 0,
      dividedAny = false;
    if (weight > 0)
      for (let form = 0; form < voters.length; form += 1) {
        const voter = voters[form]!;
        const lean = Math.max(-1, Math.min(1, 2 * (right - voter.rank)));
        if (primary) {
          const identifies = Math.abs(lean) >= primary.cut && lean !== 0;
          const takesPart =
            primary.side === null ||
            (identifies && Math.sign(lean) === primary.side) ||
            (primary.open && !identifies);
          if (!takesPart) continue;
        }
        where.incumbentLean = voter.incumbentLean;
        // The place's voters hold each form of a rotated ballot in turn.
        where.ballotForm = form;
        // Between two candidates the voter's interest is the gap between them (`interestOf`).
        let gap = 0;
        let appeal: Record<string, CountedAppeal> = scratch;
        if (divided && two)
          gap =
            appealParts(two.right, lean, where, weights, two.rightParts) -
            appealParts(two.left, lean, where, weights, two.leftParts);
        else {
          appeal = countedAppeal(lean, field, where, scratch, weights);
          if (divided)
            gap = appeal[pair!.right]!.total - appeal[pair!.left]!.total;
        }
        // The one turnout rule (`turnout.ts`): each sample voter stands for
        // the place's people like them, who turn out at their propensity.
        const share =
          weight *
          rule(
            voter.readiness + shift,
            divided ? Math.abs(gap) : interestOf(appeal),
          );
        placeCast += share;
        // They divide among the candidates by the race's rule
        // (`countedShareRule`): by each one's share of their appeal on a
        // ballot without party labels, whole to the first on one with them.
        // Two party candidates counted from afar: the record's people divide over its own
        // stretch of the order (`rightPartOfRecord`), so a small move in the place's lean or a
        // candidate's pull moves the count.
        if (divided) {
          const right = rightPartOfRecord(
            gap,
            halfStretch,
            lean === 1 || lean === -1,
          );
          rightVotes += share * right;
          leftVotes += share * (1 - right);
          dividedAny = true;
          continue;
        }
        const parts = shares(appeal);
        for (const id of Object.keys(parts))
          votes[id] = (votes[id] ?? 0) + share * parts[id]!;
      }
    if (dividedAny) {
      votes[pair!.right] = rightVotes;
      votes[pair!.left] = leftVotes;
    }
    const whole = wholeVotes(
      votes,
      placeCast,
      seats,
      `The count of ${place.id}`,
    );
    for (const id of Object.keys(whole.votes))
      totals[id] = (totals[id] ?? 0) + whole.votes[id]!;
    cast += whole.ballots;
    results.push({
      id: place.id,
      name: place.name,
      eligible: place.eligible,
      rightShare: place.rightShare,
      cast: whole.ballots,
      votes: whole.votes,
      source: place.source,
    });
    exacts.push(votes);
  }
  return { votes: totals, cast, places: results, exact: exacts };
}

/**
 * The part of each place's result that is the place's own: how its right share moves for
 * its own conditions alone. Each place is counted twice with no candidate standing and no
 * national tide, once with its conditions laid to the side that holds the seat and once
 * without; the difference is the move. A place with none, or a seat no side holds, moves
 * by exactly nothing. The lean carries this and nothing else (`carryLeans`,
 * place-leans.ts).
 */
export function ownMoves(
  sample: readonly SampleVoter[],
  places: readonly RacePlace[],
  holderSide: number,
): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  const moved = places.filter(
    (place) => !place.inTown && (place.ownConditions ?? 0) !== 0,
  );
  if (!moved.length || !holderSide) return out;
  const plain = (holds: boolean): CountedFieldEntry[] =>
    [1, -1].map((side) => ({
      id: side > 0 ? "own:right" : "own:left",
      side,
      isIncumbent: false,
      standing: 0,
      localStanding: 0,
      recognition: 0,
      platform: [],
      holdsSeat: holds && side === holderSide,
    }));
  const share = (row: PlaceResult) => {
    const right = row.votes["own:right"] ?? 0,
      left = row.votes["own:left"] ?? 0;
    return right + left > 0 ? right / (right + left) : null;
  };
  const felt = countPlaces(sample, moved, plain(true)).places;
  const still = countPlaces(sample, moved, plain(false)).places;
  moved.forEach((place, at) => {
    const a = share(felt[at]!),
      b = share(still[at]!);
    if (a !== null && b !== null) out.set(place.id, a - b);
  });
  return out;
}

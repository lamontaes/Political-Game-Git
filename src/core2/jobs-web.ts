/**
 * How the outcome web reaches the jobs engine's people: who is in a group
 * the web keeps a participation outcome for (mothers of young children,
 * married women, people near retirement), the log of the web's factor on
 * the pull to work for one of them, and the low-wage share of a staff.
 * The jobs engine keeps deciding from its own records; this only reads the
 * web's factor for the people the records say belong to each group, and the
 * justice record of the one researched cause that is a person's own: having
 * been held in custody while waiting for a hearing.
 */
import {
  isNoncitizen as isNoncitizenOf,
  isUnauthorized,
} from "./modules/people";
import { citizenShareOf } from "./modules/voting";
import { lawChain } from "./modules/laws-reads";
import { firstHeldPretrial } from "./modules/justice";
import { carriedLink } from "./outcome-web-model";
import { completedMonthsBetween, makeIsoDate } from "./kernel/dates";
import { webDayCache, webFactorFor, type Subject } from "./outcome-web-reach";
import {
  MARRIED_WOMEN,
  MOTHERS,
  OLDER_WORK,
  type LaborFacts,
} from "./labor-facts";
import { stopgap } from "./stopgaps";
import type { CoreAPI, CoreState } from "./types";

export const UNDOCUMENTED = "labor.undocumented-employment";
export const US_BORN = "labor.us-born-employment";

/**
 * Whether the web moves a measure at a place today: an enforcement law in
 * force, say. Only then is a person's seeded work authorization read, so a
 * town with no such law spends nothing on it. Cached per place in the web's
 * day cache, stamped with the web's writes: a month the web writes after the
 * first read (the day a law takes effect) is read the same day, never the
 * answer from before it.
 */
function moves(api: CoreAPI, placeId: string, measure: string): boolean {
  const cache = webDayCache<boolean>(api, "jobs-moving");
  const key = `${placeId}|${measure}`;
  let moving = cache.get(key);
  if (moving === undefined)
    cache.set(key, (moving = webFactorFor(api, placeId, measure) !== 1));
  return moving;
}

/**
 * Whether the web moves either work-authorization outcome at a place today,
 * the same reads `moves` makes, kept per place in the web's day cache so each
 * worker after the first costs one lookup.
 */
function enforcementMoves(api: CoreAPI, placeId: string): boolean {
  const cache = webDayCache<boolean>(api, "jobs-enforcing");
  let moving = cache.get(placeId);
  if (moving === undefined)
    cache.set(
      placeId,
      (moving =
        moves(api, placeId, UNDOCUMENTED) || moves(api, placeId, US_BORN)),
    );
  return moving;
}

/**
 * The outcome a person's work authorization puts them under: an unauthorized
 * noncitizen's employment, or a citizen's, standing for the U.S.-born the
 * research measures (the core records no birthplace). A noncitizen with
 * authorization is in neither. Seeded on who they are (citizenship.ts) at the
 * town's citizen share.
 */
export function authorizationMeasure(
  api: CoreAPI,
  personId: string,
  p: (key: string) => number,
): string {
  // stopgapId: SG-LABOR-no-legal-status
  stopgap("SG-LABOR-no-legal-status");
  const c = api.state as CoreState;
  const share = citizenShareOf(
    c.placeMetadata.placeKey,
    lawChain(api).stateKey.slice(3),
    c.seed,
  );
  if (
    isUnauthorized(c.seed, personId, share, p("unauthorizedShareOfNoncitizens"))
  )
    return UNDOCUMENTED;
  return isNoncitizenOf(c.seed, personId, share) ? "" : US_BORN;
}

/**
 * The log of the web's factor on the pull to be at work for this person:
 * mothers of young children, married women and people from the earliest
 * retirement age to the full retirement age each have their own outcome, and
 * a person in several takes each (they are separate causes). The older
 * workers' term is weighted, fitted so a played year moves their share at
 * work by the researched size. Zero where the web moves nothing. Cached per
 * place and band in the web's day cache.
 */
function bandShift(
  api: CoreAPI,
  placeId: string,
  facts: LaborFacts,
  p: (key: string) => number,
): number {
  const measures: string[] = [];
  if (facts.mother) measures.push(MOTHERS);
  if (facts.partnered) measures.push(MARRIED_WOMEN);
  if (
    facts.age >= p("jobsEarliestRetirementAge") &&
    facts.age < p("jobsFullRetirementAge")
  )
    measures.push(OLDER_WORK);
  // Local immigration enforcement reaches a worker by their work
  // authorization, read only where the web moves either outcome.
  if (facts.id && enforcementMoves(api, placeId)) {
    const measure = authorizationMeasure(api, facts.id, p);
    if (measure) measures.push(measure);
  }
  if (!measures.length) return 0;
  if (facts.mother || facts.partnered) stopgap("SG-LABOR-participation-scale");
  const cache = webDayCache<number>(api, "jobs-band-shift");
  const key = `${placeId}|${measures.join(",")}|${facts.age}|${facts.sex}|${facts.householdKind}|${facts.incomeFifth}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const subject: Subject = {
    age: facts.age,
    ...(facts.sex ? { sex: facts.sex } : {}),
    ...(facts.householdKind ? { householdKind: facts.householdKind } : {}),
    ...(facts.incomeFifth !== undefined
      ? { incomeFifth: facts.incomeFifth }
      : {}),
  };
  let shift = 0;
  for (const measure of measures)
    shift +=
      (measure === OLDER_WORK ? p("jobsOlderWorkWebWeight") : 1) *
      Math.log(Math.max(1e-6, webFactorFor(api, placeId, measure, subject)));
  cache.set(key, shift);
  return shift;
}

/** The link that lowers the pull to formal work of someone held while waiting for a hearing. */
export const DETENTION_LINK = "pretrial-detention-to-employment";

/**
 * The log of the researched change in a person's pull to formal work from
 * having been held in custody while waiting for their hearing (Dobbie, Goldin
 * and Yang 2018: detained defendants' formal employment runs about 20% under
 * that of those released). The cause is the person's own justice record, so
 * no place rate carries it (the row names this function in `carriedBy`): it
 * reads the pretrial decision `held`, and applies once the row's lag has run
 * from the day they were first held. Zero for anyone else, and for a counted
 * member: the justice engine keeps counted defendants as cases by group, with
 * no record of which member was held.
 */
// stopgapId: SG-LABOR-pretrial-employment
export function detentionShift(
  api: CoreAPI,
  personId: string | undefined,
): number {
  if (!personId) return 0;
  const held = firstHeldPretrial(api, personId);
  if (held === undefined) return 0;
  const link = carriedLink(DETENTION_LINK);
  const lived = completedMonthsBetween(
    makeIsoDate(held),
    makeIsoDate(api.state.date),
  );
  if (lived < link.lagMonths) return 0;
  stopgap("SG-LABOR-pretrial-employment");
  // The same choice-score term as the participation outcomes, unfitted to the researched size.
  stopgap("SG-LABOR-participation-scale");
  return Math.log(Math.max(1e-6, 1 + link.size!));
}

/**
 * The web's pull on a person's choice to be at work, by their groups, and
 * their own justice record's: the log of the factor that goes into the
 * choice score of looking for work, staying in a job or leaving it.
 */
export function participationShift(
  api: CoreAPI,
  placeId: string,
  facts: LaborFacts,
  p: (key: string) => number,
): number {
  // The band's shift is shared by the people alike in it (cached); a person's
  // own record is not.
  return bandShift(api, placeId, facts, p) + detentionShift(api, facts.id);
}

/** The links this family cannot yet wire, marked where the jobs engine runs. */
export function markUnwiredLaborLinks(): void {
  stopgap("SG-LABOR-person-exposure");
  stopgap("SG-LABOR-unsized-links");
}

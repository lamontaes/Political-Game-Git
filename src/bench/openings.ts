import { organizationName } from "../director/words";
import { coreAPI } from "../core2/state";
import {
  JOBS_MODULE_ID,
  acceptJobOffer,
  applyForOpening,
  declineJobOffer,
  hirePay,
  jobOffersFor,
  quitJob,
} from "../core2/modules/jobs";
import { allPositions, hasApplied } from "../core2/jobs-reads";
import type { CoreState } from "../core2/types";

/**
 * The jobs open in the person's town, read from the jobs module's position
 * records: the title, the employer, the hourly pay this person would be hired
 * at and the daily hours of the job the opening replaces or copies. Each row carries its position's record
 * id. Nothing is decided here: who fits an opening is the jobs engine's to
 * say, not this list's.
 */
export function openingsView(core: CoreState, personId: string) {
  const person = core.people.get(personId);
  if (!person || !core.modules.has(JOBS_MODULE_ID)) return { openings: [] };
  const api = coreAPI(core);
  const rows = allPositions(api);
  return {
    openings: rows
      .filter((row) => row.status === "open" && row.placeId === person.placeId)
      .sort(
        (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      )
      .map((row) => ({
        recordId: row.id,
        title: row.title,
        employer: (() => {
          const org = core.organizations.get(row.organizationId);
          return org ? organizationName(org) : null;
        })(),
        // What this person would be hired at, schooling included: the call that
        // follows an application offers the same pay (owner's ruling, R16:
        // "Listings show actual pay and hours").
        hourlyMinor: hirePay(coreAPI(core), row, personId),
        applied: hasApplied(api, row.id),
      })),
  };
}

/**
 * The player leaves their job by their own press: the jobs engine ends it the way a worker's own
 * leaving always ends, and the answer says whether it did (`left`) or why the job stays.
 */
export function leaveJobAs(core: CoreState, personId: string) {
  return quitJob(coreAPI(core), personId);
}

/** The player applies for a listed opening by their own press; the jobs engine records it. */
export function applyForOpeningAs(core: CoreState, positionId: string) {
  return { applied: applyForOpening(coreAPI(core), positionId) };
}

/** The job offers waiting on the player, from the jobs engine's own records: who made each, and its last day. */
export function jobOffersView(core: CoreState, personId: string) {
  if (!core.modules.has(JOBS_MODULE_ID)) return [];
  return jobOffersFor(coreAPI(core), personId).map((row) => {
    const org = core.organizations.get(row.organizationId as never);
    const from = core.people.get(row.offeredBy as never)!;
    return {
      offerId: row.id,
      title: row.title,
      employer: org ? organizationName(org) : null,
      hourlyMinor: row.hourlyMinor,
      from: { personId: from.id, name: `${from.givenName} ${from.familyName}` },
      deadline: row.deadline,
    };
  });
}

/** The player takes an offer or turns it down by their own press; the jobs engine hires them or frees the post. */
export function answerJobOfferAs(
  core: CoreState,
  personId: string,
  offerId: string,
  take: boolean,
) {
  const api = coreAPI(core);
  if (!jobOffersFor(api, personId).some((row) => row.id === offerId))
    throw new Error("That offer is not open.");
  return take
    ? { hired: acceptJobOffer(api, offerId) }
    : { declined: declineJobOffer(api, offerId) };
}

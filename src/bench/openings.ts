import { organizationName } from "../director/words";
import { fullName } from "../english/said-as";
import { coreAPI } from "../core2/state";
import {
  JOBS_MODULE_ID,
  acceptJobOffer,
  applyForOpening,
  declineJobOffer,
  fullTimeYearPay,
  hirePay,
  jobOffersFor,
  quitJob,
  schoolingOn,
} from "../core2/modules/jobs";
import { ownerOf } from "../core2/modules/business";
import { jobTitleSaid } from "../core2/person-work";
import jobFilters from "./data/job-filters.json";
import { backdropFor, faceOf, orgPlace } from "./scene";
import { allPositions, hasApplied } from "../core2/jobs-reads";
import type { CoreState } from "../core2/types";

const NOON = 12 * 60;

/** The filter an employer's kind stands under, or none (it then shows under All only). */
const FILTER_OF = new Map(
  Object.entries(jobFilters.filters).flatMap(([filter, kinds]) =>
    kinds.map((kind) => [kind, filter] as const),
  ),
);

/**
 * The jobs open in the person's town, and any other the player holds an offer
 * for, as the Find a job page shows them: the title, the employer, the pay this
 * person would be hired at (by the hour, and by the year of a full-time week),
 * the workplace's picture, the business's owner where one is on record as a
 * person, and the offer waiting on it. Each row carries its position's record
 * id. Nothing is decided here: who fits an opening is the jobs engine's to say.
 */
export function openingsView(core: CoreState, personId: string) {
  const person = core.people.get(personId);
  if (!person || !core.modules.has(JOBS_MODULE_ID))
    return { openings: [], schooling: undefined };
  const api = coreAPI(core);
  const offers = new Map(
    jobOffersFor(api, personId).map((row) => [row.positionId, row]),
  );
  return {
    schooling: schoolingOn(api, personId, core.date),
    openings: allPositions(api)
      .filter(
        (row) =>
          row.status === "open" &&
          (row.placeId === person.placeId || offers.has(row.id)),
      )
      .sort(
        (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
      )
      .map((row) => {
        const org = core.organizations.get(row.organizationId);
        const offer = offers.get(row.id);
        // What this person would be hired at, schooling included: the call that
        // follows an application offers the same pay (owner's ruling, R16:
        // "Listings show actual pay and hours").
        const hourlyMinor = offer?.hourlyMinor ?? hirePay(api, row, personId);
        const place = orgPlace(core, row.organizationId);
        const from = offer && core.people.get(offer.offeredBy)!;
        return {
          recordId: row.id,
          title: row.title,
          employer: org ? organizationName(org) : null,
          hourlyMinor,
          yearlyMinor: fullTimeYearPay(api, hourlyMinor),
          filter: FILTER_OF.get(org?.classification ?? "") ?? null,
          picture: place ? backdropFor(core, place, NOON).url : null,
          owner: ownerCard(core, row.organizationId),
          applied: hasApplied(api, row.id),
          offer:
            offer && from
              ? {
                  offerId: offer.id,
                  deadline: offer.deadline,
                  from: {
                    personId: from.id,
                    name: fullName(from),
                  },
                }
              : null,
        };
      }),
  };
}

/** The business's owner, where they are a full person on record (reading never fills anybody in). */
function ownerCard(core: CoreState, organizationId: string) {
  const id = ownerOf(coreAPI(core), organizationId);
  const owner = id ? core.people.get(id as never) : undefined;
  if (!owner?.alive) return null;
  const job = owner.jobId ? core.jobs.get(owner.jobId) : undefined;
  return {
    personId: owner.id,
    name: fullName(owner),
    face: faceOf(core, owner.id, orgPlace(core, organizationId) ?? "office"),
    title:
      job?.organizationId === organizationId ? jobTitleSaid(core, job) : null,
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
      from: { personId: from.id, name: fullName(from) },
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

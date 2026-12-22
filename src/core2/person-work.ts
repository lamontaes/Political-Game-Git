/**
 * What a person does, from the two records that say it: the job they hold
 * (the jobs table) and each office they serve in (the offices engine's
 * serving terms). One reader for every screen that tells it: the person card,
 * the journal and Travel (pool item
 * play-a-relatives-card-and-journal-disagree-on-her-job; owner, Oct 28: "It's
 * just different ways of displaying the same information"). A public office
 * whose seat is also the person's job (a full-time county commissioner) is one
 * thing, told as the office; a part-time office beside an ordinary job is
 * two, and both are told.
 */
import { governmentProperName } from "./government-proper-name";
import {
  OFFICES_MODULE_ID,
  officeById,
  servingTermsOf,
} from "./modules/offices";
import { cabinetSeatTitle } from "./offices-state";
import { coreAPI } from "./state";
import type { CoreState } from "./types";

export interface PersonJob {
  readonly id: string;
  readonly title: string;
  readonly organizationId: string;
}

export interface PersonOffice {
  readonly termId: string;
  readonly officeId: string;
  readonly title: string;
  /** The government the office belongs to, by its place record's proper name ("City of McCall"). */
  readonly governmentName: string | null;
  /** The body the seat belongs to ("Nelson City Council"), when it is one of several seats. */
  readonly bodyName: string | null;
  /** How many seats the office has: more than one is a seat on a body. */
  readonly seats: number;
  /** The organization that pays the seat where the seat is also a job. */
  readonly organizationId: string | null;
}

export interface PersonWork {
  /** The job held now that is not an office's own seat; null for none. */
  readonly job: PersonJob | null;
  /** Each office served in now, the earliest seat first. */
  readonly offices: readonly PersonOffice[];
}

/**
 * A job title said by the place's own kind (Words lead, Nov 14: "city clerk at
 * the Town of Ranchester"). Jobs on a government's payroll carry the title as
 * its source writes it, which begins "City" ("City clerk", "City Attorney"),
 * whatever kind of place employs them. The employer is the government, named
 * by its kind ("Town of Ranchester", "Charter Township of Green"), so the
 * title takes that kind: "town clerk" in a town, "township clerk" in a
 * township, "village clerk" in a village. In a city the title is left as it
 * is ("city clerk at the City of Raymond": people say both words, second
 * words reader, Nov 14). A title that does not begin with "City", or one at an
 * employer whose name carries no kind, is as stored.
 */
export function jobTitleByKind(
  title: string,
  employer: string | null | undefined,
): string {
  if (RECORD_KIND.test(title))
    throw new Error(`"${title}" is a record's kind, not a job's title.`);
  const rest = /^city (?<role>\S.*)$/i.exec(title)?.groups?.role;
  const kind = employer
    ? /^(?:(?:charter|civil|metro) )?(?<kind>town|city|village|borough|township|plantation) of /i
        .exec(employer)
        ?.groups?.kind?.toLowerCase()
    : undefined;
  if (!rest || !kind || kind === "city") return title;
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${rest}`;
}

/** A record's own word for a kind ("legislature-lower"), which nobody is called. */
const RECORD_KIND = /^[a-z\d]+(?:-[a-z\d]+)+$/;

/** A held job's title, said by the kind of government that employs them. */
export function jobTitleSaid(
  core: CoreState,
  job: { readonly title: string; readonly organizationId: string },
): string {
  return jobTitleByKind(
    job.title,
    core.organizations.get(job.organizationId as never)?.name,
  );
}

/**
 * A job as its holder says it, before its article: an office only one person
 * holds is "the governor"; a seat on a body, and any other job, takes "a" or
 * "an" from the English engine (`withArticle` leaves "the" as it is).
 */
export function jobPositionSaid(
  core: CoreState,
  job: {
    readonly id: string;
    readonly personId: string;
    readonly title: string;
    readonly organizationId: string;
  },
): string {
  if (!seatJobOf(job.id)) return jobTitleSaid(core, job);
  const said = officeInSentence(jobTitleSaid(core, job));
  // The one of their offices that is also their job.
  const seat = personWorkOf(core, job.personId).offices.find(
    (office) => office.organizationId,
  );
  const alone = seat
    ? seat.seats === 1
    : cabinetSeatTitle(job.id.replace(/^job:office:/, "")) !== undefined;
  return alone ? `the ${said}` : said;
}

/** A title that names a body of several members, not one seat in it. */
const BODY_TITLE = /\b(?:board|commission|council|committee)\b/i;
/** A body named first and then by what it serves ("Board of Elections"). */
const LEADS_WITH_BODY = /^(?:board|commission|council|committee)\s+of\b/i;
/** A word that already names one seat in a body ("Council Member", "Chairman of the Council"). */
const SEAT_WORD =
  /\b(?:member|chair|chairman|chairwoman|chairperson|president|speaker|clerk|secretary|commissioner|director|delegate)s?\b/i;

/**
 * An office title read in running text: "council member", "U.S. senator".
 * Each word is lower case, except one written in capitals ("U.S.", "DA"),
 * and a form's note in parentheses is left out. A title that names a body
 * ("State Board of Education") is said as one seat in it, the way the
 * council's own seat is "council member": "state board of education member", or
 * "member of the board of elections" for a body named first; it reads in every frame ("served as", "the race for", "sworn in as").
 */
export const officeInSentence = (title: string): string => {
  const said = title
    .trim()
    .split(/(\s+)/)
    .map((word) =>
      /^[A-Z]{2,}[a-z]?$/.test(word.replace(/[^A-Za-z]/g, ""))
        ? word
        : word.toLowerCase(),
    )
    .join("");
  if (!BODY_TITLE.test(said) || SEAT_WORD.test(said)) return said;
  // "Council of the District of Columbia" is said "member of the council of
  // the district of columbia"; "Railroad Commission", "railroad commission
  // member", as "Council" is "council member".
  return LEADS_WITH_BODY.test(said)
    ? `member of the ${said}`
    : `${said} member`;
};

/**
 * The job prefixes a seat's own job carries: a public seat's
 * (`job:public:office:<seat id>:<person>`) and an elected official's
 * (`job:office:<seat id>:<term>`, the President's, a senator's).
 */
const SEAT_JOBS = ["job:public:office:", "job:office:"] as const;
const seatJobOf = (jobId: string, seatId?: string) =>
  SEAT_JOBS.some((prefix) =>
    jobId.startsWith(seatId ? `${prefix}${seatId}:` : prefix),
  );

export function personWorkOf(
  core: Readonly<CoreState>,
  personId: string,
): PersonWork {
  const person = core.people.get(personId as never);
  const held = person?.jobId ? core.jobs.get(person.jobId) : undefined;
  const api = coreAPI(core as CoreState);
  const terms = core.modules.has(OFFICES_MODULE_ID)
    ? servingTermsOf(api, personId)
    : [];
  const offices = [...terms]
    .sort(
      (a, b) =>
        (a.serviceStart ?? a.startDate).localeCompare(
          b.serviceStart ?? b.startDate,
        ) || a.id.localeCompare(b.id),
    )
    .flatMap((term): PersonOffice[] => {
      const office = officeById(api, term.officeId) as unknown as
        | {
            title?: string;
            governmentName?: string;
            jurisdiction?: string;
            bodyName?: string;
            seats?: number;
          }
        | undefined;
      if (!office?.title) return [];
      const seatJob =
        held && seatJobOf(held.id, term.seatId) ? held : undefined;
      return [
        {
          termId: term.id,
          officeId: term.officeId,
          title: office.title,
          governmentName: office.governmentName
            ? governmentProperName(
                office.governmentName,
                office.jurisdiction ?? "",
              )
            : null,
          bodyName: (office.seats ?? 1) > 1 ? (office.bodyName ?? null) : null,
          seats: office.seats ?? 1,
          organizationId: seatJob?.organizationId ?? null,
        },
      ];
    });
  // A job that is an office's own seat is told as that office.
  const seat = held ? seatJobOf(held.id) : false;
  return {
    job:
      held && !seat
        ? {
            id: held.id,
            title: held.title,
            organizationId: held.organizationId,
          }
        : null,
    offices,
  };
}

/** The work a person holds now and what it pays, wherever they hold it. */
export interface WorkHeld {
  readonly title: string;
  /** Pay per hour in minor units; null where no published wage covers it. */
  readonly hourlyMinor: number | null;
  /** The job record, for work held in the played world; null for work kept as their identity's record. */
  readonly jobId: string | null;
  /** The record that says so: the job, or their identity's work fact. */
  readonly recordId: string;
}

/**
 * The work a person holds now: the open job they hold here (the jobs table),
 * else the work they were filled in with where they live (their
 * `identity:work` record, from that town's counts: `workFromHome`). One reader
 * for every engine that weighs what someone would give up; null when they
 * hold none.
 */
export function workHeld(
  core: Readonly<CoreState>,
  personId: string,
): WorkHeld | null {
  const person = core.people.get(personId as never);
  if (!person) return null;
  const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
  if (job && job.endsAt === undefined)
    return {
      title: job.title,
      hourlyMinor:
        job.hourlyMinor ??
        job.wageDailyMinor / Math.max(job.hoursDaily, Number.EPSILON),
      jobId: job.id,
      recordId: job.id,
    };
  if (job) return null;
  const kept = person.pastFacts?.find((f) => f.kind === "identity:work");
  if (!kept) return null;
  const hourly = kept.facts?.hourlyMinor;
  return {
    title: String(kept.facts?.title ?? kept.summary),
    hourlyMinor: hourly === undefined ? null : Number(hourly),
    jobId: null,
    recordId: kept.id,
  };
}

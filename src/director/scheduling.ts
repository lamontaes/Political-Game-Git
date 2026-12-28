/**
 * Scheduling, structure only: the situation types (the board's cards) a
 * stored moment binds, with each type's roles and setting bound from records
 * (docs/design/director-on-core2.md), and no outcome: the board decides that
 * (board.ts). No type holds a sentence. A moment no type can stage writes a
 * coverage row with the reason. Nothing is drawn by chance.
 */
import type { CardFields } from "./card-facts";
import { SPEECH_OCCASION_KIND, familyFactsOf } from "../core2/modules/people";
import { coreAPI } from "../core2/state";
import {
  OFFICES_MODULE_ID,
  allTerms,
  officeById,
  termsOfPerson,
} from "../core2/modules/offices";
import { CAMPAIGN_ACTS } from "../core2/modules/campaigns";
import { ELECTIONS_MODULE_ID, contestPassed } from "../core2/modules/elections";
import { coreSeatOfGovernmentPlace } from "../core2/place-lookup";
import { addDays, ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import type { CoreState, IsoDate, PersonId } from "../core2/types";
import situationJson from "./data/situation-types.json" with { type: "json" };
import { CIVIC_FILLS, civicFill } from "./civic-roles";
import { stakeholders } from "./family-stake";
import { attendedSchool } from "../core2/past";
import type { Moment, PersonLedger } from "./types";
import { cardsByString, causesOnMoment } from "./strings";
import type { EntryBoard } from "./board";
import { isPayrollOrganization } from "../english/journal-words";

const zero = P.zero;
const one = P.one;

export interface SituationRole {
  key: string;
  fill: string;
  count: string;
  present?: boolean;
  moves: readonly string[];
  wants: readonly string[];
  bearing?: string;
}

export interface SituationCause {
  match?: {
    label?: string;
    labelPrefix?: string;
    /** The cause's own kind, whichever channel scored it strongest ("event:speech.heard"). */
    causeKind?: string;
    counterpart?: string;
    echo?: string;
    threadTurn?: string;
    /** With threadTurn: the thread took this turn earlier (a tie that grew back after it soured). */
    afterTurn?: string;
    /** The cause's record names the moment's person among its own people. */
    selfNamed?: boolean;
    /**
     * Facts of the cause's own record, every one of which must hold: a fact
     * ("winnerId") names the moment's person ("is": "subject") or someone
     * else ("other"), is one of the listed values ("equals"), or is a list
     * of people ("outIds") that includes the moment's person ("includes":
     * "subject"). A cause whose record is gone, or lacks the fact, matches
     * nothing.
     */
    causeFacts?: readonly {
      key: string;
      /** The record must not carry the fact. */
      absent?: true;
      is?: "subject" | "other";
      equals?: readonly string[];
      includes?: "subject";
    }[];
    /** What a heard speech was given at: "campaign", "remark" at a meeting, a "hearing" (see speechOccasion). */
    occasion?: string;
    /** How a candidate gave a heard speech, one of these: "town-hall", "speech", "debate" (see speechAct). */
    act?: readonly string[];
    /**
     * The cause's own record names the moment's person (a public comment's
     * speakers): someone who only heard of it from a tie matches nothing, so
     * a hearing is never staged around a speaker who did not speak.
     */
    causeNames?: "subject";
  };
  causeEngine?: string;
  /** The record kind (or kinds, comma-joined) the cause reads, for the scene web. */
  causeRecord?: string;
  reason?: string;
  bind?: Readonly<Record<string, string>>;
  opener?: string;
  opening?: string;
  /** The role whose recorded speech the scene plays, said in its words. */
  said?: string;
  /**
   * The key the exchange's pieces are tagged with when this cause fires the
   * type, in place of the type's own tag key: one purpose, a different
   * reason for each cause (a colleague, a reporter and a lobbyist each speak
   * for their own).
   */
  sceneKey?: string;
  /**
   * Where this cause stages the type, when it is not the type's own order of
   * settings: a vote trade is asked for in the chamber its record names.
   */
  setting?: readonly string[];
}

/** Who may receive a scene (director-casting-rule-on-every-scene-kind): read before a cast is staged. */
export interface ReceiveRule {
  /** "any": no age rule beyond the type's own causes. */
  age: "any";
  /** "apart": the one who comes, calls or asks does not live with the person. */
  counterpart: "any" | "apart";
  /** "serving": a seat or chamber setting is staged only for someone who holds an office. */
  seat: "any" | "serving";
}

/** Settings at an office's seat: the chamber and the members' own seats. */
const SEAT_SETTINGS: ReadonlySet<string> = new Set(["seat", "chamber"]);

/**
 * Whether a cast may be staged for the person whose scene it is, by the
 * type's receive rule: the asker does not live with them where the rule says
 * apart, and a seat or chamber scene reaches only someone serving in office.
 */
export function receives(
  core: Readonly<CoreState>,
  personId: PersonId,
  rule: ReceiveRule | undefined,
  askerIds: readonly PersonId[],
  settingKind: string,
): boolean {
  const person = core.people.get(personId);
  if (!person) return false;
  if (rule?.counterpart === "apart") {
    const home = new Set(
      core.households.get(person.householdId)?.memberIds ?? [],
    );
    if (askerIds.some((id) => id !== personId && home.has(id))) return false;
  }
  if (SEAT_SETTINGS.has(settingKind) && !serving(core, personId)) return false;
  return true;
}

/** Whether a person serves a term in any office now. */
export function serving(
  core: Readonly<CoreState>,
  personId: PersonId,
): boolean {
  const api = coreAPI(core as CoreState);
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return false;
  return (termsOfPerson(api, personId) as unknown as { status: string }[]).some(
    (term) => term.status === "serving",
  );
}

export interface SituationType extends CardFields {
  key: string;
  /** The purpose its talk plays (purpose-arcs.json); the family its reads are named for. */
  purpose?: string;
  /** The role that comes, calls or asks. */
  asker?: string;
  /** Who may receive the scene; a cast that breaks it goes to the journal. */
  receive?: ReceiveRule;
  roles: readonly SituationRole[];
  setting: readonly string[];
  timing: string;
  causes: readonly SituationCause[];
  /**
   * A scene that never stops the player's day: it waits its turn by the life's
   * pace however strongly it was felt (an invitation to a cause meeting).
   */
  waits?: boolean;
  /**
   * "day": the scene's setting stands in for a room it has no picture of yet
   * (a debate's stage), so its opening says only the day and the lead says
   * who is there and why, never a placement like "out and about" (Fable A,
   * Nov 13, rule 13: "a debate opens in the room it is held in, never from a
   * street stop").
   */
  arrivesBy?: "day";
  /**
   * A scene that is an event in itself (a swearing-in, owner Oct 29; a
   * person's own first date, the proposal they are asked, the birth of their
   * child, family life report 1, Nov 14): it stops the day however strongly
   * the moment was felt, for the one whose record it is.
   */
  stopsDay?: boolean;
  /**
   * The player's office stop this scene's stop follows (a desk visit follows
   * the desk switch): switched off, the scene does not stop the day, and
   * nothing is decided for the player (owner's card, Nov 14, 02:03Z).
   */
  stopSwitch?: string;
  /**
   * A scene about one record's own decision (a member's vote on one bill):
   * each cause stages its own, never taken into another sitting or held back
   * by the repeat window.
   */
  eachCause?: boolean;
  /**
   * The player asks it of someone (to sign on, to vote, to serve, at a
   * door): the player's own act is the scene's cause.
   */
  playerAsks?: boolean;
  /**
   * The scene is the player's own decision on a record that stays open until
   * they answer or its window closes (a governor's emergency offer): the
   * season cap never holds one back, because a cause with an outcome still
   * to come is not a repeat of a settled scene.
   */
  openDecision?: boolean;
  /**
   * What keeps the scene worth staging: "contest-open" for a scene about a
   * race (a rival's word of it), which is not staged once the cause's
   * contest has had its election day. Absent: no such condition.
   */
  liveWhile?: "contest-open";
  /** The decision the scene is for, when it has one ("ballot": the vote is cast here). */
  choice?: string;
  /**
   * Types whose scene this one gives way to: when a moment binds both, only
   * the type named here is staged, so one cause never stages two scenes
   * (a lost job told at home stands in for the same loss told at work).
   */
  yieldsTo?: readonly string[];
  /**
   * What kind of occasion the scene is, which decides whether an office
   * holder in it sits, stands or takes a podium (the people pack's postures,
   * agreed with People, Oct 29): "ceremony" for a swearing-in.
   */
  occasion?: string;
}

export interface SituationLibrary {
  version: string;
  scheduling: {
    paces: Readonly<Record<string, number>>;
    paceBands: readonly { band: string; maxAge?: number }[];
    trailingDays: number;
    /** The most scenes of one type in a season's window of days. */
    seasonCap: { value: number; days: number };
    /** How many times its pace a life's year holds by standing: in office, filed, neither (board.ts standingMultiplier). */
    standingPace?: { office: number; filed: number; none: number };
    /** Record kinds that are a person's own act when they name them (board.ts ownCause). */
    ownActKinds?: { kinds: readonly string[] };
    /** How many days an `ended:` fact holds after the scene's reply (card-facts.ts). */
    endedDays?: { value: number };
    /** Refusals of one scene by the same asker before the board excludes a further ask (card-facts.ts cardCut). */
    noesBeforeExcluded?: { value: number };
    openDays: Readonly<Record<string, number>>;
    /** Moments that stage their family scene when a household member is in them. */
    householdScenes: readonly string[];
    /** Records of the whole household that stage a family scene for each member. */
    householdRecordScenes?: readonly string[];
    /** Records of the subject's own life that name them, met the same day: a filing, the count of their race, a story against them. */
    ownRecordScenes?: readonly string[];
    /** Where an own-record scene is met that day (home by default). */
    ownRecordSettings?: readonly string[];
    /**
     * Label prefixes of moments met where the player is that day (scenes
     * from circumstance): staged on the day whatever their impact, their
     * spacing kept by their producer (circumstance.ts).
     */
    metWhereYouAre?: readonly string[];
  };
  types: readonly SituationType[];
}

export const SITUATION_LIBRARY = situationJson as unknown as SituationLibrary;

export interface SceneBinding {
  typeKey: string;
  roles: { role: string; personIds: PersonId[]; bearing?: string }[];
  /** Everyone the records place in the scene, for staging. */
  presentIds: PersonId[];
  /**
   * Why each person present is there, decided once here: the fill of the
   * role that cast them (subject, household, coworkers, counterpart, kin,
   * the civic roles). Every view stages these people for these reasons and
   * no others (the plan of Oct 28, section 3: "One cast, decided once").
   */
  presentReasons: Record<PersonId, string>;
  setting: { kind: string; recordId: string; seat?: true };
  timing: string;
  opener?: string;
  opening?: string;
  reason?: string;
  /** The role whose recorded speech the scene plays (the address heard at home). */
  said?: string;
  openUntil: IsoDate;
  /** Later moments of the same day this sitting took in, each with its cause record. */
  joined?: { momentId: string; causeId: string }[];
}

export interface CoverageRow {
  momentId: string;
  personId: PersonId;
  label: string;
  impact: number;
  /** "no-type", "role-unbound" or "no-place". */
  reason: string;
  typeKey?: string;
  detail?: string;
}

export interface ScheduleEntry {
  momentId: string;
  date: IsoDate;
  /** "scene-now", "scene-waiting" or "journal-line". */
  outcome: string;
  mode: string;
  /** The scene stops the day (impact at or over the interrupt line, or a rule in stopsBecause). */
  interrupt: boolean;
  /**
   * The rules that stopped the day, for dev mode's trace: "impact" (at or
   * over the interrupt line), "household" (the household's own record, met
   * at home), "own-record" (the subject's own record, met where its scene is
   * set: scheduling.ownRecordSettings), "met-here" (a circumstance where the
   * player is), "tie" (a tie that turned with someone just seen),
   * "stops-day" (a type that stops the day for its subject).
   */
  stopsBecause?: (
    "impact" | "household" | "own-record" | "met-here" | "tie" | "stops-day"
  )[];
  /** The scene the game starts with: shown before the player does anything, and never a stop on the clock. */
  opensTheGame?: true;
  stopsSkip: boolean;
  /** The core player stop registered for this moment, when its person is controlled. */
  stop?: { recordId: string; at: { date: IsoDate; minuteOfDay: number } };
  rank: number;
  pace: number;
  bindings: SceneBinding[];
  /**
   * The types this cause bound that were held back, and why: the type's
   * season was full (`season-cap`), or a letter would have asked the same with
   * nothing on record since (`nothing-changed`), or a friend has nothing
   * to ask that the game can settle (`nothing-to-ask`: no town meeting
   * posted that the player may come to). The journal tells these.
   */
  heldBack?: {
    typeKey: string;
    reason: "season-cap" | "nothing-changed" | "nothing-to-ask";
  }[];
  /**
   * The bound scenes with a purpose the player has answered, by type: a
   * record that stages several plays each in turn, the next once one ends.
   */
  answered?: string[];
  /** The bound scenes the player met with silence or walked out of, by type, and which it was: over, with nothing said. */
  passed?: Record<string, "silence" | "leaving">;
  /** The reply records the player's answers wrote, for the journal to tell. */
  replies?: string[];
  coverage?: CoverageRow;
  /** Who is there with the player on a day out (a resident at their door, a donor on the phone), and the day: their talk opens when the player turns to them. */
  meets?: { personId: PersonId; on: IsoDate };
  /** The second scene of a day at the doors: the moment of the first, which the season's cap counts for both. */
  secondOf?: string;
  /** What the day's board did with the moment: its cards' cuts, its score, the pick (board.ts). */
  board?: EntryBoard;
  /**
   * Why a waiting scene closed without playing: its open days ran out before
   * the player met it ("not met in time"). Its outcome is then a journal line.
   */
  closed?: string;
}

/** About how many scenes a year this life carries now, by band of childhood agency. */
export function paceOf(
  library: SituationLibrary,
  birthDate: IsoDate,
  date: IsoDate,
): number {
  const age = ageOnDate(makeIsoDate(birthDate), makeIsoDate(date));
  const band = library.scheduling.paceBands.find(
    (row) => row.maxAge === undefined || age <= row.maxAge,
  );
  if (!band) throw new Error(`No pace band covers age ${age}.`);
  const pace = library.scheduling.paces[band.band];
  if (pace === undefined) throw new Error(`No pace for band ${band.band}.`);
  return pace;
}

/**
 * Where a moment ranks among its person's moments over the trailing year,
 * itself included: 1 for the one that matters most. Equal impacts rank the
 * earlier moment first. Reads only that year.
 */
export function paceRank(
  library: SituationLibrary,
  book: PersonLedger,
  moment: Moment,
): number {
  const since = addDays(
    makeIsoDate(moment.date),
    -library.scheduling.trailingDays,
  );
  let rank = one;
  for (let index = book.moments.length - one; index >= zero; index -= one) {
    const other = book.moments[index]!;
    if (other.date <= since) break;
    if (other.id === moment.id) continue;
    if (other.impact > moment.impact) rank += one;
    else if (other.impact === moment.impact && other.date < moment.date)
      rank += one;
  }
  return rank;
}

/** The occasions the speech engine's kinds are told as: a remark, a hearing, a press attack. */
const OCCASION_OF_KIND: Readonly<Record<string, string>> = {
  "public-comment": "remark",
  testimony: "remark",
  "committee-hearing": "hearing",
  attack: "press",
};
const CAMPAIGN_ACT_SET: ReadonlySet<string> = new Set(CAMPAIGN_ACTS);

/**
 * What a heard speech was given at: a campaign stop, a remark at a meeting, a
 * hearing, a party meeting, a press attack or a state address. A council
 * remark is not a campaign event. Read from the occasion the speech engine's
 * record carries (each producer writes it), never from the shape of its id.
 */
export function speechOccasion(
  core: Readonly<CoreState>,
  causeId: string,
): string | undefined {
  const facts = core.durableLog.get(causeId)?.facts;
  const said = facts?.occasion;
  if (typeof said === "string" && said) return said;
  const kind = facts?.[SPEECH_OCCASION_KIND];
  if (typeof kind !== "string" || !kind) return undefined;
  // A debate's answers are broadcast, not given in a room: the debate is its
  // own occasion, never a campaign stop (words-debate-answers-not-campaign-stops).
  if (kind === "debate") return "debate";
  if (CAMPAIGN_ACT_SET.has(kind)) return "campaign";
  return OCCASION_OF_KIND[kind] ?? kind;
}

/**
 * How a candidate gave a heard speech: the campaign act the speech record's
 * occasion names, so a town hall heard in the room is told apart from a
 * debate heard on the broadcast.
 */
export function speechAct(
  core: Readonly<CoreState>,
  causeId: string,
): string | undefined {
  const kind = core.durableLog.get(causeId)?.facts?.[SPEECH_OCCASION_KIND];
  return typeof kind === "string" && CAMPAIGN_ACT_SET.has(kind)
    ? kind
    : undefined;
}

export function causeMatches(
  cause: SituationCause,
  book: PersonLedger,
  moment: Moment,
  core: Readonly<CoreState>,
): boolean {
  const match = cause.match;
  if (!match) return false;
  for (const want of match.causeFacts ?? []) {
    const fact = core.durableLog.get(moment.causeId)?.facts?.[want.key];
    // A fact the record must not carry (an interview the player did not sit
    // for has no `sat`): a record the log did not keep carries none.
    if (want.absent) {
      if (fact) return false;
      continue;
    }
    if (typeof fact !== "string" || !fact) return false;
    if (want.is && (fact === moment.personId) !== (want.is === "subject"))
      return false;
    if (want.equals && !want.equals.includes(fact)) return false;
    if (
      want.includes === "subject" &&
      !(JSON.parse(fact) as unknown[]).includes(moment.personId)
    )
      return false;
  }
  if (
    match.occasion !== undefined &&
    speechOccasion(core, moment.causeId) !== match.occasion
  )
    return false;
  if (match.act && !match.act.includes(speechAct(core, moment.causeId) ?? ""))
    return false;
  if (
    match.causeNames === "subject" &&
    !core.durableLog.get(moment.causeId)?.personIds.includes(moment.personId)
  )
    return false;
  if (match.selfNamed && !moment.selfNamed) return false;
  if (match.label !== undefined && moment.label !== match.label) return false;
  if (match.causeKind !== undefined && moment.causeKind !== match.causeKind)
    return false;
  if (
    match.labelPrefix !== undefined &&
    !moment.label.startsWith(match.labelPrefix)
  )
    return false;
  if (match.counterpart === "none" && moment.counterpartIds.length)
    return false;
  if (match.counterpart === "some" && !moment.counterpartIds.length)
    return false;
  if (
    match.echo !== undefined &&
    !moment.echoes.some((row) => row.reason === match.echo)
  )
    return false;
  if (match.threadTurn !== undefined) {
    const turned = moment.counterpartIds.some((id) =>
      book.threads
        .get(id)
        ?.turns.some(
          (turn) =>
            turn.momentId === moment.id && turn.turn === match.threadTurn,
        ),
    );
    if (!turned) return false;
    if (match.afterTurn !== undefined) {
      const earlier = moment.counterpartIds.some((id) =>
        book.threads
          .get(id)
          ?.turns.some(
            (turn) =>
              turn.momentId !== moment.id && turn.turn === match.afterTurn,
          ),
      );
      if (!earlier) return false;
    }
  }
  return true;
}

function alive(core: Readonly<CoreState>, id: PersonId): boolean {
  return core.people.get(id)?.alive === true;
}

/** Who fills a role, read from records on the moment's day. */
/** Who answers for a subject at home, in order: parents, then other older kin. */
const GUARDIAN_RELATIONS: readonly (readonly string[])[] = [
  ["parent", "other-parent"],
  ["grandparent", "aunt-or-uncle"],
];

function fillRole(
  fill: string,
  core: Readonly<CoreState>,
  book: PersonLedger,
  moment: Moment,
  setting: string | undefined,
  taken: ReadonlySet<PersonId>,
): PersonId[] {
  const subject = core.people.get(moment.personId);
  // Closest first: the standing tie, then recorded closeness, then the record ID.
  const closest = (ids: PersonId[]) =>
    ids.sort((a, b) => {
      const left = book.threads.get(a);
      const right = book.threads.get(b);
      return (
        (right?.tie ?? zero) - (left?.tie ?? zero) ||
        (right?.closeness ?? zero) - (left?.closeness ?? zero) ||
        a.localeCompare(b)
      );
    });
  const household = () =>
    closest(
      [
        ...(core.households.get(subject?.householdId ?? "")?.memberIds ?? []),
      ].filter((id) => alive(core, id) && !taken.has(id)),
    );
  const otherHousehold = () => {
    const other = core.people.get(moment.counterpartIds[zero] ?? "");
    return [...(core.households.get(other?.householdId ?? "")?.memberIds ?? [])]
      .filter((id) => alive(core, id) && !taken.has(id))
      .sort();
  };
  const coworkers = () => {
    const job = subject?.jobId ? core.jobs.get(subject.jobId) : undefined;
    if (!job) return [];
    return [...(core.finance.jobsByOrganization.get(job.organizationId) ?? [])]
      .map((id) => core.jobs.get(id)!)
      .filter((row) => row.endsAt === undefined && !taken.has(row.personId))
      .map((row) => row.personId)
      .filter((id) => alive(core, id))
      .sort();
  };
  switch (fill) {
    case "subject":
      return [moment.personId];
    case "counterpart":
      // Like the subject, the counterpart may fill two roles: a bearer telling news about themself.
      return moment.counterpartIds.slice(zero, one);
    case "household":
      return household();
    case "bereaved": {
      // Those who lost the same person: the living family the deceased's
      // record names (a parent's widow, their children, their siblings), the
      // subject's own household first, then the closest, never the subject.
      // A funeral at a venue has no one "present" by setting.
      const gone = core.people.get(moment.counterpartIds[zero] ?? "");
      if (!gone) return [];
      const home = new Set(household());
      const kin = closest(
        [...gone.familyIds].filter(
          (id) => id !== moment.personId && alive(core, id) && !taken.has(id),
        ),
      );
      return [
        ...kin.filter((id) => home.has(id)),
        ...kin.filter((id) => !home.has(id)),
      ];
    }
    case "household-stake":
      // The household members the filing puts something of theirs at risk
      // for, strongest first; none, and the scene is not staged.
      return stakeholders(core, moment.personId, moment.causeId, household());
    case "decider": {
      // Who decided the cause, from its record's facts (a layoff's owner): a living person, never the subject.
      const id = core.durableLog.get(moment.causeId)?.facts?.decidedBy;
      return id && id !== moment.personId && alive(core, id) ? [id] : [];
    }
    case "cause-named": {
      // The first person the cause record names, living or not (whom a
      // death is about), never the subject.
      const id = core.durableLog.get(moment.causeId)?.personIds[zero];
      return id && id !== moment.personId && core.people.has(id) ? [id] : [];
    }
    case "winner": {
      // Who a count's record says won (its winnerId), never the subject.
      const id = core.durableLog.get(moment.causeId)?.facts?.winnerId;
      return id && id !== moment.personId && alive(core, id) ? [id] : [];
    }
    case "kin-visiting": {
      // Kin who come to see what the cause record is about, never someone the
      // record names (a new baby's own parents are not its visitors).
      const named = new Set<string>(
        core.durableLog.get(moment.causeId)?.personIds ?? [],
      );
      return closest(
        [...book.threads.values()]
          .filter(
            (thread) =>
              thread.kin.length &&
              !named.has(thread.otherId) &&
              alive(core, thread.otherId) &&
              !taken.has(thread.otherId),
          )
          .map((thread) => thread.otherId),
      );
    }
    case "kin":
      return closest(
        [...book.threads.values()]
          .filter(
            (thread) =>
              thread.kin.length &&
              alive(core, thread.otherId) &&
              !taken.has(thread.otherId),
          )
          .map((thread) => thread.otherId),
      );
    case "coworkers":
      return coworkers();
    case "former-coworkers": {
      // The people still working where the cause's job was (a last day).
      const left = core.jobs.get(moment.causeId);
      if (!left) return [];
      return [
        ...(core.finance.jobsByOrganization.get(left.organizationId) ?? []),
      ]
        .map((id) => core.jobs.get(id)!)
        .filter(
          (row) =>
            row.endsAt === undefined &&
            row.personId !== moment.personId &&
            !taken.has(row.personId),
        )
        .map((row) => row.personId)
        .filter((id) => alive(core, id))
        .sort();
    }
    case "present":
      return setting === "home"
        ? household()
        : setting === "workplace"
          ? coworkers()
          : setting === "other-home"
            ? // At someone else's home (a door knocked): who else lives there.
              otherHousehold()
            : [];
    case "authority": {
      // At home: the subject's parent on record who lives with them, else
      // another older relative in the household (a guardian).
      const kinIn = familyFactsOf(subject);
      const members = household();
      for (const relations of GUARDIAN_RELATIONS) {
        const found = members.filter((id) =>
          relations.includes(kinIn.get(id)?.relation ?? ""),
        );
        if (found.length) return found;
      }
      return [];
    }
    default:
      // The civic roles come from the offices, voting and press records.
      if (CIVIC_FILLS.has(fill))
        return civicFill(fill, core, moment, taken, closest);
      // Classmates, absent and the clerk have no records in the new core yet.
      return [];
  }
}

/**
 * Whether an organization is somewhere people meet. A government's payroll
 * body (its treasury) is the employer on an official's job record, not a
 * room: an official's meeting is in the chamber, at the seat, or wherever
 * the record puts the two of them, which the type's next setting reads.
 */
function isRoom(core: Readonly<CoreState>, organizationId: string): boolean {
  const organization = core.organizations.get(organizationId);
  return !organization || !isPayrollOrganization(organization);
}

/**
 * Where an officeholder's government sits (an address is given at the
 * capitol, not in the town that watched it), named as a venue.
 */
function seatSetting(
  core: Readonly<CoreState>,
  subject: { readonly id: PersonId },
): { kind: string; recordId: string; seat: true } | undefined {
  const api = coreAPI(core as CoreState);
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return undefined;
  const term = (
    allTerms(api) as unknown as {
      personId: string;
      officeId: string;
      status: string;
    }[]
  ).find((row) => row.personId === subject.id && row.status === "serving");
  const office = term
    ? (officeById(api, term.officeId) as unknown as
        { jurisdiction: string } | undefined)
    : undefined;
  const seat = office
    ? coreSeatOfGovernmentPlace(
        office.jurisdiction === "US" ? "US-FEDERAL" : office.jurisdiction,
      )
    : null;
  return seat
    ? {
        kind: "venue",
        recordId: seat.place.context.jurisdiction.id,
        seat: true as const,
      }
    : undefined;
}

/** The first of the type's settings the records can place. */
export function resolveSetting(
  kind: string,
  core: Readonly<CoreState>,
  moment: Moment,
  peopleBound: number,
): { kind: string; recordId: string; seat?: true } | undefined {
  const subject = core.people.get(moment.personId);
  if (!subject) return undefined;
  const counterpart = moment.counterpartIds[zero]
    ? core.people.get(moment.counterpartIds[zero]!)
    : undefined;
  const job = subject.jobId ? core.jobs.get(subject.jobId) : undefined;
  switch (kind) {
    case "home":
      return { kind, recordId: subject.householdId };
    case "other-home":
      return counterpart && counterpart.householdId !== subject.householdId
        ? { kind, recordId: counterpart.householdId }
        : undefined;
    case "workplace": {
      // A job that just ended is no longer on the person; the cause's record names the employer.
      // A moment caused by a job (a first or last day) is at that job's employer.
      const employer =
        core.jobs.get(moment.causeId)?.organizationId ??
        job?.organizationId ??
        core.durableLog.get(moment.causeId)?.facts?.organizationId;
      return employer && isRoom(core, employer)
        ? { kind, recordId: employer }
        : undefined;
    }
    case "seat":
      return seatSetting(core, subject);
    case "office": {
      // The office the cause record names (the executive's, for a bill on
      // the desk); otherwise an officeholder's office is their post's
      // employer on record.
      const office = core.durableLog.get(moment.causeId)?.facts?.officeId;
      if (typeof office === "string" && office)
        return { kind, recordId: office };
      if (job?.organizationId && isRoom(core, job.organizationId))
        return { kind, recordId: job.organizationId };
      // An official whose employer is their government's treasury meets at
      // the government's seat, read from the record the "seat" setting reads.
      return seatSetting(core, subject);
    }
    case "letter":
    case "phone":
      // A letter, like a call, is between two people; its record is the cause.
      return peopleBound > one ? { kind, recordId: moment.causeId } : undefined;
    case "public":
      return { kind, recordId: subject.placeId };
    case "venue":
      return moment.placeId ? { kind, recordId: moment.placeId } : undefined;
    case "chamber": {
      // The body the cause record names (the chamber a vote trade was made in).
      const chamber = core.durableLog.get(moment.causeId)?.facts?.chamber;
      return typeof chamber === "string" && chamber
        ? { kind, recordId: chamber }
        : undefined;
    }
    case "school": {
      // The school the subject attended, from the school engine's record.
      const school = attendedSchool(core, subject.id)?.schoolId;
      return school ? { kind, recordId: school } : undefined;
    }
    default:
      // A letter needs records the new core does not keep yet.
      return undefined;
  }
}

function bindType(
  type: SituationType,
  cause: SituationCause,
  core: Readonly<CoreState>,
  book: PersonLedger,
  moment: Moment,
  library: SituationLibrary,
  preferred?: string,
): SceneBinding | { failure: string; detail: string } {
  let failure: { failure: string; detail: string } | undefined;
  const own = cause.setting ?? type.setting;
  const settings =
    preferred && own.includes(preferred)
      ? [preferred, ...own.filter((kind) => kind !== preferred)]
      : own;
  for (const settingKind of settings) {
    const taken = new Set<PersonId>();
    const roles: SceneBinding["roles"] = [];
    let unbound: string | undefined;
    // Subject and counterpart first, so wider fills exclude them.
    const ordered = [...type.roles].sort((a, b) => {
      const rank = (role: SituationRole) => {
        const fill = cause.bind?.[role.key] ?? role.fill;
        return fill === "subject" ? zero : fill === "counterpart" ? one : P.two;
      };
      return rank(a) - rank(b);
    });
    for (const role of ordered) {
      const fill = cause.bind?.[role.key] ?? role.fill;
      const found = fillRole(fill, core, book, moment, settingKind, taken);
      const people = role.count === "one" ? found.slice(zero, one) : found;
      if (role.count === "one" && !people.length) {
        unbound = `${role.key} (${fill})`;
        break;
      }
      for (const id of people) taken.add(id);
      roles.push({
        role: role.key,
        personIds: people,
        ...(role.bearing ? { bearing: role.bearing } : {}),
      });
    }
    if (unbound) {
      failure = { failure: "role-unbound", detail: unbound };
      continue;
    }
    const setting = resolveSetting(settingKind, core, moment, taken.size);
    if (!setting) {
      failure ??= { failure: "no-place", detail: settingKind };
      continue;
    }
    const presentRoles = new Set(
      type.roles.filter((role) => role.present !== false).map((row) => row.key),
    );
    const presentReasons: Record<PersonId, string> = {};
    for (const role of type.roles)
      if (presentRoles.has(role.key))
        for (const id of roles.find((row) => row.role === role.key)
          ?.personIds ?? [])
          presentReasons[id] ??= cause.bind?.[role.key] ?? role.fill;
    return {
      typeKey: type.key,
      roles,
      presentIds: [
        ...new Set(
          roles
            .filter((row) => presentRoles.has(row.role))
            .flatMap((row) => row.personIds),
        ),
      ].sort(),
      presentReasons,
      setting,
      timing: type.timing,
      ...(cause.opener ? { opener: cause.opener } : {}),
      ...(cause.opening ? { opening: cause.opening } : {}),
      ...(cause.reason ? { reason: cause.reason } : {}),
      ...(cause.said ? { said: cause.said } : {}),
      openUntil: addDays(
        makeIsoDate(moment.date),
        library.scheduling.openDays[type.timing] ?? zero,
      ),
    };
  }
  return failure ?? { failure: "no-place", detail: settings.join(",") };
}

/** A moment's bound cards before any outcome is decided (bindMoment). */
export interface BoundMoment {
  /** Every type a cause on the moment's strings bound, in library order. */
  found: SceneBinding[];
  /** Those still staged once a type yields to another and a race has passed. */
  staged: SceneBinding[];
  /** Why each found type that is not staged was cut: it yields, or its race has passed. */
  cuts: ReadonlyMap<string, "contest-passed" | "yields">;
  /** The first type that matched and could not bind, with why. */
  coverage?: CoverageRow;
}

/**
 * The cards a moment binds, with their cause and cast, and no outcome: only
 * the causes on the moment's own strings are tried (strings.ts), each for a
 * type that binds.
 */
export function bindMoment(
  core: Readonly<CoreState>,
  book: PersonLedger,
  moment: Moment,
  options: { preferredSettings?: ReadonlyMap<string, string> },
  library: SituationLibrary = SITUATION_LIBRARY,
): BoundMoment {
  const found: SceneBinding[] = [];
  let coverage: CoverageRow | undefined;
  // Only the causes on the moment's own strings are tried (strings.ts), in
  // the library's order: type by type, cause by cause.
  for (const { type, cause } of causesOnMoment(
    cardsByString(library),
    moment,
  )) {
    if (!causeMatches(cause, book, moment, core)) continue;
    const bound = bindType(
      type,
      cause,
      core,
      book,
      moment,
      library,
      options.preferredSettings?.get(type.key),
    );
    if ("failure" in bound)
      coverage ??= {
        momentId: moment.id,
        personId: moment.personId,
        label: moment.label,
        impact: moment.impact,
        reason: bound.failure,
        typeKey: type.key,
        detail: bound.detail,
      };
    else if (!found.some((row) => row.typeKey === bound.typeKey))
      found.push(bound);
  }
  // One cause stages one scene: a type that yields to another bound for this
  // moment is dropped (what the player allows is decided after).
  const cuts = new Map<string, "contest-passed" | "yields">();
  for (const row of found) {
    const type = library.types.find((each) => each.key === row.typeKey);
    if (
      type?.liveWhile === "contest-open" &&
      core.modules.has(ELECTIONS_MODULE_ID)
    ) {
      const contestId = core.durableLog.get(moment.causeId)?.facts?.contestId;
      if (
        typeof contestId === "string" &&
        contestPassed(coreAPI(core as CoreState), contestId)
      ) {
        cuts.set(row.typeKey, "contest-passed");
        continue;
      }
    }
    const yields = type?.yieldsTo ?? [];
    if (found.some((other) => yields.includes(other.typeKey)))
      cuts.set(row.typeKey, "yields");
  }
  const staged = found.filter((row) => !cuts.has(row.typeKey));
  return { found, staged, cuts, ...(coverage ? { coverage } : {}) };
}

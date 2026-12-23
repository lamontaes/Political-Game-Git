/**
 * What the player's office came to since a day, a line each: every duty done,
 * by them or left to their character, and every one let go by, without the
 * routine sittings (`ROUTINE`). Read from the
 * acts and the let-go records the office day keeps; the words are the labels
 * in controls.json, and nothing here is stored.
 */
import { capitalized, dateWords } from "../english/plain-words.mjs";
import { appointmentsIn } from "../core2/modules/executive";
import { interviewsFor, outletsHere } from "../core2/modules/press";
import { custodyPersonOf } from "../core2/modules/justice";
import { lawChain } from "../core2/modules/laws";
import { townHallById } from "../core2/modules/bodies-reads";
import {
  addressSeason,
  dutiesAhead,
  officeActsOf,
  officeHost,
  budgetSeason,
  OPENING_ACT,
  type OfficeActRow,
  type PutOffRow,
} from "../core2/modules/office-day";
import { officeInSentence } from "../core2/person-work";
import { coreAPI } from "../core2/state";
import type { CoreAPI, CoreState } from "../core2/types";
import controls from "./data/controls.json" with { type: "json" };
import { personName } from "./legislature";
import { committeeSaid, orderSaid, outletSaid } from "./office-duties";

export interface ToldLine {
  /** The record the line is from. */
  readonly key: string;
  readonly date: string;
  readonly line: string;
  /** What became of it: a yearly duty gone for the year, one let go by, one decided for the player, or done. */
  readonly came: "missed" | "passed" | "decided" | "done";
  /** The duty it was: a later line about the same one says what became of a let-go. */
  readonly about: string;
}

const {
  lines: LINES,
  row: ROW,
  again: AGAIN,
  noTime: NO_TIME,
} = controls.officeTold;

/** The label with its facts put in; a missing label or fact is a fault, never a blank on the screen. */
function say(key: string, facts: Record<string, string | undefined> = {}) {
  const label = (LINES as Readonly<Record<string, string>>)[key];
  if (!label) throw new Error(`What came of ${key} has no words`);
  return label.replace(/\{(\w+)\}/g, (_, fact: string) => {
    const value = facts[fact];
    if (!value) throw new Error(`What came of ${key} has no ${fact}`);
    return value;
  });
}

/** What a state entry was about, from the id it was kept under. */
const subjectOf = (act: OfficeActRow): string =>
  act.recordId.slice(`${act.personId}:${act.date}:${act.kind}:`.length);

/** Whether the player let it go by: a ruling not made, an address not given. */
const letPass = (act: OfficeActRow): boolean => act.detail === "passed";

/** The answers that turn a duty down: told with the ones let go by, not with what was done. */
const TURNED_DOWN: ReadonlySet<string> = new Set([
  "attend:no",
  "appointment:no",
  "office-hours:no",
]);

/** What one act of the office came to, or null for one the player saw for themselves: a vote, a floor day, the morning brief. */
function actLine(core: CoreState, act: OfficeActRow): string | null {
  const api = coreAPI(core);
  switch (act.kind) {
    case "town-hall": {
      const came = townHallById(api, act.recordId)?.attendeeIds.length;
      if (came === undefined)
        throw new Error(`No town hall ${act.recordId} on record`);
      return came
        ? say("town-hall", { n: String(came) })
        : say("town-hall:empty");
    }
    case "interview": {
      const asked = interviewsFor(api, act.personId).find(
        (row) => row.id === act.recordId,
      );
      const outlet = outletsHere(api).find((row) => row.id === asked?.outletId);
      return say(
        asked?.status === "declined" ? "interview:declined" : "interview",
        { outlet: outlet && outletSaid(core, outlet.organizationId) },
      );
    }
    case "talk-to-colleague":
      return say(act.kind, {
        name: personName(core, act.recordId.split("|").at(-1)!),
      });
    case "name-department-head":
      return namedLine(core, lawChain(api).townPlaceId, act.recordId);
    case "appointment":
      // The entry says only that the job was taken up; the naming itself is its own act.
      return act.detail === "appointment:yes"
        ? null
        : act.detail === "appointment:no"
          ? say("appointment:no")
          : namedLine(core, lawChain(api).stateKey, act.recordId);
    case "clemency": {
      const petitioner = custodyPersonOf(api, subjectOf(act));
      return say(letPass(act) ? "clemency:passed" : act.detail, {
        name: petitioner && personName(core, petitioner),
      });
    }
    case "committee":
    case "interim-committee":
      return say(`${act.detail}:${act.kind}`, {
        committee: committeeSaid(subjectOf(act)),
      });
    case "caucus":
    case "legislative-leaders":
      return say(`${act.detail}:${act.kind}`);
    case "executive-order":
      return say(act.detail, { order: orderSaid(subjectOf(act)) });
    case "district-office":
      return say(act.detail);
    case "state-of-the-state":
      return say(letPass(act) ? "state-of-the-city:passed" : act.detail);
    case "budget-proposal":
      return say(act.how === "staff" ? "budget:staff" : act.detail);
    case "office-hours":
      return say(act.how === "staff" ? "office-hours:staff" : act.kind);
    case "cut-ribbon":
    case "state-of-the-city":
      return say(act.kind);
    case "propose-budget":
    case "budget-request":
      return say(act.how === "staff" ? "budget:staff" : act.kind);
    case "joint-address":
      return say(letPass(act) ? "state-of-the-city:passed" : act.kind);
    default:
      if (SEEN.has(act.kind)) return null;
      throw new Error(`What came of ${act.kind} has no words`);
  }
}

/** The acts the player saw for themselves, or that "What you have done" tells: the votes, the desk, the floor and the president's own days. */
const SEEN: ReadonlySet<string> = new Set([
  "vote",
  "attend",
  "speak",
  "sign",
  "veto",
  "item-veto",
  "case",
  "floor-session",
  "nominate",
  "daily-brief",
  "whip-ask",
  "filing",
  "trip",
  "vice-president-trip",
]);

/** Who was named to a job, or that nobody was. */
function namedLine(core: CoreState, government: string, id: string): string {
  const row = appointmentsIn(coreAPI(core), government).find(
    (post) => post.id === id,
  );
  return row
    ? say("name-department-head", {
        name: personName(core, row.holderId),
        title: officeInSentence(row.title),
      })
    : say("name-department-head:none");
}

/** The last day of the season a duty let go by belonged to, where it has one. */
function seasonEnd(api: CoreAPI, row: PutOffRow): string | undefined {
  const { personId, kind, date } = row;
  if (kind === "propose-budget")
    return budgetSeason(api, officeHost, personId, date)?.closes;
  if (kind === "state-of-the-city")
    return addressSeason(api, officeHost, personId, date)?.by;
  return undefined;
}

/** The duties whose act names the one person or work it was for; any other act of the kind is the duty itself. */
const FOR_ONE: ReadonlySet<string> = new Set([
  "talk-to-colleague",
  "cut-ribbon",
  "name-department-head",
]);

/** The duty an act or a let-go is of, by its kind and, where it is for one, who or what for. */
const dutyOf = (kind: string, target: string): string =>
  FOR_ONE.has(kind)
    ? `${kind}:${target
        .split("|")
        .at(-1)!
        .replace(/^appointment:[^:]+:/, "")}`
    : kind;

/** Every duty the player's office let go by from a day on, and what became of each. */
export function letGoBy(
  core: CoreState,
  personId: string,
  since: string,
): ToldLine[] {
  const api = coreAPI(core);
  const every = officeHost.putOffs(api, personId);
  const rows = every.filter((row) => row.date >= since);
  if (!rows.length) return [];
  const acts = officeActsOf(api, personId);
  const ahead = dutiesAhead(api, officeHost, personId);
  return rows.map((row) => {
    const { kind, targetId, date } = row;
    // The day it came round again: let go by once more, done, or still ahead.
    const [next] = [
      ...every.filter((r) => r.kind === kind && r.targetId === targetId),
      ...acts.filter(
        (act) => dutyOf(act.kind, act.recordId) === dutyOf(kind, targetId),
      ),
      ...ahead.filter((r) => r.kind === kind && r.targetId === targetId),
    ]
      .map((r) => r.date)
      .filter((on) => on > date)
      .sort();
    const last = seasonEnd(api, row);
    const missed = last !== undefined && (next === undefined || next > last);
    return {
      key: row.id,
      date,
      line: capitalized(passedLine(core, row, missed, next)),
      came: missed ? "missed" : "passed",
      about: dutyOf(kind, targetId),
    };
  });
}

/**
 * A duty let go by on its day, and what becomes of it: the day it comes up
 * again, or, with its season over, that it is gone for the year. A budget
 * nobody sent is still voted on: the engine takes the executive's own rule.
 */
function passedLine(
  core: CoreState,
  { kind, targetId, asked }: PutOffRow,
  missed: boolean,
  next: string | undefined,
): string {
  if (missed) return say(`${kind}:missed`);
  const facts = {
    name: kind === "talk-to-colleague" ? personName(core, targetId) : undefined,
  };
  // Only a duty they were stopped for is one they let go by; on any other the day ran out.
  const line = asked
    ? say(`${kind}:passed`, facts)
    : NO_TIME.replace("{duty}", say(`${kind}:no-time`, facts));
  return next === undefined
    ? line
    : AGAIN.replace("{line}", line).replace(
        "{date}",
        dateWords(next, { year: false }),
      );
}

/**
 * One talk with a colleague is one act, though the office keeps its answer on
 * each bill they talked about: only the first is told, unless the answers differ
 * and `answers` asks for each.
 */
export function oneForEachTalk(
  acts: readonly OfficeActRow[],
  answers = false,
): OfficeActRow[] {
  const talks = new Set<string>();
  return acts.filter((act) => {
    if (act.kind !== "talk-to-colleague") return true;
    const talk = `${act.date}|${act.recordId.split("|").at(-1)}|${answers ? act.detail : ""}`;
    return !talks.has(talk) && talks.add(talk);
  });
}

/** One act in the words the note tells it in; null for one with no line of its own. */
export function actTold(core: CoreState, act: OfficeActRow): string | null {
  const line = actLine(core, act);
  return (
    line &&
    capitalized(
      act.how === "own-choice"
        ? ROW.replace("{line}", line).replace("{how}", controls.orders.ownPick)
        : line,
    )
  );
}

/**
 * The sittings and meetings that come round most working days: Your office
 * keeps each one, and telling them every day buried what the note is for
 * (a state legislator got one on 28 of 42 days).
 */
const ROUTINE: ReadonlySet<string> = new Set([
  "committee",
  "interim-committee",
  "caucus",
  "legislative-leaders",
]);

/** What the office came to from a day on that the player would want told, oldest first. */
export function officeTold(
  core: CoreState,
  personId: string,
  since: string,
): ToldLine[] {
  const api = coreAPI(core);
  const out = letGoBy(core, personId, since);
  for (const act of oneForEachTalk(officeActsOf(api, personId))) {
    // What the office did before the game began has no record of its own to tell from.
    if (act.date < since || act.detail === OPENING_ACT) continue;
    if (ROUTINE.has(act.kind)) continue;
    const said = actTold(core, act);
    if (!said) continue;
    out.push({
      key: `${act.id}:${act.date}`,
      date: act.date,
      line: said,
      came:
        letPass(act) || TURNED_DOWN.has(act.detail)
          ? "passed"
          : act.how === "own-choice"
            ? "decided"
            : "done",
      about: dutyOf(act.kind, act.recordId),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

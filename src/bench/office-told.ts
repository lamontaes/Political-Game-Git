/**
 * What the player's office came to since a day, a line each: every duty done,
 * by them or left to their character, and every one let go by. Read from the
 * acts and the let-go records the office day keeps; the words are the labels
 * in controls.json, and nothing here is stored.
 */
import { capitalized } from "../english/plain-words.mjs";
import { appointmentsIn } from "../core2/modules/executive";
import { interviewsFor, outletsHere } from "../core2/modules/press";
import { lawChain } from "../core2/modules/laws";
import { townHallById } from "../core2/modules/bodies-reads";
import {
  officeActsOf,
  officeHost,
  petitionerOf,
  type OfficeActRow,
} from "../core2/modules/office-day";
import type { PutOffRow } from "../core2/office-day-duties";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import controls from "./data/controls.json" with { type: "json" };
import { personName } from "./legislature";
import { outletSaid } from "./office-duties";

export interface ToldLine {
  /** The record the line is from. */
  readonly key: string;
  readonly date: string;
  readonly line: string;
}

const { lines: LINES, row: ROW } = controls.officeTold;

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
    case "meet-department-head":
      return say(act.kind, { name: personName(core, act.recordId) });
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
      const petitioner = petitionerOf(
        api,
        act.recordId.slice(`${act.personId}:${act.date}:${act.kind}:`.length),
      );
      return say(act.detail, {
        name: petitioner && personName(core, petitioner),
      });
    }
    case "committee":
    case "interim-committee":
    case "caucus":
    case "legislative-leaders":
      return say(`${act.detail}:${act.kind}`);
    case "district-office":
    case "executive-order":
      return say(act.detail);
    case "state-of-the-state":
    case "budget-proposal":
      return say(act.detail);
    case "office-hours":
    case "cut-ribbon":
    case "state-of-the-city":
    case "propose-budget":
    case "budget-request":
    case "joint-address":
      return say(act.kind);
    default:
      return null;
  }
}

/** Who was named to a job, or that nobody was. */
function namedLine(core: CoreState, government: string, id: string): string {
  const row = appointmentsIn(coreAPI(core), government).find(
    (post) => post.id === id,
  );
  return row
    ? say("name-department-head", { name: personName(core, row.holderId) })
    : say("name-department-head:none");
}

/** A duty let go by on its day. */
const passedLine = (core: CoreState, { kind, targetId }: PutOffRow): string =>
  say(`${kind}:passed`, {
    name:
      kind === "meet-department-head" || kind === "talk-to-colleague"
        ? personName(core, targetId)
        : undefined,
  });

/** Everything the office came to from a day on, oldest first. */
export function officeTold(
  core: CoreState,
  personId: string,
  since: string,
): ToldLine[] {
  const api = coreAPI(core);
  const out: ToldLine[] = [];
  for (const act of officeActsOf(api, personId)) {
    if (act.date < since) continue;
    const line = actLine(core, act);
    if (line)
      out.push({
        key: `${act.id}:${act.date}`,
        date: act.date,
        line: capitalized(
          act.how === "own-choice"
            ? ROW.replace("{line}", line).replace(
                "{how}",
                controls.orders.ownPick,
              )
            : line,
        ),
      });
  }
  for (const row of officeHost.putOffs(api, personId))
    if (row.date >= since)
      out.push({
        key: `${row.id}:${row.date}`,
        date: row.date,
        line: capitalized(passedLine(core, row)),
      });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

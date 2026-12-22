/**
 * What each plain-English condition in a written file asks of the world: one
 * table from the exact sentence to the check that answers it. A sentence with
 * no row is a fault, never skipped and never taken as true
 * (tests/src/director/written-pieces.test.ts reads every shipped file).
 */
import { ownerOfBusiness } from "../../core2/business-reads";
import { addDays, makeIsoDate } from "../../core2/kernel/dates";
import { placeStateKey } from "../../core2/place-map";
import { minimumHourlyAt } from "../../core2/wage-floor";
import { currentJobs, staffCount } from "../../core2/modules/jobs";
import { lawInForce } from "../../core2/modules/laws";
import { officialsIn, type OfficialRow } from "../../core2/modules/officials";
import { isSchoolDay } from "../../core2/modules/school";
import { workHeld } from "../../core2/person-work";
import { coreAPI } from "../../core2/state";
import type { CoreState, PersonId } from "../../core2/types";
import { countryFacts, standsAt } from "../speech-outline";
import type { WrittenSpeech } from "./bank";

/** What a condition may be asked about. */
export interface Asked {
  readonly core: CoreState;
  /** The speech that was given, and the day it was, for a talk that follows it. */
  readonly given?: { readonly speech: WrittenSpeech; readonly date: string };
  /** The person a line would be true of. */
  readonly personId?: PersonId;
}

export interface Answer {
  readonly holds: boolean;
  /** The records that answered it. */
  readonly recordIds: readonly string[];
}

const answer = (holds: boolean, recordIds: readonly string[]): Answer => ({
  holds,
  recordIds,
});

export function presidentOf(core: CoreState): OfficialRow {
  const row = officialsIn(coreAPI(core), "US:president")[0];
  if (!row) throw new Error("This world has no President.");
  return row;
}

function given(asked: Asked) {
  if (!asked.given) throw new Error("No written speech has been given.");
  return asked.given;
}

function listener(asked: Asked): PersonId {
  if (!asked.personId) throw new Error("The line is about nobody.");
  return asked.personId;
}

const MINIMUM_WAGE =
  "us-federal-positions:labor-commerce.raise-federal-minimum-wage";
const CENTS = 100;

/** Whether somebody's hourly pay is no more than the least the law allows where they work. */
function earnsTheMinimum(core: CoreState, personId: PersonId): Answer {
  const work = workHeld(core, personId);
  const job = work?.jobId ? core.jobs.get(work.jobId) : undefined;
  const at = job && core.organizations.get(job.organizationId)?.placeId;
  const least = at ? minimumHourlyAt(coreAPI(core), at) : null;
  return answer(
    work?.hourlyMinor != null &&
      least !== null &&
      Math.round(work.hourlyMinor) <= Math.round(least * CENTS),
    work ? [work.recordId] : [],
  );
}

/** The firms somebody owns where anybody else works. */
function firmsWithWorkers(core: CoreState, personId: PersonId): string[] {
  const api = coreAPI(core);
  return [...core.organizations.keys()].filter(
    (id) =>
      ownerOfBusiness(api, id) === personId &&
      currentJobs(api, id).some((job) => job.personId !== personId),
  );
}

/** How many people work for an owner: the staff, less the owner where they are on it. */
export function workersUnder(core: CoreState, firm: string): number {
  const api = coreAPI(core);
  const owner = ownerOfBusiness(api, firm);
  const onStaff = currentJobs(api, firm).some((job) => job.personId === owner);
  return staffCount(api, firm) - (onStaff ? 1 : 0);
}

export const WRITTEN_CONDITIONS: Readonly<
  Record<string, { readonly check: (asked: Asked) => Answer }>
> = {
  "The President wants a higher federal minimum wage": {
    check: ({ core }) => {
      const president = presidentOf(core);
      const stand = standsAt(coreAPI(core), president, "federal", "US").find(
        (row) => row.question === MINIMUM_WAGE,
      );
      // "Higher" than one there is: a world whose history never passed a federal
      // minimum has none to raise, and the speech says there's a law.
      const law = lawInForce(coreAPI(core), "minimum-wage").levels.find(
        (row) => row.level === "federal",
      )?.row;
      return answer((stand?.stance ?? 0) > 0 && !!law, [
        president.id,
        ...(law ? [law.id] : []),
      ]);
    },
  },
  // The opening address's own reader of the year, so a written speech and a
  // composed one can never disagree about it.
  "Work or money is short this year (box 10 says so)": {
    check: ({ core }) => {
      const { facts, macroIds } = countryFacts(
        core,
        presidentOf(core).serviceStart,
      );
      return answer(
        !!(facts["unemployment-up"] ?? facts["wages-behind-prices"]),
        macroIds,
      );
    },
  },
  "the President's party controls Congress": {
    check: ({ core }) => {
      const { party } = presidentOf(core);
      const holds = ["US:us-house", "US:us-senate"].map((body) => {
        const members = officialsIn(coreAPI(core), body);
        const own = members.filter((row) => row.party === party);
        return own.length * 2 > members.length;
      });
      return answer(!!party && holds.every(Boolean), []);
    },
  },
  "It's the day after the speech and school is in session": {
    check: (asked) => {
      const { core } = asked;
      const next = addDays(makeIsoDate(given(asked).date), 1);
      const home = core.playerId && core.people.get(core.playerId)?.placeId;
      const state = home ? placeStateKey(home) : null;
      return answer(
        core.date === next &&
          !!state &&
          isSchoolDay(core.date, state.split("-").at(-1)),
        [],
      );
    },
  },
  "The speech wasn't about people who had just died": {
    check: (asked) => answer(given(asked).speech.kind !== "mourning", []),
  },
  "they earn at or near the minimum": {
    check: (asked) => earnsTheMinimum(asked.core, listener(asked)),
  },
  "somebody in their house earns at or near the minimum": {
    check: (asked) => {
      const { core } = asked;
      const me = core.people.get(listener(asked));
      const home = me && core.households.get(me.householdId);
      for (const id of home?.memberIds ?? []) {
        const earns = id === me!.id ? null : earnsTheMinimum(core, id);
        if (earns?.holds) return earns;
      }
      return answer(false, []);
    },
  },
  "they own a small business with workers": {
    check: (asked) => {
      const firms = firmsWithWorkers(asked.core, listener(asked));
      return answer(firms.length > 0, firms);
    },
  },
  // stopgapId: SG-WORDS-written-small-business-worker. The line says the owner isn't
  // paying herself. The business engine writes what an owner draws but not a
  // week they went without, so nothing can say it's true and it stays shut.
  "they work for a small business": { check: () => answer(false, []) },
};

/** The answer to one condition. */
export function asks(sentence: string, asked: Asked): Answer {
  const check = WRITTEN_CONDITIONS[sentence]?.check;
  if (!check) throw new Error(`Nothing checks "${sentence}".`);
  return check(asked);
}

/** The first of these conditions the world doesn't meet, or null when it meets them all. */
export const firstFailing = (
  sentences: readonly string[],
  asked: Asked,
): string | null => sentences.find((row) => !asks(row, asked).holds) ?? null;

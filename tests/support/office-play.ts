/**
 * Plays a month (or any stretch) as the holder of an office in a drawn place,
 * the way the page does: the clock runs a day at a time, each stop is answered
 * by the test, and each morning's calendar is kept. Shared by the checks of
 * the officeholder's day.
 */
import { drawPlace } from "../../scripts/core2-year/place";
import { calendarItems, type CalendarItem } from "../../src/bench/calendar";
import {
  floorDecide,
  floorView,
  leaveHoldsToCharacter,
  nominationDecide,
  nominationsView,
  ordersDecide,
  ordersView,
} from "../../src/bench/office";
import { seatView } from "../../src/bench/legislature";
import { BenchPlayer } from "../../src/bench/player";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../src/bench/world";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { gameStartDate } from "../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { placeLocalGovernmentUnits } from "../../src/core2/gov-rules/local-governments";
import { workedToday } from "../../src/core2/job-lifecycle";
import { corePlaceByKey } from "../../src/core2/place-lookup";
import { JUSTICE_MODULE_ID } from "../../src/core2/modules/justice";
import { lawChain } from "../../src/core2/modules/laws";
import { draftBill } from "../../src/core2/modules/legislature";
import { setStops } from "../../src/core2/modules/office-day";
import {
  isOutsideOffice,
  officeById,
  servingTerms,
} from "../../src/core2/modules/offices";
import { coreAPI } from "../../src/core2/state";
import type { CoreState, PersonId } from "../../src/core2/types";

export type OfficeRole =
  | "mayor"
  | "council"
  | "county-board"
  | "legislator"
  | "governor"
  | "president";

const HOLDS: Readonly<Record<OfficeRole, (kind: string) => boolean>> = {
  mayor: (kind) => kind === "mayor",
  council: (kind) => kind === "council" || kind === "township-board",
  "county-board": (kind) => kind === "county-board",
  legislator: (kind) => kind.startsWith("legislature-"),
  governor: (kind) => kind === "governor",
  president: (kind) => kind === "president",
};

export interface OfficePlay {
  readonly core: CoreState;
  readonly personId: string;
  readonly player: BenchPlayer;
  readonly where: string;
}

/** For `drawPlace`: whether a place has a government of its own, by the Census record of governments. Many have none. */
export const hasCityGovernment = (key: string): boolean =>
  placeLocalGovernmentUnits(corePlaceByKey(key)).municipal.length > 0;

/** Someone dies today, and their job ends with them: after the day's shift where they worked it. */
export function dies(core: CoreState, personId: string): void {
  const person = core.people.get(personId as PersonId)!;
  Object.assign(person, { alive: false, diedOn: makeIsoDate(core.date) });
  if (person.jobId)
    coreAPI(core).endJob(
      person.jobId,
      `died:${core.date}`,
      workedToday(core, person),
    );
}

/** The world of a drawn place played as the first person who holds the office (and is who `fits` asks for); draws until a place has one, naming those passed over. */
export function playAs(
  role: OfficeRole,
  seed: string,
  fits: (core: CoreState, personId: string) => boolean = () => true,
): OfficePlay {
  // As the shipped game runs: with read tracing on, a day can stop on a work
  // choice whose reads changed after it was prepared (pool item
  // bench-visits-break-pending-work-choice-under-read-tracing).
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "office-play");
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      // The month New Game lives through before day one: without it a test plays a first day no player sees.
      warmUpDays: OPENING_WARMUP_DAYS,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const term = servingTerms(api).find((row) => {
      const office = officeById(api, row.officeId);
      return (
        !!row.personId &&
        !!office &&
        HOLDS[role](office.kind) &&
        !isOutsideOffice(api, office) &&
        fits(core, row.personId)
      );
    });
    if (!term) {
      passed.push(place.name);
      continue;
    }
    const player = new BenchPlayer(core, world.director);
    player.select(term.personId!);
    return {
      core,
      personId: term.personId!,
      player,
      where: `${role} of ${place.name} (${place.key}), draw ${seed}, world seed ${place.seed}${passed.length ? `, passed over ${passed.join("; ")}` : ""}`,
    };
  }
  throw new Error(`No ${role} in ${passed.join("; ")}`);
}

/** Turns on "Stop me for" kinds that start off, as the player's switch does. */
export const askFor = (
  { core, personId }: OfficePlay,
  ...kinds: string[]
): void => {
  setStops(
    coreAPI(core),
    personId,
    Object.fromEntries(kinds.map((kind) => [kind, true])),
  );
};

/** The player files a bill of theirs with their body, as Draft a bill does: its members are then theirs to talk to. False where they may file none. */
export function fileABill({ core, personId }: OfficePlay): boolean {
  const { bodies, questions } = seatView(core, personId);
  const body = bodies.find((row) => row.members.length > 1);
  return (
    !!body &&
    questions.some(
      (question) =>
        draftBill(coreAPI(core), {
          bodyOfficeId: body.officeId,
          sponsorId: personId,
          provisions: [{ kind: "policy-question", question, value: 1 }],
        }).status === "drafted",
    )
  );
}

/** Puts someone in custody on a conviction of the state's own, so the sentence is its governor's to commute: `custody:<key>`. */
export function imprison(
  { core }: Pick<OfficePlay, "core">,
  key: string,
  prisonerId: string,
): void {
  const api = coreAPI(core);
  const table = (name: string) =>
    api.moduleState(JUSTICE_MODULE_ID).table(name);
  const until = addDays(makeIsoDate(core.date), 900);
  table("cases").put({
    id: `case:${key}`,
    kind: "person",
    status: "convicted",
    defendantId: prisonerId,
    prosecutorOfficeId: `prosecutor:${lawChain(api).stateKey}`,
  });
  table("sentences").put({
    id: `sentence:${key}`,
    personId: prisonerId,
    caseId: `case:${key}`,
    releaseDate: until,
  });
  table("custody").put({
    id: `custody:${key}`,
    kind: "person",
    personId: prisonerId,
    sentenceId: `sentence:${key}`,
    status: "serving",
    from: addDays(makeIsoDate(core.date), -300),
    until,
  });
}

/** The answer that leaves a duty: let it pass where that is offered, else set it aside. */
export const leaving = (answers: readonly { readonly how: string }[]) =>
  answers.some((row) => row.how === "pass") ? "pass" : "decline";

/** Everything holding the player's clock, left to the character. */
export function leaveAll({
  core,
  personId,
}: Pick<OfficePlay, "core" | "personId">): void {
  leaveHoldsToCharacter(core, personId);
  for (const post of nominationsView(core))
    nominationDecide(core, post.post, undefined, !post.candidates.length);
  for (const item of ordersView(core))
    ordersDecide(core, item.entryId, leaving(item.answers));
  for (const bill of floorView(core)) floorDecide(core, bill.billId, "own");
}

/** The office stops open now, by what they stopped for. */
export const officeStopsOpen = (player: BenchPlayer): string[] =>
  (
    (player.packet as { stop?: { modules?: { reasonKey: string }[] } })?.stop
      ?.modules ?? []
  )
    .map((row) => row.reasonKey)
    .filter((key) => key.startsWith("office-day"));

/** Plays `days` days; `onStop` answers each office stop (left to the character by default). Returns each morning's calendar. */
export function playDays(
  play: OfficePlay,
  days: number,
  onStop: (stops: readonly string[]) => void = () => leaveAll(play),
): ReadonlyMap<string, readonly CalendarItem[]> {
  const { core, player, personId } = play;
  const end = addDays(makeIsoDate(core.date), days);
  const mornings = new Map<string, readonly CalendarItem[]>();
  const step = (): void => {
    if (!mornings.has(core.date))
      mornings.set(core.date, calendarItems(core, personId));
    if (player.pollingPlace) player.leavePolls();
    const packet = player.packet;
    if (packet?.kind === "stop") {
      const stops = officeStopsOpen(player);
      if (stops.length) onStop(stops);
      player.resume({ kind: "stop", pauseId: packet.pauseId });
    } else if (packet?.kind === "choice")
      player.resume({ kind: "own-choice", pauseId: packet.pauseId });
    else player.advance("day");
  };
  // A failure in the played world names the place, seed and day it can be replayed from.
  for (let steps = 0; core.date < end; steps += 1)
    try {
      if (steps > 5_000) throw new Error("The days did not pass");
      step();
    } catch (cause) {
      // The holder died: their play is over (the game hands on to someone else).
      if (!core.people.get(personId as PersonId)?.alive) break;
      throw new Error(`${play.where}, on ${core.date}: ${String(cause)}`, {
        cause,
      });
    }
  return mornings;
}

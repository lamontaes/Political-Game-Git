import { firstAgenda } from "./first-agenda";
import { filingNight } from "./filing-night";
import { afterAddress } from "./missed-address";
import { offeredDoor } from "./petition-visit";
// The play server's shared state and the few helpers the route files call, in the one module both handler.ts
// and src/bench/routes/ import (a route file never imports handler.ts). Moved by scripts/screens/split-routes.mjs.
import type { CoreState, PersonId } from "../core2/types";
import { momentOpens } from "../director/written-scene";
import { fullName } from "../english/said-as";
import type { Director } from "../director/ledger";
import type { BenchPlayer } from "./player";
import { type Conversation } from "../director/conversation";
import { homeTalk } from "./opening-talk";
import type { openingFrames } from "./opening";
import { openingArrivalMinute } from "../director/opening-evening";
import { DevMode } from "./dev-mode";
import { type Game } from "../core2/saves";
import { playerNowV1 } from "../core2/player-stops-v1";
import { visitPlace } from "./places";
import { meetingSceneView, waitingPeople } from "./office";
import {
  type CampaignOuting,
  outingScene,
  partyLeft,
  partyOuting,
} from "./campaign";
import type { TalkStart } from "../director/talks";
import type { Together } from "../director/ledger";
import { tapOpens } from "./meeting-reason";
import { itemsWithTalk } from "./meeting-talk";
import {
  type BenchScene,
  benchScene,
  dutyScene,
  homeRooms,
  isWorkShift,
  roomIds,
  scenePlace,
} from "./scene";
import type { StoryRoom } from "./story";
import controls from "./data/controls.json" with { type: "json" };

// This is a reference to engine-owned state, not a parallel state or writer.
/** Everything the play server holds between requests, in one place. */
export interface ServerState {
  core: CoreState | undefined;
  director: Director | undefined;
  player: BenchPlayer | undefined;
  placeId: string;
  building: boolean;
  placeName: string;
  /** Visits to the title since the server started; each moves the scene on. */
  titleVisits: number;
  conversation: Conversation | undefined;
  /** The open talk's start, until the player says something in it (director/talks.ts). */
  talkStart: TalkStart | undefined;
  /**
   * The place the player went to and the day they went: they are there until
   * they go somewhere else, go home, or the day ends.
   */
  visit:
    { organizationId: string; date: string; minuteOfDay: number } | undefined;
  /** The people a campaign day out met and the day, while any of them has something to say to the player. */
  outing: CampaignOuting | undefined;
  /** The scene a tap opened, and the room the player was standing in: the scene plays there. */
  tapped: ({ momentId: string } & StoryRoom) | undefined;
  /** The election nights each player has watched, and the mornings they canvassed. */
  nightsWatched: Set<string>;
  canvassedOn: Set<string>;
  /** Where the build is, for the loading screen's polls. */
  buildProgress: { stage: string; done: number; total: number };
  /** The opening, prepared during loading. */
  opening: ReturnType<typeof openingFrames> | null | undefined;
  /** The dev-mode record writer for the current town, which holds the gap marks. */
  marker: DevMode | undefined;
  /** The life as a save (saves.ts): the recipe and every request the player made. */
  life: Game | undefined;
  /** The life's save file, by id (savePath). */
  lifeId: string | undefined;
}

export const state: ServerState = {
  core: undefined,
  director: undefined,
  player: undefined,
  placeId: "",
  building: false,
  placeName: "",
  titleVisits: 0,
  conversation: undefined,
  talkStart: undefined,
  visit: undefined,
  outing: undefined,
  tapped: undefined,
  nightsWatched: new Set<string>(),
  canvassedOn: new Set<string>(),
  buildProgress: { stage: "done", done: 0, total: 0 },
  opening: undefined,
  marker: undefined,
  life: undefined,
  lifeId: undefined,
};

/** The scene a person is in now, as the screen shows it: the player's opening day ends at home that evening, where the news is. */
/**
 * The minute of day the player's clock, the light behind them and a scene's
 * opener all read. The opening day is that evening at home, when the household
 * gets home, so the clock is never at the midnight it starts the day from
 * (owner, Nov 16: "the timing is completely messed up"): the player's own
 * minute, raised to the arrival minute on the opening day.
 */
export function shownMinute(): number | undefined {
  const minute = state.player?.packet?.at.minuteOfDay;
  const current = state.core;
  if (
    !current ||
    !state.player?.personId ||
    state.director?.ledger.opening?.date !== current.date
  )
    return minute;
  const arrival = openingArrivalMinute(current, state.player.personId);
  return Math.max(minute ?? arrival, arrival);
}

// Only the opening before the first packet takes place at home by rule.
// Passing a minute for a later packet would also force a work shift home.
function openingAtHome(current: CoreState, id: string) {
  return state.player?.personId === id &&
    !state.player.packet &&
    state.director?.ledger.opening?.date === current.date
    ? openingArrivalMinute(current, id)
    : undefined;
}

export function roomIdsNow(current: CoreState, id: string) {
  return roomIds(current, id, state.player?.packet, openingAtHome(current, id));
}

export function sceneNow(current: CoreState, id: string) {
  const scene = whereNow(current, id);
  // Whoever is there for a duty waits on the player's answer, and a talk waits with them.
  return state.player?.personId === id && !("waiting" in scene)
    ? withTalkable(current, id as PersonId, scene)
    : scene;
}

/** Where a person is and who is there with them, before anyone is asked what they have to say. */
export function whereNow(current: CoreState, id: string) {
  const playing = state.player?.personId === id;
  // A place the player went to is where they are for the rest of that day:
  // a talk there, or an hour's wait, leaves them in the same room. The visit
  // ends with the day (the next morning is at home), with another trip, or
  // with going home.
  const at = playing ? state.player!.packet?.at : undefined;
  if (playing && state.visit && at?.date !== state.visit.date)
    state.visit = undefined;
  // A duty with people: they are who is there while the desk asks, and the talk waits on the answer.
  const packet = playing ? state.player!.packet : undefined;
  const waiting =
    packet?.kind === "stop"
      ? waitingPeople(
          current,
          id,
          packet.stop.modules.map((row) => row.reasonKey),
        )
      : [];
  if (waiting.length) {
    const scene = dutyScene(
      current,
      id,
      waiting,
      playerNowV1(current, id as PersonId).minuteOfDay,
    );
    return {
      ...scene,
      waiting: true,
      people: scene.people.map((person) => ({ ...person, talkable: false })),
    };
  }
  const out = playing ? outingNow(current, id as PersonId) : undefined;
  if (out) return out;
  const here =
    playing && state.visit && at
      ? visitPlace(current, id, state.visit.organizationId, at.minuteOfDay)
      : benchScene(
          current,
          id,
          playing ? state.player!.packet : undefined,
          openingAtHome(current, id),
        );
  const left = playing ? partyLeft(current, id) : undefined;
  return left ? { ...here, moneyRoom: left } : here;
}

/** The meeting holding the player's clock at its hour, by its record. */
export function heldAtMeeting(): string | undefined {
  const packet = state.player?.packet;
  return packet?.kind === "stop"
    ? packet.stop.modules.find((row) => row.reasonKey === "office-day.meeting")
        ?.recordId
    : undefined;
}

/** The meeting the player is at, as its screen draws it: whoever has a vote to talk over can be tapped. */
export function meetingNow(current: CoreState, id: PersonId) {
  const scene = meetingSceneView(current, id, shownMinute() ?? 18 * 60);
  return (
    scene && {
      ...withTalkable(current, id, scene),
      firstAgenda:
        heldAtMeeting() === scene.id ? firstAgenda(current, id) : undefined,
      items: itemsWithTalk(current, id, togetherNow(current, id), scene),
    }
  );
}

/** The room the player is standing in, for a scene a tap opens there. */
export function roomNow(current: CoreState, id: PersonId): StoryRoom {
  const { place, backdrop } =
    (heldAtMeeting() && meetingNow(current, id)) || sceneNow(current, id);
  return { place, backdrop };
}

/** Where the player is and when, for what a tap on someone there opens. */
export function togetherNow(current: CoreState, id: PersonId): Together {
  const clock = playerNowV1(current, id);
  const opening = openingAtHome(current, id);
  // Before play advances, the simulation frontier is already tomorrow.
  const date = opening === undefined ? clock.date : current.date;
  const when = { date, minuteOfDay: opening ?? clock.minuteOfDay };
  const meetingId = heldAtMeeting();
  if (meetingId) return { outing: false, meetingId, ...when };
  if (state.outing?.date === date) return { outing: true, ...when };
  const person = current.people.get(id)!;
  const { place, why } = scenePlace(
    current,
    id,
    state.player?.packet,
    when.minuteOfDay,
    opening !== undefined,
  );
  const roomId =
    state.visit?.organizationId ??
    (isWorkShift(why)
      ? person.jobId && current.jobs.get(person.jobId)?.organizationId
      : homeRooms(current, id).has(place)
        ? person.householdId
        : undefined);
  return {
    outing: false,
    ...(roomId ? { roomId } : {}),
    ...(state.visit ? { since: state.visit.minuteOfDay } : {}),
    ...when,
  };
}

/**
 * Who has something to say: a scene that is the reason they are here, else a
 * page the writers have for a talk with them at the counter or at work, read
 * without writing anything. The room leaves the rest unclickable (owner, Nov 1).
 */
export function withTalkable<Scene extends Pick<BenchScene, "people">>(
  current: CoreState,
  id: PersonId,
  scene: Scene,
) {
  const { director } = state;
  if (!director) return scene;
  const at = togetherNow(current, id);
  let room: string[] | undefined;
  return {
    ...scene,
    people: scene.people.map((person) => {
      const otherId = person.personId as PersonId;
      const opens = tapOpens(current, director, id, otherId, at);
      const door =
        opens !== "scene" &&
        offeredDoor(current, id, otherId, at, state.outing);
      return {
        ...person,
        ...(door ? { door: door.moment.recordId } : {}),
        talkable:
          !!door ||
          otherId === id ||
          opens === "scene" ||
          opens === "page" ||
          (opens === "talk" &&
            filingNight(
              current,
              id,
              otherId,
              at,
              () => (room ??= roomIdsNow(current, id)),
              true,
            ) === true) ||
          (opens === "talk" &&
            !state.player?.packet &&
            !state.outing &&
            !state.visit &&
            (afterAddress(
              current,
              id,
              otherId,
              (room ??= roomIdsNow(current, id)),
              true,
            ) === true ||
              !!homeTalk(
                current,
                director.ledger.opening,
                id,
                otherId,
                (room ??= roomIdsNow(current, id)),
              ))),
      };
    }),
  };
}

/** Where the campaign day has the player, while someone it met still has something to say; else the day out is over. */
function outingNow(current: CoreState, id: PersonId) {
  const { director, outing } = state;
  if (!director || !outing) return undefined;
  const at = togetherNow(current, id);
  const waiting = new Set(
    outing.date === at.date
      ? outing.met.filter(
          (otherId) =>
            tapOpens(current, director, id, otherId as PersonId, at) ===
              "scene" ||
            !!offeredDoor(current, id, otherId as PersonId, at, outing),
        )
      : [],
  );
  // A donor meeting holds the player until they leave it, whoever has
  // something to say.
  const party =
    outing.date === at.date &&
    outing.kind === "donor-meeting" &&
    !!partyOuting(current, id);
  if (!waiting.size && !party) {
    state.outing = undefined;
    return undefined;
  }
  return outingScene(current, id, outing, waiting);
}

/** The people a campaign day met, as the screen shows them right after it: whoever has something to say can be talked to. */
export function goOutWith(
  current: CoreState,
  id: PersonId,
  outing: Omit<CampaignOuting, "date">,
) {
  state.visit = undefined;
  state.outing = { ...outing, date: playerNowV1(current, id).date };
  const open = outingNow(current, id);
  if (open) return withTalkable(current, id, open);
  const scene = outingScene(current, id, outing, new Set());
  return {
    ...scene,
    people: scene.people.map((person) => ({ ...person, talkable: false })),
  };
}

// Where the build is, for the loading screen's polls.
// The opening, prepared during loading.

export const talkView = (value: Conversation | undefined) =>
  value && {
    otherId: value.otherId,
    lines: value.lines.map((line) => ({
      ...line,
      speaker: (() => {
        const person = requireCore().people.get(line.speakerId);
        return person && fullName(person);
      })(),
    })),
    choices: value.choices,
    // The scales' set: the same choices made false (empty dims the scales).
    lies: value.lies,
  };

/**
 * The sit-down when the player asks someone to serve opens at once: the ask
 * is the player's own press, so its scene is staged now and shown, not held
 * for the day's close, and the hour it takes is spent.
 */
export function sitDown(
  personId: PersonId,
  asked: { readonly hours: number; readonly eventId: string },
) {
  const staged = state.director?.stageOwnPress(
    requireCore(),
    personId,
    asked.eventId,
  );
  const spent = state.player?.spend(asked.hours);
  return {
    ...(staged &&
    momentOpens(requireCore(), state.director!, personId, staged.momentId)
      ? { story: staged.momentId }
      : {}),
    ...(spent ? { packet: spent.packet, names: namesFor(spent.packet) } : {}),
  };
}

/** Names for the people and places a packet's offers point at. */
export function namesFor(value: unknown): Record<string, string> {
  const current = requireCore();
  const out: Record<string, string> = {};
  const offers =
    (value as { offers?: { targetId: string }[] } | undefined)?.offers ?? [];
  for (const { targetId, offerId, actionId } of offers as {
    targetId: string;
    offerId: string;
    actionId: string;
  }[]) {
    const person = current.people.get(targetId);
    const org = current.organizations.get(targetId);
    if (person) out[targetId] = fullName(person);
    else if (org) out[targetId] = org.name;
    const named = (controls.actions as Readonly<Record<string, string>>)[
      actionId
    ];
    if (named) out[offerId] = named;
  }
  // The employer whose shift a stop falls on, so the screen can say so.
  const work = (
    value as
      | {
          stop?: {
            work?: { reasons: { owner: { organizationId: string } }[] } | null;
          };
        }
      | undefined
  )?.stop?.work;
  for (const { owner } of work?.reasons ?? []) {
    const org = current.organizations.get(owner.organizationId);
    if (org) out[owner.organizationId] = org.name;
  }
  return out;
}

export function requireCore(): CoreState {
  if (!state.core) throw new Error("Generate a town first.");
  return state.core;
}

/** The dev-mode record writer for the current town, which holds the gap marks. */
export function gapMarker(): DevMode {
  const current = requireCore();
  if (state.marker?.core !== current)
    state.marker = new DevMode(
      current,
      state.director,
      state.player,
      state.placeId,
    );
  return state.marker;
}
export interface BenchRequestOptions {
  replaying?: boolean;
  replayBill?: boolean;
  /** The bench's dev-only route (build) answers only when set. */
  developer: boolean;
}

export const NEWSPAPER_ART = /^\/art\/newspaper\/([a-z0-9-]+\.jpg)$/;

export interface RouteContext {
  readonly request: { readonly method: string };
  readonly url: URL;
  readonly options: BenchRequestOptions;
  readonly send: (status: number, value: unknown) => void;
  readonly response: {
    writeHead: (status: number, headers: Record<string, string>) => void;
    end: (body: Uint8Array | string) => void;
  };
}

export interface Route {
  readonly match: (context: Pick<RouteContext, "request" | "url">) => boolean;
  readonly run: (context: RouteContext) => Promise<void>;
}

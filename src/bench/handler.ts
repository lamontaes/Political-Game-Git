import { page21 } from "./journal21";
import { openHistory } from "../core2/past";
import { isNight, trackReturn } from "./filing-night";
import { isMissed } from "./missed-address";
import { writtenScene } from "../director/written-scene";
import { trackListening, pendingListener } from "../director/listening";
import { hearPart, seatAudience } from "./broadcast";
import type { BenchRequestOptions, Route, ServerState } from "./session-state";
import { isPage } from "../director/pages/spots";
import {
  togetherNow,
  talkView,
  namesFor,
  requireCore,
  sceneNow,
  state,
} from "./session-state";
import { artRoutes } from "./routes/art";
import { talkRoutes } from "./routes/talk";
import { pageRoutes } from "./routes/page";
import { governmentRoutes } from "./routes/government";
import { meetingRoutes } from "./routes/meeting";
import { townRoutes } from "./routes/town";
import { billsRoutes } from "./routes/bills";
import { electionsRoutes } from "./routes/elections";
import { campaignRoutes } from "./routes/campaign";
import { campaignWeek } from "./campaign";
import { drawAheadNow, drawAheadOn } from "./people-pack";
import { moduleStateStores } from "../core2/module-state";
import { wholePastCount } from "../core2/pre-start-history";
import { fillInCount, personOrFillIn } from "../core2/state";
import {
  parseSave,
  registerCommand,
  replaySave,
  saveGame,
  type Game,
  type SaveCover,
  type SaveCommand,
  type SaveV1,
} from "../core2/saves";
import { readFile } from "node:fs/promises";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { BenchPlayer } from "./player";
import {
  buildBenchWorld,
  buildBenchWorldInStages,
  OPENING_WARMUP_DAYS,
} from "./world";
import { gameStartDate } from "../core2/game-start";
import { personCard, servingOffices } from "./card";
import { openingFrames } from "./opening";
import { setNumericDates } from "../english/plain-words.mjs";
import { backdropFor, faceOf, scenePlace } from "./scene";
import { TITLE_ROTATE_SECONDS, titleRotation } from "./title";

/** When this game was opened, so the title's paintings and New game's people differ each launch. */
const TITLE_LAUNCH = String(Date.now());
import { ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import {
  applyChosenPerson,
  chosenBirthDate,
  stateCapitolPicture,
  readChosenPerson,
} from "./creator";
import { newGameFaces } from "./appearance";
import { pollingScene } from "./polling";
import type { CoreState, PersonId } from "../core2/types";
import { recordOpeningStory } from "../director/opening-story";
import { benchProgress } from "./progress";
import { handleDev } from "./dev-api";
import { loadingLines } from "../english/loading-step-words";
/** What the server holds before any life, for a replay to start from. */
const EMPTY_STATE: ServerState = { ...state };
export const serialize = (value: unknown) =>
  JSON.stringify(value, (_key, item) => {
    if (item instanceof Map) return Object.fromEntries(item);
    if (item instanceof Set) return [...item];
    if (typeof item === "bigint") return item.toString();
    return item;
  });

/** The world the developer view reads (dev-api.ts), the same engine state. */
export function benchWorld() {
  return {
    // Where dev mode keeps its proofs and trace reports: a folder beside the saves, which the save list never reads.
    folder: join(saveFolder(), "dev-mode"),
    core: state.core,
    director: state.director,
    player: state.player,
    placeId: state.placeId,
    nightsWatched: state.nightsWatched,
    canvassedOn: state.canvassedOn,
  };
}

/**
 * A new world is a new life: the election nights the last life watched and the mornings it
 * canvassed are that life's, keyed by person and race, and a world built again from the same
 * seed has the same people and races. Kept, they hid the new life's own election night.
 */
function forgetLastLife(): void {
  state.nightsWatched = new Set<string>();
  state.canvassedOn = new Set<string>();
}

/** What the handler sends back: a status, headers and a body. */
export interface BenchReply {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array | string;
}
// The play page never calls these; they are the bench's developer view.
const DEVELOPER_ROUTES = new Set(["/api/build"]);

/**
 * Dev mode's permission (owner, Nov 26: "dev mode is a part of the game... It just has different permissions").
 * The page's Options checkbox sends it (POST /api/devmode) when it changes and when the page loads; the
 * play server answers /api/dev/* only while it is on, or for the developer's bench. Kept outside the
 * world's state so a new life does not turn it off.
 */
let devPermission = false;

/**
 * The game opens on this person, once, on its first day: the player New game
 * made, or whoever was picked in Play as. The President's address is recorded
 * as they and their household watch it at home, and their scene of it is what
 * the game starts with.
 */
function openTheGame(personId: string) {
  const core = requireCore();
  const director = state.director!;
  if (director.ledger.opening || core.date !== gameStartDate())
    throw new Error("The game has already opened.");
  if (!core.people.get(personId as PersonId)?.alive)
    throw new Error("Select a living resident.");
  const story = recordOpeningStory(core, personId as PersonId);
  director.ledger.opening = story ?? undefined;
  state.player!.select(personId);
  // Selection schedules the show from the person's event index. Only the
  // schedule survives until they finish watching, not the witness credit.
  if (story && pendingListener(core, personId, story.president.id)) {
    seatAudience(core, personId, story.id);
  }
  state.opening = story && openingFrames(core, personId, story);
  return {
    personId,
    packet: state.player!.packet,
    // The President gives the address and has no scene of giving it yet.
    // stopgapId: SG-SCREENS-president-opens-without-address
    sceneMomentId:
      story?.president.id === personId
        ? null
        : director.openingScene(personId as PersonId).momentId,
  };
}
/** A reply survives replay, but the stop is still held until Continue.
 * Only project the scenes still due. Keep the original packet for resume. */
function returningStop() {
  const { core, director, player } = state;
  const person = player?.personId,
    packet = player?.packet;
  if (!core || !director || !person || packet?.kind !== "stop")
    return { packet };
  const book = director.ledger.people.get(person);
  let pendingCall: string | undefined;
  const modules = packet.stop.modules.filter((row) => {
    if (row.moduleId !== "p13-story-director") return true;
    const entry = book?.schedule.find((item) => item.momentId === row.recordId);
    if (!entry?.bindings.some((b) => b.typeKey === "job-offer")) return true;
    const scene = writtenScene(core, director, person, entry);
    if (scene?.offer) pendingCall ??= entry.momentId;
    return Boolean(scene) || !entry.answered?.includes("job-offer");
  });
  return {
    pendingCall,
    packet: { ...packet, stop: { ...packet.stop, modules } },
  };
}
const journalPath = "/api/journal/opening";
type J21 = {
  id: string;
  home: string;
  page: ReturnType<typeof page21>;
};

function stored21(cmd: SaveCommand) {
  return cmd.kind === BENCH_REQUEST
    ? (cmd.payload as { journal21?: J21 })?.journal21
    : undefined;
}

function journal21(id: string | null, commit: boolean, saved?: SaveCommand) {
  const c = requireCore(),
    g = state.life,
    p = id && c.people.get(id);
  if (!id || !p || !p.alive || id !== state.player?.personId || g?.core !== c)
    throw Error("Journal owner");

  // Play as changes the active resident. The world can retain its original player ID.
  const rows = g.commands.map(stored21).filter((x): x is J21 => !!x?.page);
  const prev = rows.find((x) => x.id === id);
  const used = new Set(
    rows.filter((x) => x.home === p.householdId).map((x) => x.page!.key),
  );

  if (saved) {
    const v = stored21(saved);
    if (
      !v ||
      v.id !== id ||
      v.home !== p.householdId ||
      saved.date !== c.date ||
      prev ||
      (v.page &&
        (used.has(v.page.key) ||
          !Array.isArray(v.page.paragraphs) ||
          !v.page.paragraphs.every((x) => typeof x === "string" && !!x.trim())))
    )
      throw Error("Journal replay");
    openHistory(c, id);
    g.commands.push(saved);
    return;
  }

  if (prev || !commit)
    return { opening: prev?.page?.paragraphs.join("\n\n") ?? null };

  if (replaying || !state.lifeId) throw Error("Journal life");

  const before = readWrites(c),
    page = page21(c, id, used);
  if (page || readWrites(c) > before) {
    const journal21 = { id, home: p.householdId, page };
    g.commands.push({
      kind: BENCH_REQUEST,
      date: c.date,
      payload: {
        method: "POST",
        url: journalPath + "?id=" + encodeURIComponent(id),
        journal21,
      },
    });
    try {
      if (!saveLifeNow()) throw Error("Journal save");
    } catch (e) {
      g.commands.pop();
      throw e;
    }
  }
  return { opening: page?.paragraphs.join("\n\n") ?? null };
}

const ROUTES: readonly Route[] = [
  {
    match: ({ request, url }) =>
      ["GET", "POST"].includes(request.method) && url.pathname === journalPath,
    run: async ({ request, url, send }) => {
      if (url.searchParams.getAll("id").length !== 1) throw Error("Journal id");
      send(
        200,
        journal21(url.searchParams.get("id"), request.method === "POST"),
      );
    },
  },

  ...artRoutes,
  ...talkRoutes,
  ...pageRoutes,
  ...governmentRoutes,
  ...meetingRoutes,
  ...townRoutes,
  ...billsRoutes,
  ...electionsRoutes,
  ...campaignRoutes,
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/broadcast",
    run: async ({ url, send }) => {
      if (!state.player?.personId) throw Error("No listener");
      send(
        200,
        hearPart(
          requireCore(),
          state.player.personId as PersonId,
          url.searchParams,
        ),
      );
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/newlife",
    run: async ({ url, send }) => {
      if (state.building)
        throw new Error("Opening generation is already running.");
      state.building = true;
      try {
        // The whole town, two-level (OPUS-CORE): full people for the
        // player's circle and officials, counts for everyone else.
        state.buildProgress = { stage: "people", done: 0, total: 0 };
        // The person chosen in the creator, read before the build: the
        // player is the resident born nearest the chosen birthday.
        const chosen = url.searchParams.get("person")
          ? readChosenPerson(url.searchParams.get("person")!)
          : undefined;
        // Advanced: whom to play is picked once the world is built (/api/play).
        const pick = url.searchParams.get("pick") === "1";
        // Every game opens on the one start date (owner, Oct 14, 2026).
        const world = await buildBenchWorldInStages(
          url.searchParams.get("seed") ?? "",
          gameStartDate(),
          {
            twoLevel: true,
            warmUpDays: OPENING_WARMUP_DAYS,
            opensLater: true,
            // Who the player is, chosen before the world's first weeks run.
            ...(chosen
              ? {
                  chooseIdentity: (core: CoreState, playerId: string) =>
                    applyChosenPerson(core, playerId, chosen),
                }
              : {}),
            ...(chosen
              ? {
                  playerBirthDate: chosenBirthDate(chosen),
                  playerGender: chosen.gender,
                }
              : {}),
            ...(url.searchParams.get("settings")
              ? { settings: JSON.parse(url.searchParams.get("settings")!) }
              : {}),
            ...(url.searchParams.get("placeKey")
              ? { placeKey: url.searchParams.get("placeKey")! }
              : {}),
          },
          (stage) => {
            state.buildProgress = { stage, done: 0, total: 0 };
          },
        );
        state.core = world.core;
        if (!replaying || url.searchParams.get("listening") === "1")
          trackListening(world.core);
        state.director = world.director;
        state.player = new BenchPlayer(world.core, world.director);
        state.conversation = undefined;
        state.visit = undefined;
        state.outing = undefined;
        state.tapped = undefined;
        forgetLastLife();
        state.placeId = world.placeId;
        state.placeName = world.place.displayName;
        state.opening = null;
        const opened = pick ? null : openTheGame(world.playerId!);
        // Keep progress requests responsive while the first scene is drawn.
        const breathe = () => new Promise((resolve) => setImmediate(resolve));
        // The first screen's people and the faces the first menus show
        // (the player's card: household and closest ties) are drawn during
        // loading too, so they are there the moment the screen asks.
        await breathe();
        if (opened) {
          sceneNow(world.core, opened.personId);
          await breathe();
          personCard(world.core, opened.personId);
          await breathe();
        }
        drawAheadNow();
        state.buildProgress = { stage: "done", done: 0, total: 0 };
        send(200, {
          // The game opens on the President's address, before the player does anything.
          ...opened,
          placeName: world.place.displayName,
          // The state's capitol, behind the world's story while it plays.
          capitol: stateCapitolPicture(world.place.stateJurisdictionKey),
          date: state.core.date,
          names: {},
        });
      } finally {
        state.building = false;
      }
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/title",
    run: async ({ send }) => {
      // One visit to the title: its scene; the life to continue (the one in
      // play, else the most recent save); and every saved life.
      // This launch's stamp starts the rotation on other paintings each time the game is opened.
      const visit = state.titleVisits++;
      const today = new Date().toISOString().slice(0, 10);
      const scenes = titleRotation([today, TITLE_LAUNCH].join("#"), visit);
      const playing = lifeCover();
      const saves = savedLives().map(({ id, save }) => ({
        ...(id === state.lifeId && playing ? playing : save.cover),
        saveId: id,
        // In play now: Continue opens it without loading.
        playing: id === state.lifeId && Boolean(playing),
      }));
      send(200, {
        ...scenes[0]!,
        scenes,
        rotateSeconds: TITLE_ROTATE_SECONDS,
        // New game's busts, before any world exists.
        newGame: newGameFaces([TITLE_LAUNCH, visit].join("#")),
        life: playing
          ? {
              ...playing,
              saveId: state.lifeId,
              playing: true,
              ...returningStop(),
              ...(state.conversation &&
              (isPage(state.conversation) ||
                isNight(state.conversation) ||
                isMissed(state.conversation))
                ? { pageTalk: talkView(state.conversation) }
                : {}),
              ...(state.conversation?.afterAddress
                ? { homeTalk: talkView(state.conversation) }
                : {}),
            }
          : (saves.find((life) => life.personId) ?? null),
        saves: saves.filter((life) => life.personId),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/date-style",
    run: async ({ url, send }) => {
      // Options: how this player reads a date. The server words dates too.
      setNumericDates(url.searchParams.get("numeric") === "1");
      send(200, { numeric: url.searchParams.get("numeric") === "1" });
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/saves/now",
    run: async ({ send }) => {
      if (!saveLifeNow()) throw new Error("No life is open to save.");
      send(200, { saved: true });
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/saves/delete",
    run: async ({ url, send }) => {
      // Only a save the folder lists can be removed. Deleting the life in play
      // empties the server too, or the next write would bring its file back.
      const id = url.searchParams.get("save") ?? "";
      if (!savedLives().some((life) => life.id === id))
        throw new Error("No such saved life.");
      unlinkSync(savePath(id));
      if (id === state.lifeId) emptyBench();
      send(200, { deleted: id });
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/load",
    run: async ({ url, options, send }) => {
      // A saved life loaded: its requests replayed into this server, so the
      // same world, day and household come back (saves.ts).
      const id = url.searchParams.get("save") ?? "";
      // Flush before reading, including when reloading the active life.
      saveLifeNow();
      const found = savedLives().find((life) => life.id === id);
      if (!found) throw new Error("No such saved life.");
      await replayLife(found.save, options, id);
      const life = lifeCover();
      if (!life) throw new Error("The saved life did not load.");
      send(200, {
        ...life,
        saveId: id,
        ...returningStop(),
        ...(state.conversation?.afterAddress
          ? { homeTalk: talkView(state.conversation) }
          : {}),
        ...(state.conversation &&
        (isPage(state.conversation) ||
          isNight(state.conversation) ||
          isMissed(state.conversation))
          ? { pageTalk: talkView(state.conversation) }
          : {}),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/newlife/progress",
    run: async ({ send }) => {
      send(200, state.buildProgress);
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/loading-lines",
    run: async ({ send }) => {
      send(200, { lines: loadingLines(Math.random) });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/advance",
    run: async ({ url, send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      // The day goes on: the campaign's day out is over.
      state.outing = undefined;
      const week =
        url.searchParams.get("mode") === "week" && state.player.personId
          ? campaignWeek(requireCore(), state.player.personId)
          : undefined;
      const result = state.player.advance(
        url.searchParams.get("mode") ?? "day",
        url.searchParams.get("date") ?? undefined,
      );
      send(200, {
        ...result,
        campaignWeek: week?.(),
        names: namesFor(result.packet),
        progress: benchProgress(
          requireCore(),
          state.placeId,
          state.player?.personId,
        ),
        pollingPlace: state.player.pollingPlace
          ? pollingScene(requireCore(), state.player.pollingPlace)
          : null,
        candidateMorning: state.player.candidateMorning ?? null,
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/resume",
    run: async ({ url, send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      const pauseId = url.searchParams.get("pauseId") ?? "";
      const result = state.player.resume({ kind: "stop", pauseId });
      send(200, {
        ...result,
        names: namesFor(result.packet),
        progress: benchProgress(
          requireCore(),
          state.placeId,
          state.player?.personId,
        ),
        pollingPlace: state.player.pollingPlace
          ? pollingScene(requireCore(), state.player.pollingPlace)
          : null,
        candidateMorning: state.player.candidateMorning ?? null,
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/play",
    run: async ({ url, send }) => {
      if (!state.player) throw new Error("Generate a town first.");
      const id = url.searchParams.get("id") ?? "";
      personOrFillIn(requireCore(), id);
      // Picked in Advanced: the game opens on them. A change of person later never does.
      const opened =
        url.searchParams.get("opens") === "1" ? openTheGame(id) : undefined;
      if (!opened) state.player.select(id);
      state.visit = undefined;
      state.outing = undefined;
      state.tapped = undefined;
      if (state.conversation?.playerId !== state.player.personId)
        state.conversation = undefined;
      send(200, {
        personId: state.player.personId,
        packet: state.player.packet,
        ...(opened ? { sceneMomentId: opened.sceneMomentId } : {}),
        selfChosen: state.player.selfChosen.slice(-50),
      });
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "POST" && url.pathname === "/api/build",
    run: async ({ url, send }) => {
      if (state.building)
        throw new Error("Opening generation is already running.");
      const seed = url.searchParams.get("seed") ?? "";
      const date = gameStartDate();
      // The developer page's size field builds a smaller town on request.
      const size = Number(url.searchParams.get("size") ?? "") || undefined;
      state.building = true;
      try {
        // Two-level, as "New life" builds it (MEMORY-FLAT): a month of the
        // full population ran the bench out of memory. Tests that need every
        // resident as a full person ask for it with full=1.
        const world = buildBenchWorld(seed, date, {
          minimumPeople: size,
          twoLevel: url.searchParams.get("full") !== "1",
        });
        state.opening = undefined;
        const { place, residents } = world;
        const next = world.core,
          nextDirector = world.director;
        state.core = next;
        state.director = nextDirector;
        state.player = new BenchPlayer(next, nextDirector);
        state.conversation = undefined;
        state.visit = undefined;
        state.outing = undefined;
        state.tapped = undefined;
        forgetLastLife();
        state.placeId = place.context.jurisdiction.id;
        state.placeName = place.displayName;
        send(200, {
          seed: state.core.seed,
          date: state.core.date,
          placeId: place.context.jurisdiction.id,
          placeKey: place.key,
          placeName: place.displayName,
          jurisdictionKey: place.stateJurisdictionKey,
          residents,
          residentReferencesChecked: residents.length,
          peopleInCore: next.people.size,
          modules: [...next.modules.keys()],
          progress: benchProgress(next, place.context.jurisdiction.id),
          sourceHeads: JSON.parse(
            await readFile(
              new URL("integration-heads.json", import.meta.url),
              "utf8",
            ),
          ),
          gaps: [...state.core.gaps],
        });
      } finally {
        state.building = false;
      }
      return;
    },
  },
  {
    match: ({ request, url }) =>
      request.method === "GET" && url.pathname === "/api/seed",
    run: async ({ send }) => {
      send(200, {
        seed: randomUUID(),
        date: gameStartDate(),
      });
      return;
    },
  },
];

/**
 * One request to the play server's routes (`/api/*` and `/art/*`), host
 * neutral: the dev listener (server.ts) and the desktop shell's app protocol
 * both call it, so there is one set of routes.
 */
/** A request the save records: the method and the path with its query, which carries every input. */
const BENCH_REQUEST = "bench.request";
// A recorded request replays through the bench itself (`replayLife`), not
// through the core: the kind is registered so saves.ts knows it.
registerCommand<{ method: string; url: string }>(BENCH_REQUEST, () => {
  throw new Error("A bench request replays through the bench (replayLife).");
});
/** Requests that write files or load a save, not the world: never recorded. */
const UNRECORDED = new Set([
  journalPath,
  "/api/grade",
  "/api/gap",
  "/api/load",
  "/api/devmode",
  "/api/saves/now",
  "/api/saves/delete",
  "/api/date-style",
]);

/**
 * The folder the saves are kept in, one file per life: OCD_SAVE_DIR, which
 * every way the game is launched sets (the desktop app to its own data
 * folder, the bench server to the home folder), else a folder in the
 * system's temporary folder for tests and scripts.
 */
export function saveFolder(): string {
  return process.env.OCD_SAVE_DIR ?? join(tmpdir(), "ocd-saves");
}

/** The file a life's save is written to, by the life's id. */
export function savePath(lifeId: string): string {
  return join(saveFolder(), `${lifeId}.json`);
}

/** The id of the life a replay is rebuilding: no save is written until it is done. */
let replaying: string | undefined;

/** The player's life as the title shows it (Continue and Saved games), from the records now. */
function lifeCover(): SaveCover | undefined {
  const core = state.core;
  const personId = core ? state.player?.personId : undefined;
  const person = personId ? core!.people.get(personId) : undefined;
  if (!core || !personId) return undefined;
  const room = scenePlace(core, personId).place;
  const minuteOfDay =
    state.player!.packet?.at.minuteOfDay ??
    state.opening?.home?.minuteOfDay ??
    0;
  const office = servingOffices(core, personId)[0];
  return {
    personId,
    name: `${person?.givenName ?? ""} ${person?.familyName ?? ""}`,
    age: ageOnDate(
      makeIsoDate(person?.birthDate ?? core.date),
      makeIsoDate(core.date),
    ),
    // The player's one face, as every screen in play draws it (older head
    // and gray hair past 65), never the creator's look drawn a second way.
    face: faceOf(core, personId, room),
    ...(office ? { office } : {}),
    backdrop: backdropFor(core, room, minuteOfDay, personId),
    placeName: state.placeName,
    date: core.date,
    minuteOfDay,
  };
}

/** Writes the life's save (the recipe, its requests and its cover, no snapshot) through saves.ts. */
export function saveLifeNow(): SaveV1 | undefined {
  if (!state.life || !state.core || !state.lifeId || replaying)
    return undefined;
  const cover = lifeCover();
  const save = saveGame(state.life, {
    snapshot: false,
    ...(cover ? { cover } : {}),
  });
  mkdirSync(saveFolder(), { recursive: true });
  writeFileSync(savePath(state.lifeId), JSON.stringify(save));
  return save;
}

/** Every save in the folder that this version can read, the most recently written first. */
export function savedLives(): { id: string; save: SaveV1 }[] {
  let names: string[];
  try {
    names = readdirSync(saveFolder()).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const lives: { id: string; save: SaveV1; written: number }[] = [];
  for (const name of names) {
    const file = join(saveFolder(), name);
    try {
      lives.push({
        id: name.slice(0, -".json".length),
        save: parseSave(readFileSync(file, "utf8")),
        written: statSync(file).mtimeMs,
      });
    } catch {
      // Not a save this version reads (owner, Nov 15: saves "don't need to be transferable between versions").
    }
  }
  return lives
    .sort((a, b) => b.written - a.written)
    .map(({ id, save }) => ({ id, save }));
}

/** The server as it starts, before any life: as a restart leaves it, and where a replay begins. */
export function emptyBench(): void {
  Object.assign(state, {
    ...EMPTY_STATE,
    nightsWatched: new Set<string>(),
    canvassedOn: new Set<string>(),
    life: undefined,
    lifeId: undefined,
  });
}

/**
 * Replays a saved life into this server: the bench starts empty and runs
 * each recorded request again, so the same world is rebuilt (the bench world
 * is the same from the same seed) and the save is recorded afresh. Given the
 * life's id, the life keeps it and its file is written once, at the end.
 */
export async function replayLife(
  save: SaveV1,
  options: BenchRequestOptions = { developer: true },
  lifeId?: string,
): Promise<Pick<Game, "skipped" | "upgradedFrom">> {
  if (replaying) throw new Error("The saved life did not load.");
  emptyBench();
  replaying = lifeId ?? "replay";
  let result: Pick<Game, "skipped" | "upgradedFrom">;
  try {
    result = await replayCommands(save, options);
    // A failed replay must never acquire the original file's id, including
    // when a later quit, load or date change would otherwise write it.
    if (
      lifeId &&
      (result.skipped.length ||
        !state.life ||
        state.core?.date !== save.savedAt ||
        (save.cover && save.cover.personId !== state.player?.personId))
    )
      throw new Error("The saved life did not load.");
  } catch (error) {
    emptyBench();
    throw error;
  } finally {
    replaying = undefined;
  }
  if (lifeId) {
    state.lifeId = lifeId;
    saveLifeNow();
  }
  return result;
}

async function replayCommands(
  save: SaveV1,
  options: BenchRequestOptions,
): Promise<Pick<Game, "skipped" | "upgradedFrom">> {
  return replaySave(save, async (command) => {
    const { method, url } = command.payload as { method: string; url: string };
    const j = stored21(command);
    if (j) {
      if (
        method !== "POST" ||
        url !== journalPath + "?id=" + encodeURIComponent(j.id)
      )
        throw Error("Journal path");
      journal21(j.id, false, command);
      return;
    }

    const reply = await benchRequest(method, new URL(url, "http://bench"), {
      ...options,
      replaying: true,
      replayBill: true,
    });
    if (reply.status >= 400)
      throw new Error(`${method} ${url} answered ${reply.status}`);
  });
}

/**
 * What a read can write the first time a card is opened: a counted person
 * filled in, a past written out, or an engine's rows. Each only rises, so a
 * higher sum means the read is part of the life and a replay must run it.
 */
function readWrites(core: CoreState): number {
  let count = fillInCount(core) + wholePastCount(core);
  for (const store of moduleStateStores(core).values()) count += store.writes;
  return count;
}

/**
 * How far the world has moved: every row the engines wrote, every event and
 * every cash entry so far, what the player knows, and the bench's own talk and visit. Two
 * readings that match mean the request between them changed nothing.
 */
function worldMark(): readonly unknown[] {
  const core = state.core;
  if (!core) return [];
  let writes = 0;
  for (const store of moduleStateStores(core).values()) writes += store.writes;
  return [
    core,
    core.date,
    core.sequence,
    writes,
    core.cashJournal.nextSequence,
    fillInCount(core),
    core.playerId && core.knowledgeByPerson.get(core.playerId)?.size,
    state.player,
    state.player?.packet,
    state.conversation,
    state.visit,
    state.outing,
    state.tapped,
  ];
}

export async function benchRequest(
  method: string,
  url: URL,
  options: BenchRequestOptions,
  body = "",
): Promise<BenchReply> {
  // What the request may change: the date it ran on and who is full yet.
  const was = state.core;
  const date = state.core?.date;
  const written = state.core ? readWrites(state.core) : 0;
  const before = method === "POST" ? worldMark() : [];
  const reply = await answerRequest(method, url, options, body);
  // A request the game refused, that changed nothing, is not part of the life:
  // a wrong or repeated press answers 400 and the save must not hold it as if
  // it had been done.
  const refused =
    method === "POST" &&
    reply.status >= 400 &&
    worldMark().every((value, at) => value === before[at]);
  // Every request the player makes that can change the world is recorded:
  // every POST under /api/ but a refused one, the ones that write files (and dev mode's own, which a replay never runs), and a read that
  // wrote something (the card of someone in the counts, of a relative living
  // elsewhere or of an official).
  const posted =
    !refused &&
    method === "POST" &&
    url.pathname.startsWith("/api/") &&
    !UNRECORDED.has(url.pathname) &&
    !url.pathname.startsWith("/api/dev/");
  if (posted && state.core && state.player?.personId) {
    const core = state.core,
      me = state.player.personId;
    trackReturn(core, me, () => togetherNow(core, me));
  }
  const wrote =
    method === "GET" &&
    !url.pathname.startsWith("/api/dev/") &&
    state.core !== undefined &&
    state.core === was &&
    readWrites(state.core) > written;
  if ((posted || wrote) && state.core) {
    const recorded = new URL(url);
    if (url.pathname === "/api/newlife" && !replaying)
      recorded.searchParams.set("listening", "1");
    if (url.pathname === "/api/talk/open" && state.conversation?.afterAddress)
      recorded.searchParams.set("page", "O101");
    const command: SaveCommand = {
      date: (date ?? state.core.date) as SaveCommand["date"],
      kind: BENCH_REQUEST,
      payload: { method, url: recorded.pathname + recorded.search },
    };
    if (url.pathname === "/api/newlife" && state.core !== was) {
      // A new life is a new save file; a replayed one keeps its own.
      state.lifeId = replaying ? undefined : `life-${Date.now()}`;
      state.life = {
        core: state.core,
        recipe: {
          place: {
            seed: url.searchParams.get("seed") ?? "",
            key: url.searchParams.get("placeKey") ?? state.placeId,
          },
          twoLevel: true,
        },
        commands: [command],
        skipped: [],
      };
    } else if (state.life?.core === state.core)
      state.life.commands.push(command);
    // Written after everything the player does, so quitting right after an
    // answer, a silence or leaving a talk keeps it.
    if (posted || state.core.date !== date || state.core !== was) saveLifeNow();
  }
  return reply;
}

async function answerRequest(
  method: string,
  url: URL,
  options: BenchRequestOptions,
  body: string,
): Promise<BenchReply> {
  // A game is being played: figures handed out are drawn ahead from now on.
  drawAheadOn();
  let reply: BenchReply = { status: 500, headers: {}, body: "" };
  const request = { method };
  const response = {
    writeHead: (status: number, headers: Record<string, string>) => {
      reply = { status, headers, body: "" };
    },
    end: (body: Uint8Array | string) => {
      reply = { ...reply, body };
    },
  };
  const send = (status: number, value: unknown) => {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(serialize(value));
  };
  try {
    if (!options.developer && DEVELOPER_ROUTES.has(url.pathname)) {
      send(404, { error: "Unknown bench route." });
      return reply;
    }
    if (method === "POST" && url.pathname === "/api/devmode") {
      devPermission = url.searchParams.get("on") === "1";
      send(200, { on: devPermission });
      return reply;
    }
    if (url.pathname.startsWith("/api/dev/")) {
      if (!options.developer && !devPermission) {
        send(403, { error: "Turn on dev mode in Options first." });
        return reply;
      }
      // Dev mode's own routes (dev-api.ts) and the views' (dev-views.ts), through the same engines as play.
      // stopgapId: SG-SCREENS-dev-days-not-saved
      const devRequest = {
        method,
        async *[Symbol.asyncIterator]() {
          yield body;
        },
      };
      if (await handleDev(devRequest, url, send, benchWorld)) return reply;
    }
    const route = ROUTES.find((candidate) => candidate.match({ request, url }));
    if (route) await route.run({ request, url, options, send, response });
    else send(404, { error: "Unknown bench route." });
  } catch (error) {
    send(400, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return reply;
}

/**
 * The composed checks over played lives (docs/design/words-composer.md, part 6).
 * Development tooling; shipped play never imports it.
 *
 *   npm run words:composed -- [--draws N] [--seed S ...] [--place-key K]
 *        [--days D] [--report <file outside the repository>]
 *        [--write-baseline] [--check]
 *
 * For each draw it starts a new life on the bench through the bench's own
 * routes (`benchRequest`, the same calls the play screen makes, so the player
 * is played as a player is: the opening address and the evening after it,
 * every person at home who has something to say each day, Day pressed and
 * every stop and staged scene played) for D days (14 by default), and keeps
 * every text the player met as a composed text (`src/english/composed-text.ts`):
 * the speeches, talks, scenes, narration, the Journal's first page and each
 * new note, and each new news toast and story. A governor's or mayor's
 * address the window does not reach is composed from the played world's
 * records through `recordLocalAddress` at the end and labeled a proof.
 *
 * Then it runs every composed rule (`src/english/composed-checks.ts`) and
 * prints, per rule, texts read, breaks, and three examples with place, seed,
 * kind and text. `--write-baseline` writes tests/guards/english/composed-baseline.json
 * (breaks per 100 texts per rule, with the draws); `--check` replays the
 * baseline's draws and exits 1 when any rule's rate rose.
 *
 * Draws: `--seed S` (repeatable) draws a place from S; `--draws N` adds N
 * fresh seeds. `--place-key K` holds the first seed to a place (a labeled case).
 * One world at a time.
 *
 * The road (Story lead, Dec 2: the read loop runs from Start Game to election
 * night): `--road` plays each life on past the opening to its first race. It
 * never chooses how the player comes to run: it runs the calendar, plays every
 * stop and scene on the way, says yes to the first ask to run, and otherwise
 * goes to the office that takes filings the day filing opens. Then it runs to
 * election night and plays the result. `--save DIR` writes each life to
 * DIR/<seed>.json as it ends, and skips a seed already there; `--from DIR`
 * reads saved lives and runs the rules without playing.
 */
import { randomUUID } from "node:crypto";
import { stableHash } from "../../src/core2/kernel/ids";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { benchRequest, benchWorld } from "../../src/bench/handler";
import { openingArrivalMinute } from "../../src/bench/opening";
import { officeholders } from "../../src/bench/officeholders";
import { corePlaceStateIdentities } from "../../src/core2/place-lookup";
import { realLocalities } from "../../src/core2/places";
import { racesOf } from "../../src/core2/modules/voting";
import { coreAPI } from "../../src/core2/state";
import { recordLocalAddress } from "../../src/director/local-address";
import { addressPartsOf, saidOf } from "../../src/director/address-render";
import { ADDRESS_FACT } from "../../src/director/opening-facts";
import {
  COMPOSED_CHECKS_DATA,
  sentenceConnects,
  baselineFailures,
  runComposedRules,
  type ComposedBreak,
  type ComposedRuleRow,
} from "../../src/english/composed-checks";
import {
  composedLine,
  type ComposedKind,
  type ComposedSample,
  type ComposedScreen,
  type ComposedText,
  type NamedPerson,
} from "../../src/english/composed-text";
import { pronounFor } from "../../src/english/move-fit";
import { beatsAllowed } from "../../src/director/scene-talk";
import { faceOf } from "../../src/bench/scene";
import { roleWord } from "../../src/bench/card";
import { drawPlace } from "../core2-year/place";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { frameOf } from "../sameness/skeleton";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BASELINE = path.join(ROOT, "tests/guards/english/composed-baseline.json");
/** The draw's purpose in drawPlace, so a seed names the same place every run. */
const PURPOSE = "words-composed";
/** The most replies the player gives in one talk, as the play walks do. */
const MOST_REPLIES = 3;
/** The most people at home talked to after each day. */
const MOST_TALKS = 3;
/** The most stops resumed in one Day before the run calls it stuck. */
const MOST_STOPS = 60;
const DEFAULT_DAYS = 14;
/** The most calendar jumps the road makes to reach a date (each ends at a stop). */
const MOST_JUMPS = 400;
/** The office-day engine, whose meeting holds an officeholder's clock. */
const OFFICE_DAY = "core2-office-day-v1";
const MEETING_HOLD = "office-day.meeting";
/** The days played at home before the road starts (`--road`). */
const ROAD_DAYS = 3;
/** The most stages the player's speech is built over. */
const MOST_SPEECH_STAGES = 12;
/** How much of a refusal's message a stuck step keeps. */
const ERROR_WORDS = 160;
/** The days between doors outings while the petition can be filled. */
const CANVASS_EVERY_DAYS = 7;
/** The day after filing opens, when that day's asks to run are written. */
const DAY_AFTER_OPENING = 1;
/** The most days one jump goes toward the election, so each night is read before the next. */
/** How long the force pass runs before the life is saved with what it reached (two 60-minute lives saved nothing, Dec 2). */
const FORCE_MINUTES = 45;
/** Kinds forced before the rest, when the life never met them. */
const FORCE_FIRST: readonly string[] = [
  "race-lost",
  "race-won",
  "family-filing",
  "filing",
  "advice",
];
const NIGHTS_EVERY_DAYS = 30;
/** The days after election day the road waits for the night's returns. */
const NIGHT_DAYS = 3;
/** Rates are kept per this many texts. */
const PER = 100;

export interface Draw {
  readonly seed: string;
  readonly placeKey: string;
  readonly place: string;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  payload?: Json,
): Promise<Json | null> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: true },
    payload ? JSON.stringify(payload) : "",
  );
  const body = JSON.parse(String(reply.body)) as Json | null;
  if (reply.status !== 200)
    throw new Error(
      `${method} ${route}: ${reply.status} ${JSON.stringify(body)}`,
    );
  return body;
}

/** A place for a seed: drawn from all 56, or held to a key for a labeled case. */
export function drawFor(seed: string, placeKey?: string): Draw {
  if (placeKey) {
    const row = realLocalities().find((place) => place.key === placeKey);
    if (!row) throw new Error(`No place with key ${placeKey}`);
    return { seed, placeKey, place: row.displayName };
  }
  const drawn = drawPlace(seed, PURPOSE);
  const row = realLocalities().find((place) => place.key === drawn.key);
  return {
    seed,
    placeKey: drawn.key,
    place: row?.displayName ?? drawn.name,
  };
}

/** A scene as it was played on the road: its tree, the path taken and the record the reply wrote. */
export interface PlayedScene {
  readonly momentId: string;
  readonly typeKey: string;
  readonly purpose: string;
  readonly family?: string;
  readonly date: string;
  readonly path: readonly number[];
  /** Every line said on the path, with the bank parts that said it. */
  readonly lines: readonly Json[];
  /** What the reply route answered (the reply's record, its ending and beat). */
  readonly record: Json | null;
  readonly tree: Json | null;
  /** Forced through dev mode after the road (`--force`), by the kind forced. */
  readonly forced?: string;
  /** On the road: who asks, the lines before the first reply, the narration and the staging (place, backdrop, people with their busts). */
  readonly askerId?: string;
  readonly opening?: readonly Json[];
  readonly narration?: readonly Json[];
  readonly stage?: Json;
}

/** How far the road went, and how the player came to run. */
export interface RoadRecord {
  /** Each step reached, in order, with its date. */
  readonly steps: { step: string; date: string }[];
  readonly race?: Json;
  /** Who asked the player to run (the scene's purpose), or "counter" where nobody did. */
  wayIn?: string;
  /** What the filing office's talk offered and said, when the player went to it. */
  counter?: Json;
  night?: Json;
  /** Nights of returns for the player's race before its own (a primary). */
  nights?: Json[];
}

/** A life played: its composed texts, and on the road its scenes and steps. */
export type PlayedLife = ComposedSample & {
  readonly draw: Draw;
  /** The player's own speeches as built: each stage's offered parts and the pick. */
  readonly speechBuilds?: readonly Json[];
  /** The kinds forced after the road, each with how many scenes it played (`--force`). */
  readonly forced?: readonly string[];
  /** The player as the life began: their name and birth date. */
  readonly player?: { readonly name: string; readonly birthDate: string };
  readonly scenes: readonly PlayedScene[];
  readonly road?: RoadRecord;
};

/** The fewest replies on any path from a node to an end (a cut path never ends). */
export function fewestReplies(node: Json | null | undefined): number {
  if (!node) return Number.POSITIVE_INFINITY;
  const replies = (node.replies ?? []) as Json[];
  if (!replies.length) {
    const branches = (node.branches ?? []) as Json[];
    return branches.length
      ? Math.min(...branches.map((branch) => fewestReplies(branch.node)))
      : 0;
  }
  return 1 + Math.min(...replies.map((reply) => fewestReplies(reply.next)));
}

/** Plays one life and returns every composed text it met. */
export async function playLife(
  draw: Draw,
  days: number,
  options: {
    road?: boolean;
    force?: boolean;
    yesTo?: readonly string[];
  } = {},
): Promise<PlayedLife> {
  const life = (await ask(
    "POST",
    `/api/newlife?${new URLSearchParams({ seed: draw.seed, placeKey: draw.placeKey })}`,
  ))!;
  const me = String(life.personId);
  const world = benchWorld();
  const core = world.core!;
  const texts: ComposedText[] = [];
  const scenes: PlayedScene[] = [];
  /** The player's own speeches: each stage's offered parts, the one picked, and the speech given. */
  const speechBuilds: Json[] = [];
  /** A yes to an ask to run, said in a scene on the road. */
  let askedBy: string | undefined;
  /** The reply played at a turn: by turn, but on the road the first ask to run is taken up. */
  const replyOn = (replies: Json[], turn: number, purpose: string) => {
    // A purpose the run says yes to (`--yes-to`): its first agreeing reply.
    if (options.yesTo?.includes(purpose)) {
      const yes = replies.findIndex((reply) =>
        /agree|accept/.test(String(reply.line.move)),
      );
      if (yes >= 0) return yes;
    }
    if (options.road && purpose === "ask-to-run" && !askedBy) {
      const yes = replies.findIndex((reply) =>
        /agree/.test(String(reply.line.move)),
      );
      if (yes >= 0) return yes;
    }
    return turn % replies.length;
  };
  const town = String(life.placeName).split(",")[0]!.trim();
  const states = corePlaceStateIdentities();
  const stateName = String(life.placeName).split(",").at(-1)!.trim();
  const player = core.people.get(me)!;
  const householdIds = [
    ...(core.households.get(player.householdId)?.memberIds ?? [me]),
  ];
  const minute = () =>
    world.player?.packet?.at.minuteOfDay ?? openingArrivalMinute(core, me);
  const date = () => world.player?.packet?.at.date ?? core.date;
  const add = (
    kind: ComposedKind,
    screens: ComposedScreen[],
    extra: Partial<ComposedText> = {},
  ) => {
    if (!screens.some((screen) => screen.lines.length)) return;
    texts.push({
      id: `${kind}:${date()}:${texts.length}`,
      kind,
      date: date(),
      minuteOfDay: minute(),
      presentIds: [me],
      screens,
      ...extra,
    });
  };
  const ownPlacesOf = (kind: ComposedKind): string[] =>
    kind === "speech:governor"
      ? [stateName]
      : kind === "speech:mayor"
        ? [town, stateName]
        : [];
  const speechKindOf = (eventKind: string): ComposedKind =>
    eventKind.startsWith("governor")
      ? "speech:governor"
      : eventKind.startsWith("mayor")
        ? "speech:mayor"
        : eventKind.startsWith("president") || eventKind === "joint-address"
          ? "speech:president"
          : "speech:player";
  const spoken = new Set<string>();
  const addSpeech = (
    eventKind: string,
    id: string,
    speakerId: string,
    parts: readonly string[],
    presentIds: readonly string[],
    proof = false,
    /** The record's own day and occasion, where it has them (Reader, Dec 2: not the day the road saw the news). */
    record: { readonly date?: string; readonly occasion?: string } = {},
  ) => {
    if (spoken.has(id)) return;
    spoken.add(id);
    const kind = speechKindOf(eventKind);
    add(
      kind,
      parts.map((part) => ({
        lines: [composedLine(part, speakerId)],
        offered: [],
      })),
      {
        speakerId,
        listenerId: me,
        presentIds,
        ownPlaces: ownPlacesOf(kind),
        ...(proof ? { proof } : {}),
        ...(record.date ? { date: record.date } : {}),
        ...(record.occasion ? { occasion: record.occasion } : {}),
      },
    );
  };

  /** Plays an open talk: the lines said, each set of replies offered, a reply chosen by turn. */
  const playTalk = async (
    otherId: string,
    kind: ComposedKind,
    presentIds: readonly string[],
    momentId?: string,
  ) => {
    const at = minute();
    let view = await ask(
      "POST",
      `/api/talk/open?${new URLSearchParams({ otherId, ...(momentId ? { momentId } : {}) })}`,
    );
    if (!view) return;
    const screens: ComposedScreen[] = [];
    let shown = 0;
    for (let turn = 0; ; turn += 1) {
      const lines = (view!.lines as Json[]).slice(shown);
      shown = view!.lines.length;
      const choices = (view!.choices ?? []) as Json[];
      screens.push({
        lines: lines.map((line) =>
          composedLine(String(line.text), String(line.speakerId)),
        ),
        offered: choices.map((choice) => String(choice.text)),
      });
      if (!choices.length || turn >= MOST_REPLIES) break;
      const chosen = choices[turn % choices.length]!;
      view = await ask(
        "POST",
        `/api/talk/say?${new URLSearchParams({ key: String(chosen.key) })}`,
      );
      if (!view) break;
    }
    await ask("POST", "/api/talk/leave");
    texts.push({
      id: `${kind}:${date()}:${texts.length}`,
      kind,
      date: date(),
      minuteOfDay: at,
      speakerId: otherId,
      listenerId: me,
      presentIds,
      screens,
    });
  };

  /** Plays a staged scene: its narration, a speech heard, an exchange, or the talk it opens. */
  const playStory = async (momentId: string) => {
    const story = (await ask(
      "GET",
      `/api/story?${new URLSearchParams({ momentId })}`,
    ))!;
    const presentIds = Object.keys(story.names ?? {}).filter(
      (id) => id !== story.speech?.speakerId,
    );
    add(
      "narration",
      [
        {
          lines: (story.narration as Json[]).map((line) =>
            composedLine(String(line.text)),
          ),
          offered: [],
        },
      ],
      { presentIds },
    );
    if (story.speech) {
      const eventKind =
        /(president|governor|mayor)\.address/.exec(momentId)?.[0] ?? "speech";
      addSpeech(
        eventKind,
        String(story.speech.sourceRecordIds?.[0] ?? momentId),
        String(story.speech.speakerId),
        story.speech.parts?.length ? story.speech.parts : [story.speech.text],
        presentIds,
      );
      return;
    }
    if (story.talk) {
      const talk = story.talk;
      const at = minute();
      const screens: ComposedScreen[] = [
        {
          lines: (talk.opening as Json[]).map((line) =>
            composedLine(String(line.text), line.speakerId ?? talk.askerId),
          ),
          offered: [],
        },
      ];
      const path: number[] = [];
      const said: Json[] = [...(talk.opening as Json[])];
      let node = talk.tree as Json | null;
      let close: string | undefined;
      for (let turn = 0; node; turn += 1) {
        const replies = (node.replies ?? []) as Json[];
        const closing = node.end?.close ? [node.end.close] : [];
        if (node.end?.close) close = String(node.end.close.text);
        said.push(...(node.lines as Json[]), ...closing);
        screens.push({
          lines: [...(node.lines as Json[]), ...closing].map((line) =>
            composedLine(
              String(line.text),
              line.role === "asked" ? me : (line.speakerId ?? talk.askerId),
            ),
          ),
          offered: replies.map((reply) => String(reply.line.text)),
        });
        if (!replies.length) {
          // After a lie the page follows its first branch.
          node = node.branches?.[0]?.node ?? null;
          continue;
        }
        const index = replyOn(replies, turn, String(talk.purpose));
        const reply = replies[index]!;
        path.push(index);
        said.push(reply.line);
        screens.push({
          lines: [composedLine(String(reply.line.text), me)],
          offered: [],
        });
        node = reply.next;
      }
      const record = await ask(
        "POST",
        `/api/story/reply?${new URLSearchParams({ momentId, typeKey: String(talk.typeKey), path: path.join(".") })}`,
      ).catch(() => null);
      const purpose = String(talk.family ?? talk.purpose);
      if (
        options.road &&
        talk.purpose === "ask-to-run" &&
        said.some((line) => line.role === "asked" && /agree/.test(line.move))
      )
        askedBy ??= String(talk.typeKey);
      scenes.push({
        momentId,
        typeKey: String(talk.typeKey),
        purpose: String(talk.purpose),
        ...(talk.family ? { family: String(talk.family) } : {}),
        date: date(),
        path,
        lines: said.map((line) => ({
          text: line.text,
          role: line.role,
          move: line.move,
          speakerId: line.speakerId,
          parts: line.parts,
          ...(line.beat ? { beat: line.beat } : {}),
        })),
        record,
        tree: options.road ? (talk.tree as Json) : null,
        ...(options.road
          ? {
              askerId: String(talk.askerId),
              opening: (talk.opening as Json[]).map((line) => ({
                text: line.text,
                role: line.role,
                move: line.move,
                speakerId: line.speakerId ?? talk.askerId,
                parts: line.parts,
              })),
              narration: (story.narration ?? []) as Json[],
              stage: {
                place: story.place,
                backdrop: story.backdrop,
                people: story.people,
              },
              // Everyone who speaks, staged in the room or heard (a call, a
              // letter): who they are to the player and their bust, by the
              // talk box's own reads.
              cast: [
                ...new Set(
                  said
                    .map((line) => line.speakerId ?? talk.askerId)
                    .filter((id) => id && id !== me)
                    .map(String),
                ),
              ].map((id) => ({
                id,
                role: roleWord(core, me, id) ?? null,
                bust: faceOf(core, id, String(story.place ?? ""))?.bust ?? null,
              })),
            }
          : {}),
      });
      texts.push({
        id: `scene:${date()}:${texts.length}`,
        kind: "scene",
        date: date(),
        minuteOfDay: at,
        speakerId: String(talk.askerId),
        listenerId: me,
        presentIds,
        screens,
        scene: {
          typeKey: String(talk.typeKey),
          purpose,
          stakes: beatsAllowed(purpose),
          fewestReplies: fewestReplies(talk.tree as Json),
          playedReplies: path.length,
          ...(close ? { close } : {}),
        },
      });
      return;
    }
    if (story.talkToId)
      await playTalk(String(story.talkToId), "scene", presentIds, momentId);
  };

  /** Everyone here who has something to say, at most MOST_TALKS of them. */
  const talkAround = async () => {
    const scene = (await ask(
      "GET",
      `/api/scene?id=${encodeURIComponent(me)}`,
    ))!;
    const people = (scene.people ?? []) as Json[];
    const presentIds = [me, ...people.map((row) => String(row.personId))];
    const atHome = people.every((row) => householdIds.includes(row.personId));
    for (const row of people
      .filter((person) => person.talkable)
      .slice(0, MOST_TALKS))
      await playTalk(
        String(row.personId),
        atHome ? "talk:home" : "talk:town",
        presentIds,
      );
  };

  let lastNote = "";
  const newsSeen = new Set<string>();
  /** The Journal's newest line and the night's news, as the toasts show them. */
  const toasts = async () => {
    const chapters = ((await ask(
      "GET",
      `/api/journal?id=${encodeURIComponent(me)}`,
    )) ?? []) as Json[];
    const note = String(chapters.at(-1)?.lines?.at(-1)?.text ?? "");
    if (note && note !== lastNote)
      add("journal:note", [{ lines: [composedLine(note)], offered: [] }]);
    lastNote = note;
    const rows = ((await ask(
      "GET",
      `/api/news?id=${encodeURIComponent(me)}`,
    )) ?? []) as Json[];
    for (const row of rows) {
      const kind = String(row.kind ?? "");
      const facts = (row.facts ?? {}) as Json;
      if (
        // The President's address to Congress is its own record kind
        // (`joint-address`: the first-year address and the State of the
        // Union), so the road reads it with the other addresses (Story
        // Night, Dec 3: no State of the Union reached a screen on the road).
        /^((president|governor|mayor)\.address|joint-address)$/.test(kind) &&
        saidOf(facts as Record<string, unknown>).length
      )
        addSpeech(
          kind,
          String(row.id),
          String(facts[ADDRESS_FACT.speaker] ?? ""),
          addressPartsOf(facts as Record<string, unknown>),
          [me],
          false,
          {
            // The day the engine recorded it, which its id carries
            // (`president.address:2025-03-04`); a row's own date may be the
            // day the news showed it.
            date: /\d{4}-\d{2}-\d{2}/.exec(String(row.id))?.[0],
            ...(typeof facts[ADDRESS_FACT.kind] === "string"
              ? { occasion: String(facts[ADDRESS_FACT.kind]) }
              : {}),
          },
        );
    }
    const story = rows.find(
      (row) =>
        row.fresh !== false &&
        (row.headline || row.lede || row.broadcast?.[0]?.text),
    );
    if (story && !newsSeen.has(String(story.id))) {
      newsSeen.add(String(story.id));
      const headline = String(
        story.headline ?? story.lede ?? story.broadcast[0].text,
      );
      add("news:toast", [{ lines: [composedLine(headline)], offered: [] }]);
      const body: string[] = story.paragraphs?.length
        ? story.paragraphs
        : [
            ...(story.broadcast ?? []).map((line: Json) => String(line.text)),
            ...(story.lede && story.lede !== story.headline
              ? [story.lede]
              : []),
          ];
      if (body.length)
        add("news:story", [
          {
            lines: [headline, ...body].map((line) =>
              composedLine(String(line)),
            ),
            offered: [],
          },
        ]);
    }
  };

  // The opening: the address the household watches, then the evening at home.
  if (life.sceneMomentId) await playStory(String(life.sceneMomentId));
  const chapters = ((await ask(
    "GET",
    `/api/journal?id=${encodeURIComponent(me)}`,
  )) ?? []) as Json[];
  if (chapters[0])
    add("journal:page", [
      {
        lines: (chapters[0].lines as Json[]).map((line) =>
          composedLine(String(line.text)),
        ),
        offered: [],
      },
    ]);
  await toasts();
  await talkAround();
  /** Plays every stop an advance ends on, and every scene staged at one, until the time runs. */
  const drive = async (start: Json) => {
    let body = start;
    for (let stops = 0; stops < MOST_STOPS; stops += 1) {
      if (body.pollingPlace || body.candidateMorning) {
        await ask("POST", "/api/polling-place/leave").catch(() => null);
        // A refusal here (a choice left open) ends this stop loop; the
        // road's next jump names it and ends the life, saved.
        const next = await ask("POST", "/api/advance?mode=day").catch(
          () => null,
        );
        if (!next) break;
        body = next;
        continue;
      }
      const packet = body.packet as Json | undefined;
      if (packet?.kind !== "stop") break;
      const moment = (packet.stop?.modules ?? []).find(
        (row: Json) =>
          row.kind === "interrupt" && row.moduleId === "p13-story-director",
      );
      if (moment?.recordId) await playStory(String(moment.recordId));
      // A meeting of the player's own body holds the clock until it is
      // sat: the road sits it and adjourns, as a player may.
      const held = (packet.stop?.modules ?? []).find(
        (row: Json) => row.hold && row.moduleId === OFFICE_DAY,
      );
      if (held?.reasonKey === MEETING_HOLD) {
        const meeting = await ask("GET", "/api/meeting").catch(() => null);
        if (meeting?.id)
          await ask(
            "POST",
            `/api/meeting/adjourn?${new URLSearchParams({ meetingId: String(meeting.id) })}`,
          ).catch(() => null);
      }
      const resumed = await ask(
        "POST",
        `/api/resume?${new URLSearchParams({ kind: "stop", pauseId: String(packet.pauseId ?? "") })}`,
      ).catch(() => null);
      if (!resumed) break;
      body = resumed;
    }
  };
  /** A stop still holding the clock that the road cannot play (a desk, a floor vote), by its reason. */
  const heldOpen = (): string | undefined => {
    const open = world.player?.packet as Json | undefined;
    if (open?.kind !== "stop") return undefined;
    return (open.stop?.modules ?? []).find((row: Json) => row.hold)
      ?.reasonKey as string | undefined;
  };
  for (let day = 0; day < days; day += 1) {
    const next = await ask("POST", "/api/advance?mode=day").catch(() => null);
    if (!next) break;
    await drive(next);
    await toasts();
    await talkAround();
  }

  /** The road from the opening to the first race's night (`--road`). */
  const playRoad = async (): Promise<RoadRecord> => {
    const steps: RoadRecord["steps"] = [];
    const reach = (step: string) => steps.push({ step, date: date() });
    const racesNow = async () =>
      ((await ask("GET", "/api/government/local-races"))?.races ??
        []) as Json[];
    const race = (await racesNow())
      .filter((row) => row.mayAnnounce || row.playerMayFile)
      .sort((a, b) =>
        String(a.electionDate).localeCompare(String(b.electionDate)),
      )[0];
    if (!race) return { steps };
    const out: RoadRecord = {
      steps,
      race: {
        contestId: race.contestId,
        title: race.title,
        electionDate: race.electionDate,
        filingOpens: race.filingOpens,
        filingDeadline: race.filingDeadline,
        filedWith: race.filedWith,
      },
    };
    reach("race");
    const filed = async () =>
      (await racesNow()).some(
        (row) =>
          row.contestId === race.contestId &&
          ((row.filers ?? []) as Json[]).some(
            (filer) => filer.personId === me && !filer.announced,
          ),
      );
    /**
     * A night of returns for the player's race before its own (a primary):
     * its result is played and the night marked watched, as the screen does,
     * so the next night the route gives is the next one.
     */
    const watchEarlierNight = async () => {
      const night = await ask(
        "GET",
        `/api/election-night?${new URLSearchParams({ id: me })}`,
      ).catch(() => null);
      if (!night || night.contestId === race.contestId) return;
      reach("primary-night");
      (out.nights ??= []).push(night);
      if (night.resultMomentId) await playStory(String(night.resultMomentId));
      await ask(
        "POST",
        `/api/election-night/watched?${new URLSearchParams({ id: me, contestId: String(night.contestId) })}`,
      ).catch(() => null);
    };
    /** Runs the calendar to a date, playing every stop and scene on the way. */
    /** The player's own filing for the race, once filed. */
    const myFiling = async (): Promise<string | undefined> =>
      (
        ((await racesNow()).find((row) => row.contestId === race.contestId)
          ?.filers ?? []) as Json[]
      ).find((filer) => filer.personId === me && !filer.announced)?.filingId;
    const runTo = async (
      target: string,
      nights = false,
      canvassUntil?: string,
    ) => {
      for (let jump = 0; jump < MOST_JUMPS && date() < target; jump += 1) {
        // While the petition can still be filled, the road goes out on doors
        // once a week, as a player gathers names (owner, Nov 14: a doors
        // outing is how signatures come in).
        const canvassing = !!canvassUntil && date() < canvassUntil;
        if (canvassing) {
          const filingId = await myFiling();
          if (filingId)
            await ask(
              "POST",
              `/api/campaign/day?${new URLSearchParams({ filingId, kind: "canvass" })}`,
            ).catch(() => null);
        }
        // A stop left open (by the counter, a night or a scene's reply) is
        // played first: the clock moves only from a choice or a finished day.
        const open = world.player?.packet as Json | undefined;
        if (open?.kind === "stop") await drive({ packet: open });
        const held = heldOpen();
        if (held) {
          reach(`held: ${held}`);
          return false;
        }
        // Toward the election the road goes a month at a time: the night
        // route answers for the newest election only, so a primary's night
        // is read before the general's day hides it.
        const step = [
          target,
          ...(nights ? [addDays(makeIsoDate(date()), NIGHTS_EVERY_DAYS)] : []),
          ...(canvassing
            ? [addDays(makeIsoDate(date()), CANVASS_EVERY_DAYS)]
            : []),
        ].sort()[0]!;
        let refused = "";
        const body = await ask(
          "POST",
          `/api/advance?${new URLSearchParams({ mode: "calendar", date: step })}`,
        )
          .catch(() => ask("POST", "/api/advance?mode=day"))
          .catch((error: unknown) => {
            refused = String(error).slice(0, ERROR_WORDS);
            return null;
          });
        // The clock refused to move (a choice or a stop the road cannot
        // answer): the life ends here, saved, with the refusal named.
        if (refused) {
          reach(`stuck: ${refused}`);
          return false;
        }
        if (body) await drive(body);
        await toasts();
        if (nights) await watchEarlierNight();
      }
      return true;
    };
    if (!(await runTo(String(race.filingOpens ?? date())))) return out;
    // The day filing opens is played through before the counter, so the
    // asks to run that day writes come first.
    if (!(await runTo(addDays(makeIsoDate(date()), DAY_AFTER_OPENING))))
      return out;
    if (!(await filed())) {
      reach("counter");
      const filedWith = String(race.filedWith ?? "");
      const openCounter = () =>
        ask("POST", `/api/filing/open?${new URLSearchParams({ filedWith })}`);
      let view = await openCounter().catch(() => null);
      for (let wait = 0; view?.waiting && wait < MOST_STOPS; wait += 1) {
        await drive({ packet: view.packet });
        view = await openCounter().catch(() => null);
      }
      const counter: Json = { said: [], offered: [] };
      const screens: ComposedScreen[] = [];
      // Each screen of the counter's talk and the choice taken, for the page.
      const steps: { lines: Json[]; choices: Json[]; picked: number }[] = [];
      let visit = (view?.visit ?? view) as Json | null;
      let shown = 0;
      const record = () => {
        const lines = ((visit?.lines ?? []) as Json[]).slice(shown);
        shown = (visit?.lines ?? []).length;
        const choices = (visit?.choices ?? []) as Json[];
        steps.push({ lines, choices, picked: -1 });
        counter.said.push(...lines.map((line) => String(line.text)));
        counter.offered.push(choices.map((choice) => String(choice.text)));
        screens.push({
          lines: lines.map((line) =>
            composedLine(String(line.text), line.speakerId ?? undefined),
          ),
          offered: choices.map((choice) => String(choice.text)),
        });
        return choices;
      };
      for (let turn = 0; visit && turn < MOST_REPLIES * 2; turn += 1) {
        const choices = record();
        const choice =
          choices.find(
            (row) =>
              row.action?.kind === "pick" &&
              row.action.contestId === race.contestId,
          ) ??
          choices.find((row) => row.action?.kind === "file") ??
          choices.find((row) => row.action?.kind === "say");
        if (!choice) break;
        steps.at(-1)!.picked = choices.indexOf(choice);
        const filing = choice.action?.kind === "file";
        visit = await ask(
          "POST",
          `/api/filing/choose?${new URLSearchParams({ key: String(choice.key) })}`,
        ).catch(() => null);
        if (filing) {
          record();
          break;
        }
      }
      await ask("POST", "/api/filing/leave").catch(() => null);
      // The counter as a scene for the page: the path played, each choice
      // offered a branch, the ones not taken ending there (the clerk's talk
      // is a visit, not a composed tree; Story Home, Dec 2: its lines never
      // reached the export).
      const spoken = steps.filter((step) => step.lines.length);
      if (spoken.length) {
        // The visit ends at the last screen, filed; a choice not taken ends there.
        let tree: Json | null = null;
        const notTaken = (): Json => ({
          lines: [],
          replies: [],
          end: { outcome: "not-taken" },
        });
        for (const step of [...spoken].reverse())
          tree = {
            ...(tree ? {} : { end: { outcome: "filed" } }),
            lines: step.lines.map((line) => ({
              text: String(line.text),
              role: line.speakerId === me ? "asked" : "asker",
              speakerId: line.speakerId ?? null,
              parts: line.parts ?? (line.key ? [line.key] : []),
            })),
            replies: step.choices.map((choice, at) => ({
              line: { text: String(choice.text), move: "say", role: "asked" },
              next: at === step.picked && tree ? tree : notTaken(),
            })),
          };
        const clerkIds = [
          ...new Set(
            spoken
              .flatMap((step) => step.lines.map((line) => line.speakerId))
              .filter((id) => id && id !== me)
              .map(String),
          ),
        ];
        scenes.push({
          momentId: `filing-counter:${date()}`,
          typeKey: "filing-counter",
          purpose: "filing-counter",
          date: date(),
          path: spoken.map((step) => step.picked),
          lines: spoken.flatMap((step) => step.lines),
          record: null,
          tree,
          ...(clerkIds[0] ? { askerId: clerkIds[0] } : {}),
          opening: [],
          narration: [],
          stage: {
            cast: clerkIds.map((id) => ({
              id,
              role: roleWord(core, me, id) ?? null,
              bust: faceOf(core, id, "")?.bust ?? null,
            })),
          },
        });
      }
      if (screens.some((screen) => screen.lines.length))
        texts.push({
          id: `scene:${date()}:${texts.length}`,
          kind: "scene",
          date: date(),
          minuteOfDay: minute(),
          listenerId: me,
          presentIds: [me],
          screens,
        });
      if (!(await filed())) {
        counter.filedBy = "file route";
        await ask(
          "POST",
          `/api/file?${new URLSearchParams({ contestId: String(race.contestId) })}`,
        ).catch((error) => (counter.fileError = String(error).slice(0, 300)));
      }
      out.counter = counter;
    }
    out.wayIn = askedBy ?? "counter";
    if (await filed()) reach("filed");
    // The player's own speech, built from the parts offered at each stage
    // (one per turn, as replies are picked) and given once after filing.
    const speechFiling = await myFiling();
    if (speechFiling) {
      let view = await ask("POST", "/api/campaign/speech/begin").catch(
        () => null,
      );
      const stages: Json[] = [];
      for (
        let turn = 0;
        view && !view.done && turn < MOST_SPEECH_STAGES;
        turn += 1
      ) {
        const choices = (view.choices ?? []) as Json[];
        if (!choices.length) break;
        const pick = choices[turn % choices.length]!;
        stages.push({
          stage: pick.stage,
          offered: choices.map((row) => ({ key: row.key, text: row.text })),
          picked: pick.key,
        });
        view = await ask(
          "POST",
          `/api/campaign/speech/pick?${new URLSearchParams({ key: String(pick.key) })}`,
        ).catch(() => null);
      }
      if (view?.done) {
        const given = await ask(
          "POST",
          `/api/campaign/speech/give?${new URLSearchParams({ filingId: speechFiling, venue: "" })}`,
        ).catch(() => null);
        const parts = ((view.picked ?? []) as Json[]).map((row) =>
          String(row.text),
        );
        addSpeech("speech", `player-speech:${date()}`, me, parts, [me]);
        speechBuilds.push({
          date: date(),
          stages,
          text: given?.text ?? parts.join(" "),
        });
      }
    }
    if (
      !(await runTo(
        String(race.electionDate),
        true,
        String(race.filingDeadline ?? ""),
      ))
    )
      return out;
    reach("election-day");
    // Out after a primary, or withdrawn: no night of this race is the player's.
    if (!(await filed())) {
      reach("off the ballot");
      return out;
    }
    for (let day = 0; day < NIGHT_DAYS; day += 1) {
      const night = await ask(
        "GET",
        `/api/election-night?${new URLSearchParams({ id: me })}`,
      ).catch(() => null);
      if (night) {
        out.night = night;
        reach("election-night");
        if (night.resultMomentId) await playStory(String(night.resultMomentId));
        break;
      }
      // A scene staged for the morning (a rival's word on election day) is
      // played before the day goes on, as before every jump.
      const open = world.player?.packet as Json | undefined;
      if (open?.kind === "stop") await drive({ packet: open });
      const next = await ask("POST", "/api/advance?mode=day").catch(
        (error: unknown) => {
          reach(`stuck: ${String(error).slice(0, ERROR_WORDS)}`);
          return null;
        },
      );
      if (!next) break;
      await drive(next);
    }
    return out;
  };
  const road = options.road ? await playRoad() : undefined;
  // Every scene kind dev mode can force that the life never met, forced
  // through the game's own control one at a time and played, marked forced
  // (CTO, Dec 2: every kind that can fire, for the owner's Scene Player).
  const forced: string[] = [];
  if (options.force) {
    const listed = await ask("GET", "/api/dev/scene-trace/types").catch(
      () => null,
    );
    const met = new Set(scenes.map((scene) => scene.typeKey));
    const unmet = ((listed?.types ?? []) as Json[]).filter(
      (type) => type.forceable && type.purpose && !met.has(type.key),
    );
    // Each life starts at its own place in the list, so three lives cover
    // different kinds when the pass runs out of time.
    const start = unmet.length
      ? Number.parseInt(stableHash(draw.seed).slice(0, 8), 16) % unmet.length
      : 0;
    const rotated = [...unmet.slice(start), ...unmet.slice(0, start)];
    // The kinds the owner's page asked for first (CTO, Dec 2: election
    // night's other scenes, the clerk's counter, family filing, the mentor,
    // the concession call), then the rest from this life's place.
    const first = (type: Json) =>
      FORCE_FIRST.includes(String(type.key)) ? 0 : 1;
    const only = (process.env.FORCE_KINDS ?? "").split(",").filter(Boolean);
    const toForce = [...rotated]
      .sort((a, b) => first(a) - first(b))
      // `FORCE_KINDS=a,b` forces only those (a check of the pass itself).
      .filter((type) => !only.length || only.includes(String(type.key)));
    const until = Date.now() + FORCE_MINUTES * 60_000;
    for (const [at, type] of toForce.entries()) {
      if (Date.now() > until) {
        forced.push(
          `time: ${toForce.length - at} kinds not reached in ${FORCE_MINUTES} minutes`,
        );
        break;
      }
      // One line a kind, so a long force pass shows how far it has come.
      process.stderr.write(
        `force ${at + 1}/${toForce.length} ${type.key} ${new Date().toISOString().slice(11, 19)}\n`,
      );
      const before = scenes.length;
      const caused = await ask("POST", "/api/dev/scene-trace/force", {
        typeKey: type.key,
      }).catch((error: unknown) => {
        // Why dev mode refused, so a refused kind says its cause.
        forced.push(
          `${type.key}: refused (${String(error).slice(0, ERROR_WORDS)})`,
        );
        return null;
      });
      if (!caused) continue;
      process.stderr.write(
        `forced ${type.key}: staged ${caused.staged} recipe ${caused.recipe ?? "-"} ${caused.reason ?? ""}\n`,
      );
      const open = world.player?.packet as Json | undefined;
      if (open?.kind === "stop") await drive({ packet: open });
      const next = await ask("POST", "/api/advance?mode=day").catch(() => null);
      if (next) await drive(next);
      // Only a scene of the forced type is the forced one; anything else the
      // day played is the road's own (R4, #11349: a forced filing printed the
      // filing and manager-offer scenes, not family-filing).
      const own = scenes
        .slice(before)
        .filter((scene) => scene.typeKey === type.key);
      for (const scene of own) (scene as { forced?: string }).forced = type.key;
      const others = scenes
        .slice(before)
        .filter((scene) => scene.typeKey !== type.key)
        .map((scene) => scene.typeKey);
      forced.push(
        `${type.key}: ${own.length} played${others.length ? `; also ${others.join(", ")}` : ""}`,
      );
    }
  }
  // A governor's or mayor's address the window did not reach: composed from
  // this world's records through the one function that records it, a proof.
  for (const level of ["state", "town"] as const) {
    const kind = level === "state" ? "speech:governor" : "speech:mayor";
    if (texts.some((text) => text.kind === kind)) continue;
    const story = recordLocalAddress(core, level);
    if (story)
      addSpeech(
        level === "state" ? "governor.address" : "mayor.address",
        story.id,
        story.speakerId,
        story.parts,
        [me],
        true,
      );
  }
  const roles = new Map(
    officeholders(core).map((row) => [row.personId, row.title]),
  );
  const people: NamedPerson[] = [...core.people.values()]
    .filter((person) => person.givenName && person.familyName)
    .map((person) => ({
      id: person.id,
      full: `${person.givenName} ${person.familyName}`,
      given: person.givenName,
      pronoun: pronounFor(person.looks?.gender),
      ...(roles.has(person.id) ? { role: roles.get(person.id)! } : {}),
    }));
  return {
    draw,
    speechBuilds,
    ...(options.force ? { forced } : {}),
    player: {
      name: `${player.givenName} ${player.familyName}`,
      birthDate: String(player.birthDate),
    },
    scenes,
    ...(road ? { road } : {}),
    place: String(life.placeName),
    seed: draw.seed,
    playerId: me,
    householdIds,
    people,
    stateNames: states.map((row) => row.name),
    townName: town,
    // The world's election calendar, for a line that names when a vote is.
    electionDates: racesOf(coreAPI(core)).map((row) => row.date),
    texts,
  };
}

interface RuleTotal {
  read: number;
  breaks: number;
  examples: {
    place: string;
    seed: string;
    kind: string;
    why: string;
    text: string;
  }[];
}

interface BaselineRun {
  readonly days: number;
  readonly draws: readonly Draw[];
  readonly rules: Readonly<
    Record<string, { read: number; breaks: number; per100: number }>
  >;
}

export interface BaselineFile extends BaselineRun {
  readonly about: string;
  /** The same counts over lives played on to their first race's night (`--road`), kept apart. */
  readonly road?: BaselineRun;
}

/**
 * A saved life with each scene's stakes read again from its purpose by
 * today's table (purpose-arcs.json beats.stakes), so a life played on a tree
 * without one is judged by the same measure.
 */
function withStakes(life: PlayedLife): PlayedLife {
  return {
    ...life,
    texts: life.texts.map((text) =>
      text.scene
        ? {
            ...text,
            scene: { ...text.scene, stakes: beatsAllowed(text.scene.purpose) },
          }
        : text,
    ),
  };
}

/** The across-lives frame count's row in the table and the baseline. */
const FRAME_RULE = "frame-repeated-across-lives";

/** Every life's scenes, talks, speeches, news and Journal in the order met, for a reader. */
function printLives(lives: readonly PlayedLife[]): string {
  const out: string[] = [];
  for (const life of lives) {
    const name = new Map(life.people.map((row) => [row.id, row.full]));
    out.push(`# ${life.place}, seed ${life.seed}`);
    if (life.road)
      out.push(
        `Road: ${String(life.road.race?.title ?? "no race")}; way in ${life.road.wayIn ?? "none"}; ${life.road.steps.map((row) => `${row.step} ${row.date}`).join(", ")}`,
      );
    for (const text of life.texts) {
      const shape = text.scene
        ? ` (${text.scene.typeKey}, ${text.scene.purpose}, stakes ${text.scene.stakes}, fewest replies ${text.scene.fewestReplies}, played ${text.scene.playedReplies})`
        : "";
      out.push("", `## ${text.date} ${text.kind}${shape}`);
      for (const screen of text.screens) {
        for (const line of screen.lines) {
          const who =
            line.speakerId === life.playerId
              ? "You"
              : line.speakerId
                ? (name.get(line.speakerId) ?? "Someone")
                : "";
          out.push(who ? `- **${who}:** ${line.text}` : `- ${line.text}`);
          const loose = sentenceConnects(
            { ...text, screens: [{ lines: [line], offered: [] }] },
            life,
          );
          if (loose.length)
            out.push(
              `  - (does not connect: ${loose.map((row) => row.quote).join(" / ")})`,
            );
        }
        if (screen.offered.length)
          out.push(
            `  - offered: ${screen.offered.map((reply) => `"${reply}"`).join(" | ")}`,
          );
      }
    }
    out.push("");
  }
  return `${out.join("\n")}\n`;
}

const rate = (row: { read: number; breaks: number }) =>
  row.read ? Math.round((row.breaks / row.read) * PER * 10) / 10 : 0;

function args(argv: readonly string[]) {
  const seeds: string[] = [];
  let draws = 0;
  let days: number | undefined;
  let report: string | undefined;
  let placeKey: string | undefined;
  let write = false;
  let check = false;
  let road = false;
  let force = false;
  const yesTo: string[] = [];
  let save: string | undefined;
  let from: string | undefined;
  let print: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = () => argv[++i] ?? "";
    if (flag === "--seed") seeds.push(next());
    else if (flag === "--draws") draws = Number(next());
    else if (flag === "--days") days = Number(next());
    else if (flag === "--report") report = next();
    else if (flag === "--place-key") placeKey = next();
    else if (flag === "--write-baseline") write = true;
    else if (flag === "--check") check = true;
    else if (flag === "--road") road = true;
    else if (flag === "--force") force = true;
    else if (flag === "--yes-to") yesTo.push(next());
    else if (flag === "--save") save = next();
    else if (flag === "--from") from = next();
    else if (flag === "--print") print = next();
  }
  return {
    seeds,
    draws,
    days,
    report,
    placeKey,
    write,
    check,
    road,
    force,
    yesTo,
    save,
    from,
    print,
  };
}

async function main() {
  const options = args(process.argv.slice(2));
  const rules = (
    JSON.parse(
      readFileSync(path.join(ROOT, "data/english/line-rules.json"), "utf8"),
    ) as { rules: ComposedRuleRow[] }
  ).rules.filter((rule) => rule.test.kind === "composed");
  const file = existsSync(BASELINE)
    ? (JSON.parse(readFileSync(BASELINE, "utf8")) as BaselineFile)
    : undefined;
  const committed = options.check
    ? options.road
      ? file?.road
      : file
    : undefined;
  const saved = new Map<string, PlayedLife>();
  for (const dir of [options.from, options.save])
    if (dir && existsSync(dir))
      for (const name of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
        const life = JSON.parse(
          readFileSync(path.join(dir, name), "utf8"),
        ) as PlayedLife;
        if (life.draw) saved.set(life.draw.seed, withStakes(life));
      }
  const draws: Draw[] = committed
    ? [...committed.draws]
    : options.from
      ? [...saved.values()].map((life) => life.draw)
      : [
          ...options.seeds.map((seed, at) =>
            drawFor(seed, at === 0 ? options.placeKey : undefined),
          ),
          ...Array.from({ length: options.draws }, () => drawFor(randomUUID())),
        ];
  if (!draws.length) draws.push(drawFor(randomUUID()));
  const days =
    committed?.days ??
    options.days ??
    (options.road ? ROAD_DAYS : DEFAULT_DAYS);
  const totals = new Map<string, RuleTotal>(
    rules.map((rule) => [rule.id, { read: 0, breaks: 0, examples: [] }]),
  );
  const out: string[] = [];
  const say = (line: string) => {
    out.push(line);
    process.stdout.write(`${line}\n`);
  };
  const kinds = new Map<string, number>();
  const lives: PlayedLife[] = [];
  for (const draw of draws) {
    const started = Date.now();
    const sample =
      saved.get(draw.seed) ??
      (await playLife(draw, days, {
        road: options.road,
        force: options.force,
        yesTo: options.yesTo,
      }));
    if (options.save && !saved.has(draw.seed)) {
      mkdirSync(options.save, { recursive: true });
      writeFileSync(
        path.join(options.save, `${draw.seed}.json`),
        JSON.stringify(sample),
      );
    }
    for (const text of sample.texts)
      kinds.set(text.kind, (kinds.get(text.kind) ?? 0) + 1);
    say(
      `${sample.place}, seed ${draw.seed} (place key ${draw.placeKey}): ${sample.texts.length} texts in ${days} days, ${Math.round((Date.now() - started) / 1000)} s`,
    );
    lives.push(sample);
    if (sample.road)
      say(
        `  road: ${String(sample.road.race?.title ?? "no race the player may run in")}; way in ${sample.road.wayIn ?? "none"}; ${sample.road.steps.map((row) => `${row.step} ${row.date}`).join(", ")}; ${sample.scenes.length} scenes`,
      );
    const textOf = new Map(sample.texts.map((text) => [text.id, text]));
    for (const count of runComposedRules(rules, sample)) {
      const total = totals.get(count.rule)!;
      total.read += count.read;
      total.breaks += count.breaks.length;
      for (const found of count.breaks as ComposedBreak[])
        if (total.examples.length < 3)
          total.examples.push({
            place: sample.place,
            seed: draw.seed,
            kind: textOf.get(found.textId)!.kind,
            why: found.why,
            text: found.quote,
          });
    }
    if (options.report)
      writeFileSync(
        `${options.report}.${draws.indexOf(draw)}.json`,
        JSON.stringify(sample, null, 1),
      );
  }
  // A frame repeated across lives (the sameness gate's frameOf), counted over
  // every sentence said in a scene or talk, once per life.
  const parameter = (key: string) =>
    (
      COMPOSED_CHECKS_DATA.parameters as unknown as Record<
        string,
        { value: number }
      >
    )[key]!.value;
  const livesOf = new Map<string, { lives: Set<string>; said: string }>();
  for (const life of lives)
    for (const text of life.texts)
      if (/^(scene|talk:)/.test(text.kind))
        for (const screen of text.screens)
          for (const said of [
            ...screen.lines.flatMap((line) => line.sentences),
            ...screen.offered,
          ]) {
            const frame = frameOf(said);
            if (frame.split(" ").length < parameter("echoLeastWords")) continue;
            const row = livesOf.get(frame) ?? { lives: new Set(), said };
            row.lives.add(life.seed);
            livesOf.set(frame, row);
          }
  const least = Math.max(
    parameter("frameLeastLives"),
    Math.ceil(lives.length * parameter("frameLivesShare")),
  );
  const repeated = [...livesOf].filter(([, row]) => row.lives.size >= least);
  if (options.road && lives.length >= parameter("frameLeastLives"))
    totals.set(FRAME_RULE, {
      read: livesOf.size,
      breaks: repeated.length,
      examples: repeated.slice(0, 3).map(([frame, row]) => ({
        place: `${row.lives.size} of ${lives.length} lives`,
        seed: "",
        kind: "frame",
        why: frame,
        text: row.said,
      })),
    });
  if (options.print) writeFileSync(options.print, printLives(lives));
  say("");
  say(
    `Texts by kind: ${[...kinds].map(([kind, n]) => `${kind} ${n}`).join(", ")}`,
  );
  say("");
  say("| rule | texts read | breaks | per 100 | example |");
  say("| --- | --- | --- | --- | --- |");
  for (const [rule, total] of totals) {
    const first = total.examples[0];
    say(
      `| ${rule} | ${total.read} | ${total.breaks} | ${rate(total)} | ${first ? `${first.place}, seed ${first.seed.slice(0, 8)}, ${first.kind}: ${first.why}: "${first.text.replace(/\|/g, "/").slice(0, 160)}"` : ""} |`,
    );
  }
  say("");
  for (const [rule, total] of totals) {
    say(`## ${rule}: ${total.breaks} breaks in ${total.read} texts`);
    for (const example of total.examples)
      say(
        `- ${example.place}, seed ${example.seed}, ${example.kind}: ${example.why}: "${example.text}"`,
      );
  }
  if (options.report) writeFileSync(options.report, out.join("\n"));
  const fresh = Object.fromEntries(
    [...totals].map(([rule, total]) => [
      rule,
      { read: total.read, breaks: total.breaks, per100: rate(total) },
    ]),
  );
  if (options.write) {
    const run: BaselineRun = { days, draws, rules: fresh };
    const written: BaselineFile = options.road
      ? { ...file!, road: run }
      : {
          about:
            "For each composed rule (data/english/line-rules.json, test kind composed): texts read, breaks and breaks per 100 texts over new lives played on these draws (npm run words:composed). A rule's rate may only fall: npm run words:composed -- --check replays these draws and fails when one rose. Write it again with --write-baseline on the same draws after a change that lowers a count, and quote the before and after in the pull request. `road` holds the same over lives played on to their first race's night (--road), apart from the rest.",
          ...run,
          ...(file?.road ? { road: file.road } : {}),
        };
    writeFileSync(BASELINE, `${JSON.stringify(written, null, 2)}\n`);
    say(`Wrote ${path.relative(ROOT, BASELINE)}`);
  }
  if (committed) {
    const where = draws.map((d) => `${d.place} ${d.seed}`).join("; ");
    const failures = baselineFailures(committed.rules, fresh);
    for (const failure of failures) say(`${failure} (draws ${where})`);
    if (failures.length) process.exitCode = 1;
    else say("No composed rule's count rose.");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

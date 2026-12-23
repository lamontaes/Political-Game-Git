/**
 * Whether a talk says anything the world does not hold. It lists every claim in
 * a composed talk, on every branch the player could take, and looks each one up
 * in that world. It only reports: play never imports it, so it cannot hide a
 * scene or change a line.
 *
 * No program can tell from the words alone what a sentence claims, so each line
 * is read once by a person, in `data/english/talk-claims.json`: split into
 * pieces, where a piece that states something names the record it rests on. A
 * line nobody has read fails, and so does a reading that no longer matches the
 * line's words. A talk is checked on the day it plays.
 *
 *   node --import tsx scripts/words/talk-claims.ts --seed <word>
 *     [--days 60] [--as resident|official] [--only <scene kind>]
 *
 * It plays a place drawn from all 56 by the seed and exits 1 if any talk in it
 * claims something it cannot stand on.
 */
import { pathToFileURL } from "node:url";
import readingsFile from "../../data/english/talk-claims.json" with { type: "json" };
import {
  leaveHoldsToCharacter,
  ordersDecide,
  ordersView,
} from "../../src/bench/office";
import { BenchPlayer } from "../../src/bench/player";
import { buildBenchWorld } from "../../src/bench/world";
import { BUSINESS_MODULE_ID } from "../../src/core2/business-module-id";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { gameStartDate } from "../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { memberKey } from "../../src/core2/modules/legislature";
import { townSeats } from "../../src/core2/modules/offices";
import {
  PARTIES_MODULE_ID,
  partyMemberIds,
} from "../../src/core2/modules/parties";
import { placeNameSaid } from "../../src/core2/place-lookup";
import { recordOf } from "../../src/core2/past-history";
import { coreAPI } from "../../src/core2/state";
import type { CoreState, PersonId } from "../../src/core2/types";
import { lastLayoff } from "../../src/director/constituent-help-facts";
import { partySaid } from "../../src/director/meeting-facts";
import {
  purposeScene,
  type PurposeScene,
} from "../../src/director/purpose-scene";
import type {
  SceneTalkLine,
  TreeNode,
  TreeReply,
} from "../../src/director/scene-talk";
import { spokenDate } from "../../src/director/words";
import { lineByKey } from "../../src/english/line-register";
import { drawPlace } from "../core2-year/place";

/** Who a claim is about, seen from the line that makes it. */
type Who = "speaker" | "listener";

export type RestsOn =
  /** A fact the scene was staged from, by its key, with its records. */
  | { fact: string }
  /** A field of the record the scene came from: `is` a person here or a value, or a day still `ahead`. */
  | { cause: string; is?: string; ahead?: boolean }
  /** Something of this kind on record for the person. */
  | { event: string; who?: Who }
  /** A line said earlier on the same path, by the start of its key ("state-request"), or any of several. */
  | { said: string | readonly string[] }
  /** What the world holds of the person today (WORLD). */
  | { world: string; who?: Who };

/** Why a piece needs no record. */
export const CLAIMS_NOTHING = [
  "question",
  "ask",
  "feeling",
  "opinion",
  "courtesy",
  "refusal",
  "rule",
] as const;

/**
 * The kinds of small detail a line may add to a record: things the game does
 * not keep. Anything else (an application, a debt, a relative, a job) is the
 * game's own to know, so a line that says one names its record.
 */
export const DETAILS = ["manner", "object", "thought", "small-talk"] as const;

export interface Piece {
  readonly words: string;
  readonly restsOn?: RestsOn;
  /** A small detail: the record it is a detail of, and its kind (DETAILS). */
  readonly detailOf?: RestsOn;
  readonly kind?: string;
  /** Something promised: what in the game keeps it (KEEPS). */
  readonly promise?: string;
  readonly claimsNothing?: string;
}
export type Readings = Readonly<Record<string, readonly Piece[]>>;
export const READINGS = readingsFile.lines as Readings;
/** The scene facts a reader has marked as being about the person speaking, and what each says of them. */
export const ABOUT_SPEAKER: Readonly<Record<string, string>> =
  readingsFile.aboutSpeaker;

export type ClaimScene = Pick<
  PurposeScene,
  "askerId" | "askedId" | "cause" | "facts" | "talk"
>;

export interface Claim {
  readonly line: string;
  readonly text: string;
  readonly words: string;
  /** The records it rests on; none when it fails. */
  readonly recordIds: readonly string[];
  /** Why it fails; absent when the world holds it. */
  readonly fails?: string;
  /** Why its reader says it claims nothing: nobody but the reader has checked. */
  readonly cleared?: string;
}

interface Spot {
  readonly core: CoreState;
  readonly scene: ClaimScene;
  readonly speaker: PersonId;
  readonly listener: PersonId;
}

const alive = (core: CoreState, id: string | undefined) =>
  !!core.people.get(id as PersonId)?.alive;

const housemates = (core: CoreState, id: PersonId) =>
  (
    core.households.get(core.people.get(id)?.householdId ?? "")?.memberIds ?? []
  ).filter((other) => other !== id && alive(core, other));

/** The records that say so, or the words of the record that says otherwise. */
type Answer = readonly string[] | string;

/**
 * A layoff is somebody else's decision. A row that says a person was laid off
 * is no proof where another says they made the decision, or owned the business.
 */
function laidOff({ core, scene }: Spot, about: PersonId): Answer {
  const row = lastLayoff(core, about, scene.cause.date) as {
    id: string;
    organizationId: string;
    decidedBy?: string;
    date: string;
  } | null;
  if (!row) return [];
  if (row.decidedBy === about)
    return `${row.id} says they were laid off, and that they decided it`;
  const business = coreAPI(core).moduleState(BUSINESS_MODULE_ID);
  const owner = business.table("owners").get(row.organizationId) as
    { ownerId?: string; since?: string } | undefined;
  if (owner?.ownerId === about && (owner.since ?? "") <= row.date)
    return `${row.id} says they were laid off, and they own ${row.organizationId}`;
  const handed = (
    business.table("successions").rows() as unknown as {
      id: string;
      organizationId: string;
      fromId: string;
      date: string;
    }[]
  ).find(
    (each) =>
      each.fromId === about &&
      each.organizationId === row.organizationId &&
      each.date >= row.date,
  );
  return handed
    ? `${row.id} says they were laid off, and ${handed.id} says they owned it`
    : [row.id];
}

/** What the world can be asked about a person: the records that say so, or none. */
const WORLD: Readonly<Record<string, (spot: Spot, about: PersonId) => Answer>> =
  {
    "lives-with-somebody": ({ core }, about) => housemates(core, about),
    "lives-alone": ({ core }, about) => {
      const home = core.people.get(about)?.householdId;
      return home &&
        core.households.has(home) &&
        !housemates(core, about).length
        ? [home]
        : [];
    },
    "was-laid-off": laidOff,
    /** The person chairs the party the scene's record names, today. */
    "chairs-the-party": ({ core, scene }, about) => {
      const party = coreAPI(core)
        .moduleState(PARTIES_MODULE_ID)
        .table("parties")
        .get(scene.cause.facts.partyId ?? "") as unknown as
        { leaderId?: string } | undefined;
      return party?.leaderId === about ? [scene.cause.id] : [];
    },
    /** More than one living member of that party is in the player's town. */
    "party-has-people-here": ({ core, scene }) => {
      const town = core.people.get(scene.askedId)?.placeId;
      const here = partyMemberIds(
        coreAPI(core),
        scene.cause.facts.partyId ?? "",
      ).filter(
        (id) =>
          alive(core, id) && core.people.get(id as PersonId)?.placeId === town,
      );
      return here.length > 1 ? here : [];
    },
  };

/** What keeps a promise a line makes, and only that: a record that happens to exist keeps nothing. */
const KEEPS: typeof WORLD = {
  /** The parties engine holds the invitation: it keeps the answer, and does not ask twice. */
  "invitation-is-kept": ({ core, scene }) => {
    const id = scene.cause.facts.inviteId ?? "";
    return coreAPI(core)
      .moduleState(PARTIES_MODULE_ID)
      .table("playerAttends")
      .get(id)
      ? [scene.cause.id]
      : [];
  },
};

/** Whether the world holds a record by this id. */
const held = (core: CoreState, id: string) =>
  !!id &&
  (core.people.has(id as PersonId) ||
    core.husks.has(id as PersonId) ||
    core.households.has(id) ||
    core.organizations.has(id) ||
    core.relationships.has(id) ||
    !!recordOf(core, id));

const givenName = (core: CoreState, id: PersonId) =>
  core.people.get(id)?.givenName ?? "";

/**
 * What a line's blank should say today, worked out again from the world and
 * not from the scene. A blank that is not here cannot be checked, and fails.
 */
const SLOTS: Readonly<
  Record<string, (spot: Spot) => (said: string) => boolean>
> = {
  name:
    ({ core, scene }) =>
    (said) =>
      said.startsWith(givenName(core, scene.askerId)),
  first:
    ({ core, scene }) =>
    (said) =>
      said === givenName(core, scene.askedId),
  party:
    ({ scene }) =>
    (said) =>
      said === partySaid(scene.cause.facts.party ?? ""),
  day:
    ({ core, scene }) =>
    (said) =>
      said === spokenDate(scene.cause.facts.meetingDate ?? "", core.date),
  place:
    ({ core, scene }) =>
    (said) => {
      const town = core.people.get(scene.askedId)?.placeId;
      return !!town && !!placeNameSaid(town as never)?.includes(said);
    },
};

/** The record each blank stands on: who or what it names, or the scene's own cause. */
const SLOT_RECORDS: Readonly<
  Record<string, (scene: ClaimScene) => readonly (string | undefined)[]>
> = {
  name: (scene) => [scene.askerId],
  first: (scene) => [scene.askedId],
  party: (scene) => [scene.cause.id, scene.cause.facts.partyId],
  day: (scene) => [scene.cause.id, scene.cause.facts.inviteId],
};

/** A blank's fact: on record, and saying what the world says. */
function slotRecords(spot: Spot, key: string): Answer {
  const found = factRecords(spot, key);
  if (typeof found === "string") return found;
  const right = SLOTS[key];
  if (!right) return `nothing checks that {${key}} is right yet`;
  const own = SLOT_RECORDS[key]?.(spot.scene);
  if (own && !found.some((id) => own.includes(id)))
    return `{${key}} stands on ${found.join(", ")}, which is not what it names`;
  const said = spot.scene.facts.find((row) => row.key === key)!.text;
  return right(spot)(said)
    ? found
    : `{${key}} says "${said}", and the world says otherwise`;
}

/** The records a scene's fact stands on, or why it stands on nothing. */
function factRecords(spot: Spot, key: string): Answer {
  const fact = spot.scene.facts.find((row) => row.key === key);
  if (!fact) return `the scene has no fact "${key}"`;
  if (!fact.recordIds.length) return `the fact "${key}" names no record`;
  // A place's own id is its town's, which is no person's record.
  const places = new Set(
    [spot.speaker, spot.listener].map(
      (id) => spot.core.people.get(id)?.placeId as string | undefined,
    ),
  );
  const lost = fact.recordIds.filter(
    (id) => !held(spot.core, id) && !places.has(id) && !tableRow(spot.core, id),
  );
  return lost.length
    ? `the fact "${key}" names a record the world does not hold (${lost.join(", ")})`
    : fact.recordIds;
}

/** An engine table's own row (an eviction, a tie), for a fact that cites one. */
function tableRow(core: CoreState, id: string): boolean {
  const api = coreAPI(core);
  return [...core.modules.values()].some((engine) =>
    Object.keys(engine.state?.tables ?? {}).some((name) =>
      api.moduleState(engine.id).table(name).get(id),
    ),
  );
}

/** The records a claim rests on, or why it rests on nothing. */
function recordsFor(
  spot: Spot,
  on: RestsOn,
  earlier: readonly string[],
): Answer {
  const { core, scene } = spot;
  if ("fact" in on) return factRecords(spot, on.fact);
  if ("cause" in on) {
    if (!held(core, scene.cause.id))
      return "the world does not hold the record the scene came from";
    const value = scene.cause.facts[on.cause];
    if (value === undefined)
      return `the scene's record says nothing of "${on.cause}"`;
    if (on.ahead)
      return value >= core.date
        ? [scene.cause.id]
        : `the "${on.cause}" on record, ${value}, has already passed`;
    const wanted =
      on.is === "speaker" || on.is === "listener" ? spot[on.is] : on.is;
    return wanted === undefined || value === wanted
      ? [scene.cause.id]
      : `the scene's record has somebody or something else as "${on.cause}"`;
  }
  if ("said" in on) {
    const starts = [on.said].flat();
    const line = earlier.find((key) =>
      starts.some((start) => key.startsWith(`scene-talk.${start}`)),
    );
    return line
      ? [line]
      : `nothing like that was said earlier (${starts.join(", ")})`;
  }
  const about = spot[on.who ?? "speaker"];
  if ("event" in on) {
    const row = [...(core.logByPerson.get(about) ?? [])]
      .map((id) => core.durableLog.get(id))
      .find((record) => record?.kind === on.event);
    return row ? [row.id] : `nothing on record says "${on.event}" of them`;
  }
  const ask = WORLD[on.world];
  if (!ask) return `the world keeps nothing called "${on.world}"`;
  const answer = ask(spot, about);
  return answer.length ? answer : `not so in this world: ${on.world}`;
}

/**
 * Whether a piece's words state a thing, so it cannot be put down as claiming
 * nothing: anything in the past, a time gone by, somebody's belongings or kin,
 * or a person doing something other than wanting, hoping or being able to. It
 * catches a careless reading and can flag an innocent one, which then names its
 * record or is reworded; it does not understand the sentence.
 */
const PAST =
  /(?<!\b(?:is|are|be|being|'s|'re)\s)\b(?:was|were|wasn't|weren't|had|hadn't|did|didn't|has|hasn't|have been|haven't|\w{2,}(?<!ne|inde)ed|been|came|died|gave|got|knew|left|lost|made|met|paid|quit|ran|said|sat|saw|sent|told|took|went|won|wrote)\b/i;
const WHEN =
  /\b(?:yesterday|ago|last (?:night|week|month|year|spring|summer|fall|winter)|already|since)\b/i;
const OWN =
  /\b(?:my|our|your|his|her|their)\s+(?!(?:mind|best|word|way|turn|time|call)\b)[a-z]+/i;
const DOES =
  /(?<!\b(?:if|whether|when|just that)\s)\b(?:I|we|you|he|she|they)(?:'ve\b|(?:'m|'re|'s)\s+(?!(?:glad|sorry|not)\b)|\s+(?!(?:can|can't|cannot|could|couldn't|would|wouldn't|should|shouldn't|will|won't|might|may|must|do|don't|hope|think|feel|guess|wish|understand|like|want|mean|need|get|to|up|for|and|on|in|at|there|when|if|one|a|an)\b)[a-z])/i;
export const states = (words: string) =>
  [PAST, WHEN, OWN, DOES].some((sign) => sign.test(words));

/** Words for what the game keeps itself: money, home, family, work, health, and who has been told. */
const KEPT =
  /\$|\b(?:dollars?|cents?|money|owes?|owed|debts?|loans?|bank|rent|mortgage|landlord|evict\w*|house|home|apartment|mother|mom|father|dad|parents?|brothers?|sisters?|sons?|daughters?|kids?|child(?:ren)?|wife|husband|partner|cousins?|aunt|uncle|grand\w+|family|jobs?|work(?:s|ed|ing)?|shifts?|boss|hired|fired|laid off|appl(?:y|ied|ications?)|paychecks?|paid|sick|ill|illness|hospital|doctor|died|dead|pregnant|married|divorced|arrested|voted|told|knows?)\b/i;

/** Words a line may use for one it said in full before: a day as "then", a party as "the party". */
const SHORTER = new Set(["then", "there", "the", "it", "that", "party"]);
const wordsOf = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}$'’.-]*[\p{L}\p{N}]/gu) ?? []).map(
    (word) => word.replace(/['’]s$/, ""),
  );

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

/** One line's claims, or why it cannot be read. */
function lineClaims(
  spot: Spot,
  line: SceneTalkLine,
  earlier: readonly string[],
  readings: Readings,
): Claim[] {
  const claim = (
    key: string,
    words: string,
    found: readonly string[] | string,
  ): Claim => ({
    line: key,
    text: line.text,
    words,
    recordIds: typeof found === "string" ? [] : found,
    ...(typeof found === "string" ? { fails: found } : {}),
  });
  if (!line.parts.length)
    return [claim("(no key)", line.text, "the line has no key to read it by")];
  return line.parts.flatMap((key) => {
    const pieces = readings[key];
    if (!pieces?.length)
      return [claim(key, line.text, "nobody has read what this line claims")];
    const words = lineByKey(key)?.text ?? line.text;
    if (flat(pieces.map((piece) => piece.words).join(" ")) !== flat(words))
      return [claim(key, words, "its reading is of other words")];
    // What was said is the line with its blanks filled, and nothing else.
    const filled = [...words.matchAll(/\{([\w-]+)\}/g)].map(
      (slot) =>
        spot.scene.facts.find((fact) => fact.key === slot[1])?.text ?? "",
    );
    const known = new Set([
      ...wordsOf(words.replace(/\{([\w-]+)\}/g, () => filled.shift() ?? "")),
      ...wordsOf(words.replace(/\{[\w-]+\}/g, " ")),
      ...SHORTER,
    ]);
    const heard = wordsOf(line.text);
    const strange = heard.filter((word) => !known.has(word));
    // Every word of its own is there, in order; only a blank, and the "on" before it, may shorten.
    let at = 0;
    const lost = wordsOf(
      words.replace(/(?:\bon )?\{[\w-]+\}(?:['’]s)?/g, " "),
    ).find((word) => {
      const next = heard.indexOf(word, at);
      if (next >= 0) at = next + 1;
      return next < 0;
    });
    if (strange.length || lost)
      return [
        claim(
          key,
          line.text,
          strange.length
            ? `it says "${strange.join(" ")}", which is in neither the line nor the scene's facts`
            : `it lost or moved the line's own word "${lost}"`,
        ),
      ];
    return pieces.flatMap((piece) => {
      const slots = [...piece.words.matchAll(/\{([\w-]+)\}/g)].map((slot) =>
        claim(key, slot[0], slotRecords(spot, slot[1]!)),
      );
      if (piece.restsOn)
        return [
          ...slots,
          claim(key, piece.words, recordsFor(spot, piece.restsOn, earlier)),
        ];
      if (piece.promise) {
        const kept = KEEPS[piece.promise]?.(spot, spot.scene.askerId) ?? [];
        return [
          ...slots,
          claim(
            key,
            piece.words,
            typeof kept !== "string" && kept.length
              ? kept
              : `a promise the game does not keep: ${piece.promise}`,
          ),
        ];
      }
      if (piece.detailOf)
        return [
          ...slots,
          claim(
            key,
            piece.words,
            (DETAILS as readonly unknown[]).includes(piece.kind) &&
              !KEPT.test(piece.words)
              ? recordsFor(spot, piece.detailOf, earlier)
              : `the game keeps this kind of thing itself (${piece.kind ?? "no kind given"}), so it is no small detail`,
          ),
        ];
      if (!(CLAIMS_NOTHING as readonly unknown[]).includes(piece.claimsNothing))
        return [
          ...slots,
          claim(key, piece.words, "its reading names no record and no reason"),
        ];
      return piece.claimsNothing !== "question" && states(piece.words)
        ? [
            ...slots,
            claim(
              key,
              piece.words,
              `it states something, and its reading calls it a ${piece.claimsNothing}`,
            ),
          ]
        : [
            ...slots,
            {
              ...claim(key, piece.words, []),
              cleared: piece.claimsNothing,
            },
          ];
    });
  });
}

/** Every claim a talk makes, on every branch, each with its records or why it fails. */
export function talkClaims(
  core: CoreState,
  scene: ClaimScene,
  readings: Readings = READINGS,
  /** One way through the talk; every way when absent. */
  pick?: (replies: readonly TreeReply[]) => TreeReply | undefined,
): Claim[] {
  const { talk, askerId, askedId } = scene;
  const claims = new Map<string, Claim>();
  const hear = (line: SceneTalkLine, earlier: readonly string[]) => {
    const speaker =
      line.speakerId ?? (line.role === "asked" ? askedId : askerId);
    const spot: Spot = {
      core,
      scene,
      speaker,
      listener: speaker === askedId ? askerId : askedId,
    };
    if (!alive(core, speaker))
      claims.set(`${speaker} is dead`, {
        line: line.parts.join("+"),
        text: line.text,
        words: line.text,
        recordIds: [],
        fails: `${speaker} is not alive to say it`,
      });
    for (const claim of lineClaims(spot, line, earlier, readings)) {
      // A line can stand on one path and not on another: the failure is kept.
      const id = `${claim.line}\n${claim.text}\n${claim.words}`;
      if (!claims.has(id) || claim.fails) claims.set(id, claim);
    }
    return [...earlier, ...line.parts];
  };
  const walk = (node: TreeNode, before: readonly string[]) => {
    let earlier = before;
    for (const line of node.lines) earlier = hear(line, earlier);
    if (node.end?.close) hear(node.end.close, earlier);
    for (const branch of node.branches ?? []) walk(branch.node, earlier);
    const picked = pick ? pick(node.replies) : undefined;
    for (const reply of pick ? (picked ? [picked] : []) : node.replies) {
      const said = hear(reply.line, earlier);
      if (reply.next) walk(reply.next, said);
    }
  };
  let earlier: readonly string[] = [];
  for (const line of [
    ...talk.narration,
    ...(talk.open ? [talk.open] : []),
    ...talk.intro,
    talk.state,
  ])
    earlier = hear(line, earlier);
  walk(talk.tree, earlier);
  return [...claims.values()];
}

export interface PlayedTalk {
  readonly core: CoreState;
  readonly date: string;
  readonly typeKey: string;
  readonly scene: PurposeScene;
}

/** The offices "official" plays: the town's own. */
const LOCAL: readonly string[] = ["city", "township", "county"];
/** More stops than a day can hold: the clock is stuck, and the check says so. */
const STOPS_IN_A_DAY = 100;

/** The talks a drawn place stages for a player over some days, each on the day it comes. */
export function* playedTalks(input: {
  placeSeed: string;
  placeKey: string;
  days: number;
  official?: boolean;
}): Generator<PlayedTalk> {
  setBookkeeping(false);
  const world = buildBenchWorld(input.placeSeed, gameStartDate(), {
    twoLevel: true,
    placeKey: input.placeKey,
  });
  const { core, director } = world;
  const player = new BenchPlayer(core, director);
  const seat = input.official
    ? townSeats(coreAPI(core)).find(
        (row) => row.holder?.personId && LOCAL.includes(row.office.level),
      )
    : undefined;
  if (input.official && !seat)
    throw new Error(`${input.placeKey} has no local officeholder to play`);
  player.select(seat ? memberKey(seat.holder!) : world.playerId!);
  const personId = player.personId!;
  if (!director.ledger.people.has(personId)) director.watch(core, personId);
  const last = addDays(makeIsoDate(core.date), input.days);
  let seen = 0;
  let day: string = core.date;
  let stops = 0;
  while (core.date < last) {
    stops = core.date === day ? stops + 1 : 0;
    day = core.date;
    if (stops > STOPS_IN_A_DAY)
      throw new Error(`${day} never ends for ${personId}`);
    const packet = player.packet;
    if (player.pollingPlace) player.leavePolls();
    else if (packet?.kind === "stop") {
      for (const item of ordersView(core))
        ordersDecide(core, item.entryId, "decline");
      leaveHoldsToCharacter(core);
      player.resume({ kind: "stop", pauseId: packet.pauseId });
    } else if (packet?.kind === "choice")
      player.resume({ kind: "own-choice", pauseId: packet.pauseId });
    else player.advance("day");
    const schedule = director.ledger.people.get(personId)!.schedule;
    const fresh = schedule.slice(seen);
    seen = schedule.length;
    for (const entry of fresh)
      for (const { typeKey } of entry.bindings) {
        const result = purposeScene(core, director, personId, entry, {
          typeKey,
          look: true,
        });
        if (result?.kind === "composed")
          yield { core, date: core.date, typeKey, scene: result.scene };
      }
  }
}

/** The report for one talk: each claim that fails and why, then what only a reader has cleared. */
export function report(claims: readonly Claim[]): string {
  const checked = claims.filter((claim) => !claim.cleared);
  const failed = checked.filter((claim) => claim.fails);
  const cleared = claims.filter((claim) => claim.cleared);
  return [
    `${checked.length - failed.length} of ${checked.length} claims are on record`,
    ...failed.map(
      (claim) =>
        `  FAILS "${claim.words}"\n    in "${claim.text}" (${claim.line})\n    ${claim.fails}`,
    ),
    ...(cleared.length
      ? [
          `  ${cleared.length} pieces said to claim nothing, on their reader's word:`,
          ...cleared.map((claim) => `    ${claim.cleared}: "${claim.words}"`),
        ]
      : []),
  ].join("\n");
}

function main(): void {
  const option = (name: string, fallback: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? (process.argv[at + 1] ?? fallback) : fallback;
  };
  const seed = option("seed", "");
  if (!seed) throw new Error("--seed <word> is required");
  const only = option("only", "");
  const place = drawPlace(seed, "talk-claims");
  console.log(`${place.name} (${place.key}), seed ${seed}`);
  let talks = 0;
  let bad = 0;
  for (const talk of playedTalks({
    placeSeed: place.seed,
    placeKey: place.key,
    days: Number(option("days", "60")),
    official: option("as", "resident") === "official",
  })) {
    if (only && talk.typeKey !== only) continue;
    const claims = talkClaims(talk.core, talk.scene);
    talks += 1;
    if (claims.some((claim) => claim.fails)) bad += 1;
    console.log(`\n${talk.date} ${talk.typeKey}: ${report(claims)}`);
  }
  console.log(
    `\n${talks} talks, ${bad} with something that isn't on record or that nobody has read`,
  );
  if (!talks || bad) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();

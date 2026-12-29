import { pendingListener } from "./listening";
/**
 * The opening, told as a story (owner, Oct 14, 2026): the President's address
 * about the world the simulation made, that night's evening news, then the
 * player's household at home that evening, where the news can be picked up. Everything said comes from
 * the English engine's mined banks with the world's records in its slots,
 * composed once while the world loads; a sentence the records can't support
 * is left out, never written.
 *
 * - It opens on the address itself, the President speaking with the Vice
 *   President and key people pointed out; home comes after the governor and
 *   the family (owner, Oct 26, 2026).
 * - The address reads the macro engine's opening month against the year
 *   before, saying a figure with what it is, never a bare claim ("Prices are
 *   too high"); the President's own three issues (an ask of Congress only
 *   for an issue the President supports); a place only from a campaign visit
 *   to the player's own state; a governor's name only when the scene
 *   introduces the governor; and the Speaker's recorded gender for the
 *   salutation.
 * - Each person the camera points out is there for a recorded reason: the
 *   sentence that names them, or the player's own household.
 * - The news reads the address as that night's lead story and the town's own
 *   lead story that day (a closure, a hazard, a death, else its jobs figure).
 * - The address is recorded once as a public event, so the news engine
 *   carries it to the town and anyone who hears it can bring it up; the whole
 *   opening is kept on the director's ledger for the screens.
 */
import { factsMadeWith } from "./life-news";
import { addressAiring } from "./address-airing";
import { openingHousehold } from "./opening-evening";
import { applyCoreEvent, coreAPI } from "../core2/state";
import { officialsIn, type OfficialRow } from "../core2/modules/officials";
import { PRESIDENT_FACT } from "../core2/officials-president";
import {
  addressTelling,
  presidentSpeaker,
  toldSentences,
  type AddressTellingKind,
} from "./address-telling";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import { jointAddress } from "../core2/modules/office-day";
import { makeIsoDate, yearOf } from "../core2/kernel/dates";
import { partsOf, saidFact } from "./address-render";
import { inauguralSpeech } from "./inaugural-speech";
import { ADDRESS_FACT } from "./opening-facts";
import { keyChambersOf } from "../core2/opening-key-people";
import { LEADERSHIP_MODULE_ID, organize } from "../core2/modules/leadership";
import { markWordsStopgap } from "../core2/stopgaps";
import { P } from "../core2/parameters";
import type { AddressKind } from "./address-kind";
import type { OpeningLevel, PlannedPoint } from "./speech-outline";

export { macroMonths, standsAt } from "./speech-outline";

export interface OpeningSentence {
  readonly level: OpeningLevel;
  /** The part of the address it is said in, from 0, one per Continue. */
  readonly part: number;
  readonly text: string;
  readonly sourceRecordIds: readonly string[];
  /** What the sentence is about: the facts it said ("jobs-up", "place", "goal"). */
  readonly facts: readonly string[];
  /** The bank pieces it was joined from, by key. */
  readonly pieces: readonly string[];
  /** The outline section it was told in ("greeting", "occasion", "story", ...), where the one planner told it. */
  readonly section?: string;
  /** What each of those facts said in the sentence, the figure or name filled in. */
  readonly values: Readonly<Record<string, string>>;
  /** A slot's bare name where the fact keeps one ("Jose Salgado" for "Jose Salgado, the town clerk,"). */
  readonly bare?: Readonly<Record<string, string>>;
  /** The state a place line names, from the campaign visit it came from. */
  readonly stateKey?: string;
  /**
   * The policy question the sentence's block speaks on, in the stand's own
   * words and with the President's side, whether or not this sentence's
   * words said them.
   */
  readonly stand?: {
    readonly about: string;
    readonly to: string;
    readonly stance: "for" | "against";
    /** Whether the law the question is about is already in force. */
    readonly inForce?: boolean;
  };
}

/** The occasions a President's address is given on (`ADDRESS_FACT.occasion`). */
export type AddressOccasion =
  "inaugural" | "joint-address" | "state-of-the-union";

/**
 * The occasion of the address given today: the oath when the offices engine
 * recorded the taking of office today, else the calendar's own kind for the
 * year when today is the day it sets (a new term's first-year address is not
 * a State of the Union). Null for an address told on a day the calendar does
 * not set (the opening of a game that starts mid-year): it has no occasion to
 * record.
 */
export function addressOccasionOf(
  core: Readonly<CoreState>,
  kind: OpeningStory["speechKind"],
): AddressOccasion | null {
  if (kind === "inaugural") return "inaugural";
  // stopgapId: SG-WORDS-address-occasion-unsaid
  markWordsStopgap("SG-WORDS-address-occasion-unsaid");
  const given = jointAddress(yearOf(makeIsoDate(core.date)));
  return given.date === core.date ? given.kind : null;
}

export interface OpeningStory {
  /** The public event the address is recorded as. */
  readonly id: string;
  readonly date: string;
  readonly speechKind: AddressTellingKind | "inaugural";
  /** The occasion the calendar gave it: the oath, a new term's first-year address to Congress, or a State of the Union. */
  readonly occasion: AddressOccasion | null;
  /** The kind of address it is (crisis, combative, hopeful, victory, mourning, policy), picked from the world and the President. */
  readonly addressKind: AddressKind;
  /** The world's story the address opens on (address-story.ts), "steady" when none. */
  readonly story: string;
  /** The one theme the speech is about (a bill catalog subject), from the speech outline; null when the record gives none. */
  readonly theme: string | null;
  /** The questions the speech asks for or against, each once, by question. */
  readonly asks: readonly string[];
  /** Each point as the outline planned it (shape, side, belief, figure). */
  readonly points: readonly PlannedPoint[];
  readonly president: {
    readonly id: PersonId;
    readonly name: string;
    /** The home state's name, from the President's past facts. */
    readonly homeState: string | null;
    /** The office held before, by its title, from the past facts. */
    readonly priorOffice: string | null;
    readonly sourceRecordIds: readonly string[];
  };
  readonly address: {
    readonly sentences: readonly OpeningSentence[];
    /** The first sentence, the one the opening shows first. */
    readonly openingLine: OpeningSentence;
    /** The line people remember: the President's own ask, else the country's state. */
    readonly rememberedLine: OpeningSentence;
    readonly text: string;
    /** The address as the talk box plays it, one paragraph per Continue. */
    readonly parts: readonly string[];
    readonly sourceRecordIds: readonly string[];
  };
  /** The handoff: whoever of the player's household is home on the evening of day one. */
  readonly home: {
    /** Whom the game opens on: the player New game made, or the person picked in Play as. */
    readonly personId: PersonId;
    readonly date: string;
    readonly householdId: string;
    readonly memberIds: readonly PersonId[];
    /** A subject the household can bring up: the address, by its event. */
    readonly subjectEventId: string;
  };
}

/** The offices engine's public record of the taking of office on Inauguration Day. */
const INAUGURATION_EVENT = "inauguration";

/** The kind of public event the address is recorded as. */
export const OPENING_ADDRESS_EVENT = "president.address";

/** The federal engine's record of the calendar's address, which the director's telling is written on. */
export const JOINT_ADDRESS_EVENT = "joint-address";

/** Whether a record's kind is the President's address, the opening's or the calendar's. */
export const isPresidentAddress = (kind: unknown): boolean =>
  kind === OPENING_ADDRESS_EVENT || kind === JOINT_ADDRESS_EVENT;

function composeAddressOf(
  core: CoreState,
  president: PersonState,
  official: OfficialRow,
  kind: OpeningStory["speechKind"],
  recordId: string,
): {
  sentences: OpeningSentence[];
  addressKind: AddressKind;
  story: string;
  theme: string | null;
  asks: readonly string[];
  points: readonly PlannedPoint[];
} | null {
  // A new term opens on the speech the writer wrote for this President.
  if (kind === "inaugural") return inauguralSpeech(core, president, official);
  // Every other address is told through the one outline planner (the Story
  // lead, Nov 24); one whose required section cannot be said is not given.
  const telling = addressTelling(
    core,
    kind,
    presidentSpeaker(president, official),
    recordId,
  );
  const { plan } = telling;
  const sentences = toldSentences(telling);
  return sentences
    ? {
        sentences,
        addressKind: plan.addressKind,
        story: plan.story,
        theme: plan.theme,
        asks: plan.asks,
        points: plan.points,
      }
    : null;
}

export function composeOpeningStory(
  core: CoreState,
  playerId: PersonId,
  recordId: string = `${OPENING_ADDRESS_EVENT}:${core.date}`,
): OpeningStory | null {
  const api = coreAPI(core);
  const player = core.people.get(playerId);
  const official = officialsIn(api, "US:president")[P.zero];
  const president = official ? core.people.get(official.id) : undefined;
  if (!player || !official || !president) return null;
  // Inaugural only when the offices engine recorded the taking of office
  // today (recordInauguration); every other opening is the address to Congress.
  const kind: OpeningStory["speechKind"] = core.eventIds.has(
    `${INAUGURATION_EVENT}:${core.date}`,
  )
    ? "inaugural"
    : "state-of-the-union";
  const composed = composeAddressOf(core, president, official, kind, recordId);
  if (!composed?.sentences.length) return null;
  const { sentences, addressKind, story, theme, asks, points } = composed;
  const pastFact = (kindKey: string) =>
    factsMadeWith(core, president.id as PersonId).find(
      (row) => row.kind === kindKey,
    );
  const home = pastFact(PRESIDENT_FACT.homeState);
  const prior = pastFact(PRESIDENT_FACT.priorOffice);
  const elected = pastFact(PRESIDENT_FACT.elected);
  // The line people remember is the President's own stand, where the
  // address takes one: never the other side's view it answers (a news story
  // quoted "You'll hear plenty of folks… say we ought to raise the retirement
  // age" from a President against it).
  const remembered =
    sentences.find(
      (row) => !!row.values["stance-for"] || !!row.values["stance-against"],
    ) ??
    sentences.find(
      (row) => row.level === "congress" && row.sourceRecordIds.length > P.one,
    ) ??
    sentences.find((row) => row.level === "country") ??
    sentences[P.zero]!;
  const id = recordId;
  const allIds = [...new Set(sentences.flatMap((row) => row.sourceRecordIds))];
  return {
    id,
    date: core.date,
    speechKind: kind,
    occasion: addressOccasionOf(core, kind),
    addressKind,
    story,
    theme,
    asks,
    points,
    president: {
      id: president.id,
      name: `${president.givenName} ${president.familyName}`,
      homeState: home?.facts?.stateName ?? null,
      priorOffice: prior?.facts?.title ?? null,
      sourceRecordIds: [
        official.id,
        ...[home, prior, elected].flatMap((row) => (row ? [row.id] : [])),
      ],
    },
    address: {
      sentences,
      openingLine: sentences[P.zero]!,
      rememberedLine: remembered,
      text: sentences.map((row) => row.text).join(" "),
      parts: partsOf(sentences, true),
      sourceRecordIds: allIds,
    },
    home: {
      personId: playerId,
      date: core.date,
      householdId: player.householdId,
      memberIds: openingHousehold(core, playerId),
      subjectEventId: id,
    },
  };
}

/**
 * What an address's record carries: the people who watched it with the player
 * (the household, on the news they have on) and the facts the scenes, talks
 * and papers read. One function for the opening's record and for the
 * federal engine's, so an address is the same record whoever writes it.
 */
function addressRecordOf(
  core: CoreState,
  playerId: PersonId,
  story: OpeningStory,
): { witnessIds: PersonId[]; facts: Record<string, string> } {
  return {
    witnessIds: [
      playerId,
      ...story.home.memberIds.filter(
        (id) => id !== playerId && core.people.has(id),
      ),
    ],
    facts: {
      // National news on every town's wire.
      level: "federal",
      [ADDRESS_FACT.event]: story.id,
      ...(core.eventIds.has(`${INAUGURATION_EVENT}:${core.date}`)
        ? { [ADDRESS_FACT.inauguration]: `${INAUGURATION_EVENT}:${core.date}` }
        : {}),
      [ADDRESS_FACT.president]: story.president.id,
      [ADDRESS_FACT.speaker]: story.president.id,
      [ADDRESS_FACT.kind]: story.speechKind,
      ...(story.occasion ? { [ADDRESS_FACT.occasion]: story.occasion } : {}),
      [ADDRESS_FACT.airsAtMinute]: String(
        addressAiring(core, core.people.get(playerId)!.placeId).minuteOfDay,
      ),
      [ADDRESS_FACT.style]: story.addressKind,
      [ADDRESS_FACT.said]: saidFact(story.speechKind, story.address.sentences),
      [ADDRESS_FACT.rememberedAt]: String(
        story.address.sentences.indexOf(story.address.rememberedLine),
      ),
    },
  };
}

/** The key chambers organize now, the first time anything needs their leaders, so composing reads them as they stand. */
function organizeKeyChambers(core: CoreState, playerId: PersonId): void {
  const api = coreAPI(core);
  if (api.state.modules.has(LEADERSHIP_MODULE_ID))
    for (const chamber of keyChambersOf(core, playerId)) organize(api, chamber);
}

/**
 * The telling of the address the federal engine is giving today, written onto
 * the federal engine's one record (`joint-address:<date>`) by the engine, not
 * as a second record: the facts and the watchers, or null where the world
 * has no player to watch or no address can be composed.
 */
export function tellFederalAddress(
  core: CoreState,
  recordId: string,
): { facts: Record<string, string>; witnessIds: PersonId[] } | null {
  const playerId = core.playerId;
  if (!playerId) return null;
  organizeKeyChambers(core, playerId);
  const story = composeOpeningStory(core, playerId, recordId);
  if (story) return addressRecordOf(core, playerId, story);

  // The federal engine already delivered the positions and recorded their
  // effects. Keep the occasion on that event without inventing a transcript,
  // a remembered line or anyone watching at home.
  const day = jointAddress(yearOf(makeIsoDate(core.date)));
  const president = officialsIn(coreAPI(core), "US:president")[P.zero];
  if (
    !president ||
    day.date !== core.date ||
    recordId !== `${JOINT_ADDRESS_EVENT}:${day.date}`
  )
    return null;
  return {
    witnessIds: [],
    facts: {
      level: "federal",
      [ADDRESS_FACT.event]: recordId,
      [ADDRESS_FACT.president]: president.id,
      [ADDRESS_FACT.speaker]: president.id,
      [ADDRESS_FACT.kind]: "state-of-the-union",
      [ADDRESS_FACT.occasion]: day.kind,
    },
  };
}

/**
 * Record the opening's address once, as a public event on the opening day
 * (the oath, or the day a game opens): the news engine carries it to the
 * town, the player and the household watching it with them on the news at
 * home saw it, and anyone who hears it can bring it up. The calendar's
 * addresses are the federal engine's record, told by `tellFederalAddress`.
 * Returns the story it recorded, or null.
 */
export function recordOpeningStory(
  core: CoreState,
  playerId: PersonId,
): OpeningStory | null {
  organizeKeyChambers(core, playerId);
  const story = composeOpeningStory(core, playerId);
  if (!story) return null;
  const { witnessIds, facts } = addressRecordOf(core, playerId, story);
  applyCoreEvent(
    core,
    {
      id: story.id,
      date: core.date as never,
      kind: OPENING_ADDRESS_EVENT,
      personIds: [story.president.id],
      witnessIds,
      placeId: core.people.get(playerId)!.placeId,
      source: {
        tag: "SOURCED",
        citation:
          "The President's address, told by the one outline planner from the world's records (data/english/outlines.json).",
        asOf: core.date as never,
      },
      publicRecord: true,
      news: true,
      facts,
    },
    pendingListener(core, playerId, story.president.id)
      ? witnessIds
      : undefined,
    true,
  );
  return story;
}

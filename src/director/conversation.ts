/**
 * A talk between the player and one person, as the talk box shows it. Its lines
 * and replies are the writers' (data/english/pages), put there by whichever page
 * the moment is for. Nothing here has words of its own: with no page there is no
 * talk.
 */
import { P } from "../core2/parameters";
import type { Story } from "../core2/modules/news";
import { meetInTalk } from "../core2/modules/people";
import { coreAPI } from "../core2/state";
import type { CoreModule, CoreState, PersonId } from "../core2/types";
import rules from "./data/conversation-rules.json" with { type: "json" };
import { learnFromStory } from "./view-learned";

export interface ConversationLine {
  speakerId: PersonId;
  /** The page it's from, by its code. */
  subjectId: string;
  kind: string;
  act: "answer" | "tell";
  text: string;
  /** The records it stands on, and the page and line it's from. */
  sourceRecordIds: readonly string[];
}

export interface ConversationChoice {
  key: string;
  move: string;
  text: string;
  /** The page it answers, by its code. */
  answers: string;
  lie: boolean;
  sourceRecordIds: readonly string[];
}

export interface Conversation {
  playerId: PersonId;
  otherId: PersonId;
  /** Everyone else present. */
  presentIds: readonly PersonId[];
  lines: ConversationLine[];
  choices: ConversationChoice[];
  lies: ConversationChoice[];
  used: string[];
  recorded: string[];
  /** The page the talk is on, by its code. */
  topics: string[];
  minuteOfDay?: number;
  /** The place the player came to for the talk. */
  visitOrganizationId?: string;
}

/** The hours a number of lines or replies takes. */
export const talkHours = (exchanges: number): number =>
  (rules.minutesPerExchange * exchanges) / P.minutesPerHour;

/**
 * A talk the player really opened (the other person said a line) is how the two
 * meet: the encounters engine's own meeting, once for a pair, with the talk's
 * time together as its hours. Nobody else in the room is met by it, and only
 * looking at who has something to say meets no one.
 */
export function meetOverTalk(
  core: CoreState,
  { playerId, otherId, lines }: Conversation,
): boolean {
  if (!lines.some((line) => line.speakerId === otherId)) return false;
  return meetInTalk(
    coreAPI(core),
    playerId,
    otherId,
    core.people.get(playerId)!.placeId,
    talkHours(lines.length),
    `conversation:${playerId}:${otherId}:${core.date}:met`,
  );
}

/** A story the player reads in which someone took a public stand tells them where that someone stands (view-learned.ts). */
export const beliefsModule: CoreModule = {
  id: "beliefs",
  state: { schemaVersion: P.one, tables: {} },
  onStoryHeard(api, personId, story) {
    learnFromStory(api, personId as PersonId, story as Story);
  },
};

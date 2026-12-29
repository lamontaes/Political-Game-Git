/**
 * What a written page can ask about one moment (page-talk.ts PageWorld), read
 * from the game's records.
 *
 * Every name in data/english/pages/facts.json has one short reader, in the
 * file under world/ named for the word before its dot. A reader answers
 * undefined only when the game can't tell. A name with no reader is a mistake
 * and throws, so it never passes for something not known.
 * tests/guards/page-readers.test.ts holds the list and the readers together.
 */
import type { CoreState, PersonId } from "../../core2/types";
import type { Together } from "../ledger";
import type { OpeningStory } from "../opening-story";
import type { PageWorld } from "./page-talk";
import { address } from "./world/address";
import { audience } from "./world/audience";
import { congress } from "./world/congress";
import { filing } from "./world/filing";
import { here } from "./world/here";
import { home } from "./world/home";
import { jobs } from "./world/jobs";
import { law } from "./world/law";
import { party } from "./world/party";
import { pay } from "./world/pay";
import { president } from "./world/president";
import { prices } from "./world/prices";
import { race } from "./world/race";
import { speech } from "./world/speech";
import { storm } from "./world/storm";
import { talk } from "./world/talk";
import { them } from "./world/them";
import { time } from "./world/time";
import { town } from "./world/town";
import { you } from "./world/you";

/** The moment a page is opened for. What isn't part of it is left out. */
export interface PageMoment {
  readonly core: Readonly<CoreState>;
  readonly playerId: PersonId;
  /** Who's talking to the player. */
  readonly themId?: PersonId;
  /** The date, the minute, and the room or the meeting they're in. */
  readonly at: Together;
  /** The contest the page is about. */
  readonly contestId?: string;
  readonly groupFinish?: {
    readonly won: boolean;
    readonly close: boolean;
    readonly place?: string;
  };
  /** The record the page is about: a speech, an address, a filing. */
  readonly recordId?: string;
  readonly opening?: OpeningStory;
  /** The question or budget line the page's part is about (facts.json `subjects`). */
  readonly subject?: string;
  /** Progress of this delivery, if the scene kept it. No inferred quotes. */
  readonly delivery?: {
    readonly id: string;
    readonly phase: "waiting" | "speaking" | "finished";
    readonly sentences: readonly { record: string; first: string }[];
    readonly responses: readonly {
      who: PersonId;
      record: string;
      kind: "liked" | "opposed" | "interruption";
    }[];
  };
  /** They called the player, and aren't standing there. */
  readonly byPhone: boolean;
}

export type FactReader = (moment: PageMoment) => boolean | undefined;
export type FillReader = (moment: PageMoment) => string | undefined;
/** The readers for the names that start with one word, by their whole names. */
export interface ReaderGroup {
  readonly facts: Readonly<Record<string, FactReader>>;
  readonly fills: Readonly<Record<string, FillReader>>;
}

export const READER_GROUPS: Readonly<Record<string, ReaderGroup>> = {
  address,
  audience,
  congress,
  filing,
  here,
  home,
  jobs,
  law,
  party,
  pay,
  president,
  prices,
  race,
  speech,
  storm,
  talk,
  them,
  time,
  town,
  you,
};

function read<T>(
  kind: "facts" | "fills",
  name: string,
  moment: PageMoment,
): T | undefined {
  const reader = READER_GROUPS[name.split(".")[0]!]?.[kind][name];
  if (!reader) throw new Error(`No page reader answers "${name}".`);
  return reader(moment) as T | undefined;
}

/** What a page reads about one moment. Each name is read once and kept. */
export function pageWorld(moment: PageMoment): PageWorld {
  const kept = new Map<string, unknown>();
  const once = <T>(kind: "facts" | "fills", name: string) => {
    const key = `${kind}:${name}`;
    if (!kept.has(key)) kept.set(key, read<T>(kind, name, moment));
    return kept.get(key) as T | undefined;
  };
  return {
    fact: (name) => once<boolean>("facts", name),
    fill: (name) => once<string>("fills", name),
  };
}

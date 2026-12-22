/**
 * A written scene, ready to play: its people cast from the town, its slots
 * said from the world, and its boxes as the page walks them. Nothing here
 * writes a word; every line is Story's.
 */
import { parentsOf } from "../../core2/family-origin";
import { ageOnDate, makeIsoDate } from "../../core2/kernel/dates";
import { residentsRuntime } from "../../core2/residents-reads";
import { personOrFillIn } from "../../core2/state";
import type { CoreState, PersonId, PersonState } from "../../core2/types";
import { pronounSetOfGender, pronounWords } from "../../english/pronoun-words";
import {
  filled,
  writtenScene,
  writtenSpeech,
  type WrittenNode,
  type WrittenReply,
  type WrittenScene,
  type WrittenSpeech,
} from "./bank";
import { asks, firstFailing, presidentOf } from "./conditions";

/** Who plays each part, by the part's id in Story's file. */
export type Cast = Readonly<Record<string, PersonId>>;

/** One box of a written talk as the page plays it. */
export interface TalkBox {
  readonly id: string;
  /** Null for the narrator. */
  readonly speakerId: PersonId | null;
  readonly text: string;
  readonly replies: readonly TalkReply[];
  /** The box that follows on Continue, where the player has nothing to say. */
  readonly next: string | null;
}

export interface TalkReply {
  readonly text: string;
  readonly lie: boolean;
  readonly next: string;
}

/** A talk as its boxes by id: what the page walks from the first. */
export interface WrittenTalk {
  readonly start: string;
  readonly boxes: Readonly<Record<string, TalkBox>>;
}

const ADULT = 18;
const NARRATOR = "narrator";

const ageOf = (core: CoreState, person: { birthDate: string }): number =>
  ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date));

/** A living woman at home who is recorded as a child's mother. */
function motherAtHome(
  core: CoreState,
  child: PersonState,
): PersonState | undefined {
  return parentsOf(core, child.id)
    .map((id) => core.people.get(id))
    .find(
      (row) =>
        row?.alive &&
        row.householdId === child.householdId &&
        row.looks?.gender === "female" &&
        ageOf(core, row) >= ADULT,
    );
}

/** The boy says he's nine or ten by the narrator's own words, so that is what he is. */
const NINE_OR_TEN = [9, 10];

/**
 * A boy of the player's town, nine or ten, whose mother is at home, neither of
 * whom the player has met: the town's full residents first, then its counted
 * ones, each brought in the way anybody the player meets is. The same town
 * gives the same boy.
 */
function boyAndMother(core: CoreState, playerId: PersonId): Cast | null {
  const player = core.people.get(playerId)!;
  const isBoy = (row: { birthDate: string; looks?: { gender?: string } }) =>
    row.looks?.gender === "male" && NINE_OR_TEN.includes(ageOf(core, row));
  const stranger = (row: PersonState) =>
    row.householdId !== player.householdId && !player.knownIds.has(row.id);
  const castOf = (boy: PersonState | undefined): Cast | null => {
    const mother = boy && motherAtHome(core, boy);
    return mother && stranger(boy) && stranger(mother)
      ? { boy: boy.id, mother: mother.id }
      : null;
  };
  const full = [...core.people.values()]
    .filter((row) => row.alive && row.placeId === player.placeId && isBoy(row))
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const boy of full) {
    const cast = castOf(boy);
    if (cast) return cast;
  }
  const store = residentsRuntime(core)?.store;
  for (const home of [...(store?.liveHouseholds() ?? [])]) {
    if (home.placeId !== player.placeId) continue;
    const rows = store!.peopleOf(home);
    const boy = rows.find(isBoy);
    // Family the household's record names, so nobody is brought in for nothing.
    const woman = rows.some(
      (row) =>
        boy?.familyIds.includes(row.id) &&
        row.looks?.gender === "female" &&
        ageOf(core, row) >= ADULT,
    );
    if (!boy || !woman) continue;
    const cast = castOf(personOrFillIn(core, boy.id as PersonId));
    if (cast) return cast;
  }
  return null;
}

/** How each scene's people are found, by the exact words of every role in it. */
const CASTING: Readonly<
  Record<
    string,
    {
      readonly roles: Readonly<Record<string, string>>;
      readonly find: (core: CoreState, playerId: PersonId) => Cast | null;
      /** Why nobody fits, for dev mode. */
      readonly none: string;
    }
  >
> = {
  "after-speech-five-sentences": {
    roles: {
      boy: "a boy you've never met, doing homework on the bench; he doesn't give his name",
      mother: "his mother, loading groceries into a car across from the bench",
    },
    find: boyAndMother,
    none: "no boy of nine or ten whom the player hasn't met lives here with his mother",
  },
};

/** Every fault in how a scene's people are cast: a role nobody finds, or one Story has reworded. */
export function castingFaults(scene: WrittenScene): string[] {
  const roles = CASTING[scene.id]?.roles ?? {};
  const problems: string[] = [];
  for (const row of scene.people)
    if (roles[row.id] !== row.role)
      problems.push(`${scene.id}: nothing casts "${row.role}"`);
  return problems;
}

/** Why a scene can't be played after a speech today, or its cast when it can. */
export function castScene(
  core: CoreState,
  playerId: PersonId,
  sceneId: string,
  given: { speechId: string; date: string } | null,
): { cast: Cast } | { why: string } {
  const scene = writtenScene(sceneId);
  if (!given) return { why: "the President hasn't given a written speech" };
  const failing = firstFailing(scene.needs, {
    core,
    given: { speech: writtenSpeech(given.speechId), date: given.date },
  });
  if (failing) return { why: `not so here: ${failing}` };
  if (!pronounsOf(core, presidentOf(core).id as PersonId))
    return { why: "the lines have no words for a President who is they" };
  const cast = CASTING[sceneId]?.find(core, playerId);
  return cast ? { cast } : { why: CASTING[sceneId]!.none };
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

function pronounsOf(core: CoreState, personId: PersonId) {
  const looks = core.people.get(personId)?.looks;
  return pronounWords(looks?.pronouns ?? pronounSetOfGender(looks?.gender));
}

/** What fills the slots of a talk's lines: "he" for the President, and the player's own name. */
function slotsOf(
  core: CoreState,
  playerId: PersonId,
): Readonly<Record<string, string>> {
  const said = pronounsOf(core, presidentOf(core).id as PersonId);
  if (!said) throw new Error("The lines have no words for this President.");
  const player = core.people.get(playerId)!;
  return {
    he: said.lower,
    He: said.subject,
    him: said.object,
    his: said.possessive,
    His: capital(said.possessive),
    player: `${player.givenName} ${player.familyName}`,
    // The family name, letter by letter, as somebody writing it down hears it.
    spelled: [...player.familyName]
      .filter((letter) => /\p{L}/u.test(letter))
      .map((letter) => letter.toUpperCase())
      .join(", "),
  };
}

/** A box or a reply in words: its own, or the retelling of the speech that was given. */
function wordsOf(
  row: WrittenNode | WrittenReply,
  speech: WrittenSpeech,
  slots: Readonly<Record<string, string>>,
): string {
  if (row.heard === undefined) return filled(row.text!, slots);
  const line = speech.heard[row.heard]?.[(row.version ?? 1) - 1];
  if (typeof line !== "string")
    throw new Error(`${speech.id} has no plain line for "${row.heard}".`);
  return filled(line, slots);
}

const END = ":end";

/** The scene as the page walks it, from its first box to every ending. */
export function writtenTalk(
  core: CoreState,
  playerId: PersonId,
  sceneId: string,
  speechId: string,
  cast: Cast,
): WrittenTalk {
  const scene = writtenScene(sceneId);
  const speech = writtenSpeech(speechId);
  const slots = slotsOf(core, playerId);
  const boxes: Record<string, TalkBox> = {};
  for (const node of scene.nodes) {
    // The narrator closes the scene in a box of its own.
    const close = node.end ? `${node.id}${END}` : null;
    boxes[node.id] = {
      id: node.id,
      speakerId: node.who === NARRATOR ? null : cast[node.who]!,
      text: wordsOf(node, speech, slots),
      replies: (node.replies ?? [])
        .filter((reply) => !reply.when || asks(reply.when, { core }).holds)
        .map((reply) => ({
          text: wordsOf(reply, speech, slots),
          lie: !!reply.lie && asks(reply.lie, { core }).holds,
          next: reply.next,
        })),
      next: node.next ?? close,
    };
    if (close)
      boxes[close] = {
        id: close,
        speakerId: null,
        text: filled(node.end!, slots),
        replies: [],
        next: null,
      };
  }
  return { start: scene.start, boxes };
}

/** What reaching a box puts on record, in Story's words. */
export const recordsAt = (sceneId: string, boxId: string): readonly string[] =>
  writtenScene(sceneId).nodes.find((node) => node.id === boxId)?.records ?? [];

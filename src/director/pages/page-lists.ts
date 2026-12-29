/**
 * A page's lists (page-format.ts PageList) as one exchange: the list a talk
 * opens on, what the player can say, and what each gets. `line` says which
 * line of each list is this person's.
 */
import type {
  Bit,
  PageLine,
  PageList,
  PagePart,
  PagePick,
  PageTalk,
  WrittenPage,
} from "./page-format";
import { holds, LINE, type Meanings, type PageWorld } from "./page-talk";

const THEM = "Them";
/** "H002:8#1a2b3c4d": the page, the paragraph and that paragraph's fingerprint. */
export const paragraphOf = (address: string): number =>
  Number(address.split("#")[0]!.split(":")[1]);

const words = ({ cue }: PageList) =>
  cue.map((bit) => ("say" in bit ? bit.say : "")).join("");
/** Something the player says: the words are in quotes, after any label. */
export const isSaid = (list: PageList) =>
  /^(?:[^"“]*: )?["“]/.test(words(list));
/** The words themselves, without the page's label for them ('You remember them: "..."'). */
const unlabeled = ([first, ...rest]: readonly Bit[]): readonly Bit[] =>
  first && "say" in first
    ? [{ say: first.say.replace(/^[^"“]*: (?=["“])/, "") }, ...rest]
    : [first!, ...rest];
/** "(Say nothing.)", or "S." in a list of answers. */
export const isSilence = (list: PageList) => {
  const [first] = list.cue;
  return (
    (!!first && "note" in first && /^Say nothing\b/i.test(first.note)) ||
    /^S\.(?: |$)/.test(words(list))
  );
};
/** "[At a school or a clinic, ... use these instead.]": other answers to the cue above. */
export const isInstead = (list: PageList) =>
  list.cue.length === 1 && !("say" in list.cue[0]!) && !isSilence(list);
/** What an "instead" cue, or a note on one, asks. */
export const asks = (bit: Bit) =>
  "blank" in bit ? bit.blank : "note" in bit ? bit.note : "";

export const listAt = (page: WrittenPage, at: number) =>
  page.parts.flatMap((part) => part.lists ?? []).find((list) => list.at === at);

/** The nth quote of a paragraph the page keeps as a note. */
export function quoteOf(
  page: WrittenPage,
  at: number,
  nth: number,
): string | undefined {
  const text = page.parts
    .flatMap((part) => part.notes)
    .find((note) => note.at === at)?.text;
  return text && [...text.matchAll(/"([^"]+)"/g)][nth - 1]?.[1];
}

/**
 * This person's line of a list, or the page's own safe words for it; null when
 * neither can be said.
 */
function lineOf(
  page: WrittenPage,
  list: PageList,
  line: number,
  meanings: Meanings,
  world: PageWorld,
): PageLine | null {
  const row = list.lines[line - 1];
  if (!row) return null;
  const said: PageLine = { ...row, who: THEM };
  const meaning = meanings(LINE, row.at);
  if (!meaning) return said;
  if (meaning.needs && holds(world, meaning.needs)) return said;
  const { safe } = meaning;
  if (!safe || (safe.needs && !holds(world, safe.needs))) return null;
  const at = paragraphOf(safe.at);
  const say = quoteOf(page, at, safe.quote);
  if (!say) throw new Error(`${page.code}:${at} has no quote ${safe.quote}.`);
  return { at, who: THEM, bits: [{ say }] };
}

/**
 * The exchange one list opens, in this person's lines; null when it can't be
 * had. `picks` is the part whose cues the player gets, when it isn't the one
 * that opens, less the ones they've `used` with this person.
 */
export function talkFrom(
  page: WrittenPage,
  opensAt: number,
  picksFrom: PagePart,
  used: (at: number) => boolean,
  line: number,
  meanings: Meanings,
  world: PageWorld,
): PageTalk | null {
  const lists = picksFrom.lists ?? [];
  const opening = listAt(page, opensAt);
  const opens = opening && lineOf(page, opening, line, meanings, world);
  if (!opens) return null;
  /** What a cue gets: its own list, the one used instead of it, or the one it points to. */
  const answer = (list: PageList): PageLine | null => {
    const next = lists[lists.indexOf(list) + 1];
    if (next && isInstead(next)) {
      const needs = meanings(asks(next.cue[0]!), next.at)?.needs;
      const instead = needs && holds(world, needs);
      if (instead === undefined) return null;
      if (instead) return lineOf(page, next, line, meanings, world);
    }
    const uses = list.cue
      .map((bit) => ("say" in bit ? undefined : meanings(asks(bit), list.at)))
      .find((meaning) => meaning?.uses)?.uses;
    const from = uses ? listAt(page, paragraphOf(uses)) : list;
    return from ? lineOf(page, from, line, meanings, world) : null;
  };
  const picks: PagePick[] = [];
  let silence: PageLine[] | null = null;
  for (const list of lists) {
    if (list.at === opensAt) continue;
    if (isSilence(list)) {
      const said = answer(list);
      silence = said && [said];
    } else if (isSaid(list) && !used(list.at)) {
      const said = answer(list);
      if (said)
        picks.push({ at: list.at, bits: unlabeled(list.cue), then: [said] });
    }
  }
  return { opens: [opens], picks, silence };
}

/** The voices a part is written in, as its page marks it or the part it sits under; none when it isn't marked. */
export function voicesOf(
  page: WrittenPage,
  part: PagePart,
): readonly number[] | undefined {
  for (const path = part.id.split(" / "); path.length; path.pop()) {
    const id = path.join(" / ");
    const voices = page.parts.find((row) => row.id === id)?.voices;
    if (voices) return voices;
  }
  return undefined;
}

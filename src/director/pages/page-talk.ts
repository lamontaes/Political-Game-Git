/**
 * Plays a page of written talk (page-format.ts).
 *
 * A page asks things of the game in its writer's words. Each asking has a
 * meaning in data/english/pages/facts.json: a fact to check, a blank to fill,
 * something seen, something to keep. A fact is true, false or not known, and
 * not known is never treated as false: the line that asked isn't said, and
 * neither are the words written for when it's false. A pick whose answer
 * can't be said isn't offered, and an exchange that can't open doesn't start.
 */
import type {
  Bit,
  PageLine,
  PagePart,
  PagePick,
  PageTalk,
  WrittenPage,
} from "./page-format";

/** What one asking means. Exactly what the game does with it, or why it can't. */
export interface Meaning {
  /** Facts that all have to be so; "!" in front for the other way. */
  readonly needs?: readonly string[];
  /** With `needs`: the words left when they aren't so, out of the same paragraph. */
  readonly otherwise?: string;
  /** For a blank: what fills it. */
  readonly fills?: string;
  /** With `fills`: the word before the note that the fill goes in place of ("Good morning. [Or afternoon, or evening.]"). */
  readonly over?: string;
  /** For a note that has these words left out when what it rests on isn't so or can't be told ("leave off 'out of that'"). */
  readonly without?: string;
  /** For a player's line answered as another cue is: that cue, by its paragraph. */
  readonly uses?: string;
  /**
   * For a line in a list: the page's own words for when `needs` isn't so or
   * can't be told. They're the writer's, for this one line, by their paragraph
   * and which of its quotes; and they can need something themselves.
   */
  readonly safe?: {
    readonly at: string;
    readonly quote: number;
    readonly needs?: readonly string[];
  };
  /** Seen or done, and shown as the page tells it; or only these words of it. */
  readonly shown?: true | string;
  /** What the game keeps when this is said. */
  readonly keeps?: string;
  /** The part that comes next. */
  readonly goes?: string;
  /** This is a lie when the fact isn't so, and is offered only then. */
  readonly lie?: string;
  /** Said to the builder; it changes nothing said. */
  readonly aside?: true;
  /** Something the game has no record of yet. What asks for it is never said. */
  readonly missing?: string;
  /** Something the game does keep, that nothing reads for the pages yet. Never said either. */
  readonly waits?: string;
}

export interface MeaningRow extends Meaning {
  /** The writer's words, as the page has them. */
  readonly says: string;
  /** Only in these places, "code:paragraph"; everywhere when not given. */
  readonly at?: readonly string[];
}

/** What a page reads about the world: undefined is not known. */
export interface PageWorld {
  fact(name: string): boolean | undefined;
  fill(name: string): string | undefined;
}

export interface Spoken {
  readonly at: number;
  /** Who says it; none when it's told. */
  readonly who?: string;
  readonly text: string;
}
export interface Offered {
  readonly at: number;
  readonly text: string;
  /** Something you do rather than say. */
  readonly act?: true;
  readonly lie?: true;
}
export interface Answered {
  readonly lines: readonly Spoken[];
  readonly keeps: readonly string[];
  /** Where the page goes next; none when the talk is over. */
  readonly goes?: string;
}

export type Meanings = (says: string, at: number) => Meaning | undefined;

/** The meanings that hold for one page, the ones for a single place first. */
export function meaningsFor(
  code: string,
  rows: readonly MeaningRow[],
): Meanings {
  const everywhere = new Map<string, Meaning>();
  const here = new Map<string, Meaning>();
  for (const row of rows)
    if (row.at)
      for (const place of row.at)
        here.set(`${place.replace(/#.*/, "")}|${row.says}`, row);
    else everywhere.set(row.says, row);
  return (says, at) =>
    here.get(`${code}:${at}|${says}`) ??
    everywhere.get(says) ??
    goesTo(says) ??
    undefined;
}

/** "(go to WHY NOT)" means the same on every page. */
function goesTo(says: string): Meaning | undefined {
  const name = /^go to ([A-Z][^.()]*)$/.exec(says)?.[1];
  return name ? { goes: name } : undefined;
}

/** All of the facts at once: false if any is, else not known if any isn't. */
export function holds(
  world: PageWorld,
  facts: readonly string[],
): boolean | undefined {
  let known: boolean | undefined = true;
  for (const name of facts) {
    const not = name.startsWith("!");
    const fact = world.fact(not ? name.slice(1) : name);
    if (fact === undefined) known = undefined;
    else if (fact === not) return false;
  }
  return known;
}

interface Said {
  readonly runs: { readonly told: boolean; text: string }[];
  readonly keeps: string[];
  goes?: string;
  lie?: true;
}

/** A line's words as they can be said now, or null when something it asks for isn't so or isn't known. */
function sayable(
  bits: readonly Bit[],
  at: number,
  meanings: Meanings,
  world: PageWorld,
): Said | null {
  const said: Said = { runs: [], keeps: [] };
  const put = (told: boolean, text: string) => {
    const last = said.runs.at(-1);
    if (last && last.told === told)
      said.runs[said.runs.length - 1] = { told, text: last.text + text };
    else said.runs.push({ told, text });
  };
  /** The words before a note, given up for others. */
  const instead = (runs: Said["runs"]) => {
    while (said.runs.length && !said.runs.at(-1)!.told) said.runs.pop();
    for (const run of runs) put(run.told, run.text);
  };
  for (const bit of bits) {
    if ("say" in bit) {
      put(false, bit.say);
      continue;
    }
    const says = "blank" in bit ? bit.blank : bit.note;
    const meaning = meanings(says, at);
    // A note that is only other words ("[If it isn't sunny: ...]") has no asking of its own.
    if (meaning?.without) {
      const last = said.runs.at(-1);
      if (!last?.text.includes(meaning.without)) return null;
      if (!meaning.needs || !holds(world, meaning.needs))
        last.text = last.text.replace(meaning.without, "");
      continue;
    }
    if (!meaning && !("note" in bit && !bit.note && bit.swaps)) return null;
    if (meaning?.missing || meaning?.waits) return null;
    if ("blank" in bit) {
      const text = meaning!.fills ? world.fill(meaning!.fills) : undefined;
      if (!text) return null;
      put(false, text);
      continue;
    }
    if (meaning?.over) {
      const word = world.fill(meaning.fills!);
      const last = said.runs.at(-1);
      if (!word || !last?.text.includes(meaning.over)) return null;
      last.text = last.text.replace(meaning.over, word);
      continue;
    }
    if (meaning?.keeps) said.keeps.push(meaning.keeps);
    if (meaning?.goes) said.goes = meaning.goes;
    if (meaning?.shown)
      put(true, meaning.shown === true ? bit.note : meaning.shown);
    if (meaning?.lie) {
      if (world.fact(meaning.lie) !== false) return null;
      said.lie = true;
    }
    const so = meaning?.needs ? holds(world, meaning.needs) : true;
    if (so === undefined) return null;
    if (!so && meaning!.otherwise) {
      instead([{ told: false, text: meaning!.otherwise }]);
      continue;
    }
    let swapped = false;
    for (const swap of bit.swaps ?? []) {
      const when = meanings(swap.when, at);
      const now = when?.needs
        ? holds(world, when.needs)
        : /^If not$/.test(swap.when) && meaning?.needs
          ? !so
          : undefined;
      if (now === undefined) return null;
      if (!now) continue;
      const other = sayable(swap.bits, at, meanings, world);
      if (!other) return null;
      instead(other.runs.map((run) => ({ ...run, text: unquoted(run.text) })));
      said.keeps.push(...other.keeps);
      swapped = true;
      break;
    }
    if (!so && !swapped) return null;
  }
  return said;
}

const unquoted = (text: string) => text.trim().replace(/^["“]|["”]$/g, "");
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

function spokenOf(line: PageLine, said: Said): Spoken[] {
  return said.runs
    .map(({ told, text }) => ({
      at: line.at,
      ...(told || !line.who ? {} : { who: line.who }),
      text: tidy(text),
    }))
    .filter((row) => row.text);
}

/** What a paragraph with no speaker, and a part's own conditions, go by in the list. */
export const TOLD = "(told)";
export const PART = "(part)";
/** What a line in a list goes by, for something the whole line rests on. */
export const LINE = "(line)";

/** Lines said one after another; null when one that has to be there can't be. */
function run(
  lines: readonly PageLine[],
  meanings: Meanings,
  world: PageWorld,
): Answered | null {
  const out: Spoken[] = [];
  const keeps: string[] = [];
  let goes: string | undefined;
  /** What a lead decided holds for all that follows it, up to the next lead. */
  let skipping = false;
  let missed = false;
  for (const line of lines) {
    if (!line.bits.length) continue;
    if (skipping && !line.lead) continue;
    skipping = false;
    // A paragraph nobody says is told only when it's marked as seen.
    if (!line.who && "say" in line.bits[0]!) {
      const told = meanings(TOLD, line.at);
      if (told?.aside) continue;
      if (!told?.shown) return null;
    }
    if (line.lead) {
      const lead = meanings(line.lead, line.at);
      if (lead?.aside === undefined) {
        const so = lead?.needs && holds(world, lead.needs);
        if (so === undefined) missed = true;
        if (!so) {
          skipping = true;
          continue;
        }
        // "Or, if it isn't about money:" is said in place of the line before,
        // and what that line kept and where it went go with it.
        if (/^or\b/i.test(line.lead)) {
          out.length = 0;
          keeps.length = 0;
          goes = undefined;
        }
      }
    }
    const said = sayable(line.bits, line.at, meanings, world);
    if (!said) return null;
    out.push(...spokenOf(line, said));
    keeps.push(...said.keeps);
    goes = said.goes ?? goes;
  }
  // An answer that depends on something nobody knows isn't an answer.
  if (!out.length && (missed || lines.some((line) => line.lead))) return null;
  return { lines: out, keeps, ...(goes ? { goes } : {}) };
}

export interface TalkView {
  readonly opens: Answered;
  readonly picks: readonly Offered[];
  /** Whether saying nothing gets an answer here. */
  readonly silence: boolean;
}

function offeredOf(
  pick: PagePick,
  meanings: Meanings,
  world: PageWorld,
): Offered | null {
  const said = sayable(pick.bits, pick.at, meanings, world);
  if (!said || !run(pick.then, meanings, world)) return null;
  const spoken = said.runs.filter((row) => !row.told && row.text.trim());
  const shown = spoken.length ? spoken : said.runs;
  const text = unquoted(tidy(shown.map((row) => row.text).join("")));
  if (!text) return null;
  return {
    at: pick.at,
    text,
    ...(spoken.length ? {} : { act: true as const }),
    ...(said.lie ? { lie: true as const } : {}),
  };
}

/** What a talk is now: who opens it and what can be said. Null when it can't be had. */
export function viewTalk(
  talk: PageTalk,
  meanings: Meanings,
  world: PageWorld,
): TalkView | null {
  const opens = run(talk.opens, meanings, world);
  if (!opens) return null;
  const picks = talk.picks.flatMap(
    (pick) => offeredOf(pick, meanings, world) ?? [],
  );
  if (talk.picks.length && !picks.length) return null;
  if (!talk.picks.length && !opens.lines.length) return null;
  return {
    opens,
    picks,
    silence: !!talk.silence && !!run(talk.silence, meanings, world),
  };
}

/** Say one of the picks, by its paragraph. Checked again as it's said. */
export function answerTalk(
  talk: PageTalk,
  at: number,
  meanings: Meanings,
  world: PageWorld,
): Answered | null {
  const pick = talk.picks.find((row) => row.at === at);
  if (!pick || !offeredOf(pick, meanings, world)) return null;
  const said = sayable(pick.bits, pick.at, meanings, world)!;
  const then = run(pick.then, meanings, world)!;
  const goes = then.goes ?? said.goes;
  return {
    lines: then.lines,
    keeps: [...said.keeps, ...then.keeps],
    ...(goes ? { goes } : {}),
  };
}

/** Say nothing, and hear what that gets. */
export function silentTalk(
  talk: PageTalk,
  meanings: Meanings,
  world: PageWorld,
): Answered | null {
  return talk.silence && run(talk.silence, meanings, world);
}

/** A piece's words as they can be said now. */
export function pieceText(
  bits: readonly Bit[],
  at: number,
  meanings: Meanings,
  world: PageWorld,
): readonly Spoken[] | null {
  const said = sayable(bits, at, meanings, world);
  return said && spokenOf({ at, who: "You", bits }, said);
}

/** The part a page's own words name: "SAID SO" is ".../ SAID SO". */
export function partNamed(
  page: WrittenPage,
  name: string,
): PagePart | undefined {
  const plain = (text: string) =>
    text.toUpperCase().replace(/[’']/g, "'").trim();
  return page.parts.find(
    (part) => plain(part.id.split(" / ").pop()!) === plain(name),
  );
}

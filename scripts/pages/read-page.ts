/**
 * Reads one writer's page into the game's own form (page-format.ts).
 *
 * Nothing is guessed and nothing is dropped quietly: every paragraph is a
 * line, a pick, a piece, a note or one named as left out, and `pageLines`
 * writes the page back out word for word, so a reading that lost or moved a
 * word shows up as a difference.
 */
import { createHash } from "node:crypto";
import type {
  Bit,
  NoteBit,
  PageLine,
  PageList,
  PagePart,
  PagePick,
  PagePiece,
  Swap,
  WrittenPage,
} from "../../src/director/pages/page-format";

type Open<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? U[] : T[K];
};
type OpenTalk = {
  opens: PageLine[];
  picks: (Omit<PagePick, "then"> & { then: PageLine[] })[];
  silence: PageLine[] | null;
};
type OpenList = Omit<PageList, "lines"> & { lines: PageLine[] };
type OpenPart = Omit<Open<PagePart>, "talks" | "lists"> & {
  talks: OpenTalk[];
  lists: OpenList[];
};

/** Headings over paragraphs that say how the page was tried, not what is said. */
const LEFT_HEADINGS = /^TRIED IT OUT\b/;
/** A bracket that asks something of the game, rather than naming a blank to fill. */
const ASKS =
  /^(Needs|Only|If|Use|Leave|Take|Start|For a|It's|Keep|Not|Or|Unless|Once|When|The game|next time)\b/;
/** Where a note gives other words to say: 'If not: "..."'. */
const SWAP = /(?:^|\s)((?:If|Or if|Otherwise)\b[^:"“()]*): ?(?=["“(])/g;
const NAME =
  /(?:[A-Z][A-Za-z'’]*(?: [A-Za-z'’]+){0,5}|\[[^\]]{1,40}\])(?: \([^)]*\))?/
    .source;
const SPEAKER = new RegExp(`^(${NAME}): `);
/** What stands where a speaker's name would, and isn't one. */
const NOT_A_SPEAKER =
  /^(If|Or|Plain|Has|What|Don['’]t|Goes|Use|Needs|When|Nobody|A few|A lot|Only|More|Less|It['’]s|It isn['’]t|There['’]s)\b|\b(?:are|is|remember)$/;
const THE_ONES = /^(Them|You|Him|Her)$/;

/** Where the page says which way of talking a part is written in. */
const VOICE = /^Voices?:? ((?:\d+(?:,? (?:or|and) |, )?)+)\.?$/i;

/** Splits text into what is said, what is blank and what is noted. */
export function bitsOf(text: string): Bit[] {
  const bits: Bit[] = [];
  let said = "";
  const flush = () => {
    if (said) bits.push({ say: said });
    said = "";
  };
  for (let i = 0; i < text.length; i++) {
    const open = text[i]!;
    if (open !== "(" && open !== "[") {
      said += open;
      continue;
    }
    const close = open === "(" ? ")" : "]";
    let depth = 0;
    let end = i;
    for (; end < text.length; end++) {
      if (text[end] === open) depth++;
      else if (text[end] === close && --depth === 0) break;
    }
    if (end >= text.length) {
      said += open;
      continue;
    }
    const inside = text.slice(i + 1, end);
    flush();
    if (open === "[" && !ASKS.test(inside)) bits.push({ blank: inside });
    else bits.push(noteOf(inside, open));
    i = end;
  }
  flush();
  return bits;
}

function noteOf(inside: string, mark: "(" | "["): NoteBit {
  const cuts = [...inside.matchAll(SWAP)];
  if (!cuts.length) return { note: inside, mark };
  const swaps: Swap[] = cuts.map((cut, n) => {
    const from = cut.index + cut[0].length;
    return {
      when: cut[1]!,
      bits: bitsOf(inside.slice(from, cuts[n + 1]?.index ?? inside.length)),
    };
  });
  return { note: inside.slice(0, cuts[0]!.index), mark, swaps };
}

/** A note's own words, back as the document has them. */
export function wordsOf(bits: readonly Bit[]): string {
  return bits
    .map((bit) => {
      if ("say" in bit) return bit.say;
      if ("blank" in bit) return `[${bit.blank}]`;
      const inside =
        bit.note +
        (bit.swaps ?? [])
          .map(
            (swap, n) =>
              `${n || bit.note ? " " : ""}${swap.when}: ${wordsOf(swap.bits)}`,
          )
          .join("");
      return bit.mark === "(" ? `(${inside})` : `[${inside}]`;
    })
    .join("");
}

/** A paragraph cut where another speaker starts: 'You: Yes. Them: Okay.' */
function linesOf(at: number, text: string): PageLine[] | null {
  // '(They look around.) Them: No.': what's seen first, and then what's said.
  const seen = /^((?:\([^()]*\) )+)(?=(?:Them|You|Him|Her): )/.exec(text);
  if (seen)
    return [
      { at, bits: bitsOf(seen[1]!.trimEnd()) },
      ...linesOf(at, text.slice(seen[0].length))!,
    ];
  // A direction in its own sentences can precede the speaker in the same paragraph.
  const direction = /^(You [^:()[\]]+\.) (?=Them: )/.exec(text);
  if (direction)
    return [
      told(at, direction[1]!),
      ...linesOf(at, text.slice(direction[0].length))!,
    ];
  let rest = text;
  let lead: string | undefined;
  const first = SPEAKER.exec(rest);
  const twice =
    first &&
    /^(?:Them|You|Him|Her|The one counting): /.test(
      rest.slice(first[0].length),
    );
  if (!first || twice || NOT_A_SPEAKER.test(first[1]!)) {
    // 'If they like you: Them: ...': what comes first is a condition.
    const cut =
      /^([^"“([]*?): (?=(?:Them|You|Him|Her|The one counting): )/.exec(rest) ??
      /^(or) (?=(?:Them|You|Him|Her|The one counting): )/.exec(rest);
    if (!cut) return null;
    lead = cut[1]!;
    rest = rest.slice(cut[0].length);
  }
  const lines: PageLine[] = [];
  while (rest) {
    const who = SPEAKER.exec(rest)?.[1];
    if (!who) return null;
    const body = rest.slice(who.length + 2);
    const next = nextSpeaker(body);
    lines.push({
      at,
      who,
      ...(lead ? { lead } : {}),
      bits: bitsOf(next < 0 ? body : body.slice(0, next)),
    });
    lead = undefined;
    rest = next < 0 ? "" : body.slice(next + 1);
  }
  return lines;
}

/** Where in a line the next speaker starts, outside any bracket; -1 for nowhere. */
function nextSpeaker(body: string): number {
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (!depth && c === " " && i) {
      const who = /^ (Them|You|Him|Her): /.exec(body.slice(i));
      if (who && THE_ONES.test(who[1]!)) return i;
    }
  }
  return -1;
}

/** A line nobody says: 'If you ask: (She laughs.)' has its condition first. */
function told(at: number, line: string): PageLine {
  const cut =
    /^((?:If|Or|Otherwise|Nobody|A few|A lot|Only)\b[^:"“([]*): ?(?=.)/.exec(
      line,
    );
  return cut
    ? { at, lead: cut[1]!, bits: bitsOf(line.slice(cut[0].length)) }
    : { at, bits: bitsOf(line) };
}

const PIECE = /^((?:\d+\. )?[A-Z][A-Z0-9'’,\- ]{2,})\. (.+)$/;
const PICK = /^(\d+)\. (.*)$/;
const PICK_BULLET = /^- You: (.*)$/;
const SILENCE = /^If you say nothing:(?: (.*))?$/;

const BULLET = /^- (?!You: )/;
/** A paragraph with a list right under it, unless it's a line somebody says. */
function isCue(line: string, next: string | undefined): boolean {
  if (!next || !BULLET.test(next) || BULLET.test(line)) return false;
  const who = SPEAKER.exec(line)?.[1];
  return (
    !(who && THE_ONES.test(who)) &&
    ![PIECE, PICK, SILENCE].some((other) => other.test(line))
  );
}

export function readPage(
  code: string,
  lines: readonly string[],
  leave: readonly number[] = [],
  text = "",
): WrittenPage {
  const parts: OpenPart[] = [];
  const left: number[] = [];
  const path: string[] = [];
  let part: OpenPart | null = null;
  let talk: OpenTalk | null = null;
  let into: PageLine[] | null = null;
  let leftSection = 0;
  let list: OpenList | null = null;

  const startTalk = () => {
    talk = { opens: [], picks: [], silence: null };
    part!.talks.push(talk);
    into = talk.opens;
  };
  /** Whether more picks come before the next heading: then what's here opens them. */
  const picksAhead = (from: number) => {
    for (let i = from + 1; i < lines.length; i++) {
      if (lines[i]!.startsWith("#")) return false;
      if (PICK.test(lines[i]!) || PICK_BULLET.test(lines[i]!)) return true;
    }
    return false;
  };
  lines.forEach((line, index) => {
    const at = index + 1;
    const heading = /^(#+) (.*)$/.exec(line);
    const under = list;
    list = null;
    if (heading) {
      const level = heading[1]!.length;
      path.length = level - 1;
      path[level - 1] = heading[2]!;
      if (!leftSection || level <= leftSection)
        leftSection = LEFT_HEADINGS.test(heading[2]!) ? level : 0;
      if (leftSection) {
        left.push(at);
        return;
      }
      part = {
        id: path.filter(Boolean).join(" / "),
        at,
        level,
        notes: [],
        talks: [],
        pieces: [],
        lists: [],
      };
      parts.push(part);
      talk = null;
      into = null;
      return;
    }
    if (!part || leftSection || leave.includes(at)) {
      left.push(at);
      return;
    }
    const voices = VOICE.exec(line)?.[1]?.match(/\d+/g);
    if (voices) {
      part.voices = voices.map(Number);
      part.notes.push({ at, text: line });
      return;
    }
    if (under && BULLET.test(line)) {
      const text = line.slice(2);
      // Quoted, or the page's own mark for saying nothing: the player's turn,
      // and what's under it answers that.
      if (/^["“]/.test(text) || /^S\.(?: |$)/.test(text)) {
        list = { at, bullet: true, cue: bitsOf(text), lines: [] };
        part.lists.push(list);
      } else {
        under.lines.push({ at, bits: bitsOf(text) });
        list = under;
      }
      return;
    }
    if (!talk && isCue(line, lines[index + 1])) {
      list = { at, cue: bitsOf(line), lines: [] };
      part.lists.push(list);
      return;
    }
    const piece = PIECE.exec(line);
    if (piece) {
      part.pieces.push({ at, name: piece[1]!, bits: bitsOf(piece[2]!) });
      return;
    }
    const pick = PICK.exec(line);
    const bullet = pick ? null : PICK_BULLET.exec(line);
    if (pick || bullet) {
      // A pick numbered one starts a new exchange when this one has its picks.
      if (
        !talk ||
        (talk as OpenTalk).silence ||
        (pick?.[1] === "1" && (talk as OpenTalk).picks.length)
      )
        startTalk();
      const row = {
        at,
        bits: bitsOf(pick ? pick[2]! : bullet![1]!),
        then: [] as PageLine[],
      };
      talk!.picks.push(row);
      into = row.then;
      return;
    }
    const silence = SILENCE.exec(line);
    if (silence) {
      if (!talk || (talk as OpenTalk).silence) startTalk();
      const open = talk! as OpenTalk;
      open.silence = [];
      into = open.silence;
      if (silence[1])
        into.push(
          ...(linesOf(at, silence[1]) ?? [{ at, bits: bitsOf(silence[1]) }]),
        );
      else into.push({ at, bits: [] });
      return;
    }
    // '[the office]: ...' before any talk says what a blank is, and is a note.
    const said = !talk && line.startsWith("[") ? null : linesOf(at, line);
    if (said) {
      // Words after the silence is answered belong to the next exchange.
      if (
        !talk ||
        (silenceDone(talk) && (picksAhead(index) || said[0]!.lead?.length))
      )
        startTalk();
      const to = answerTo(said[0]!);
      const pick = to && (talk as OpenTalk | null)?.picks[to - 1];
      (pick ? pick.then : into!).push(...said);
      return;
    }
    // Inside a talk, a paragraph nobody says is told, in its place.
    const open = talk as OpenTalk | null;
    if (open && into && (open.picks.length || /^[(]/.test(line))) {
      if (silenceDone(open) && picksAhead(index)) startTalk();
      into.push(told(at, line));
      return;
    }
    // A section note can name its opening voices inline. Stop before
    // instructions about later parts or cross-references to other pages.
    const mark =
      /\[Way of talking(?:, by its number on HOW SOMEBODY TALKS\. (?:START|FIVE))?: (\d+), [A-Z ]+(?:, or (\d+), [A-Z ]+)?[.,]/.exec(
        line,
      );
    if (mark) part.voices = mark.slice(1).filter(Boolean).map(Number);
    part.notes.push({ at, text: line });
  });
  const page = {
    code,
    text,
    paragraphs: lines.length,
    left,
    parts: parts.map(({ lists, ...part }) => ({
      ...part,
      ...(lists.length ? { lists } : {}),
    })) as unknown as PagePart[],
  };
  return { ...page, prints: printsOf(page) };
}

/** The pick an answer names, 'Them: (to 2) Name one.', counted from one. */
function answerTo(line: PageLine): number {
  const first = line.bits[0];
  const to = first && "note" in first && /^to (\d+)$/.exec(first.note);
  return to ? Number(to[1]) : 0;
}

const silenceDone = (talk: OpenTalk) =>
  (talk.silence ?? []).some((line) => line.bits.length);

/** The page written back out, paragraph by paragraph; left-out ones are null. */
export function pageLines(
  page: Pick<WrittenPage, "paragraphs" | "parts">,
): (string | null)[] {
  const out: (string | null)[] = Array.from(
    { length: page.paragraphs },
    () => null,
  );
  const put = (at: number, text: string) => {
    const had = out[at - 1];
    out[at - 1] = had === null ? text : `${had} ${text}`;
  };
  const line = (row: PageLine) =>
    (row.lead ? `${row.lead}${row.lead === "or" ? "" : ":"} ` : "") +
    (row.who ? `${row.who}: ` : "") +
    wordsOf(row.bits);
  for (const part of page.parts) {
    put(part.at, `${"#".repeat(part.level)} ${part.id.split(" / ").pop()}`);
    for (const note of part.notes) put(note.at, note.text);
    for (const piece of part.pieces) put(piece.at, piecewords(piece));
    for (const list of part.lists ?? []) {
      put(list.at, (list.bullet ? "- " : "") + wordsOf(list.cue));
      for (const row of list.lines) put(row.at, `- ${line(row)}`);
    }
    for (const talk of part.talks) {
      for (const row of talk.opens) put(row.at, line(row));
      talk.picks.forEach((pick, n) => {
        put(pick.at, `${n + 1}. ${wordsOf(pick.bits)}`);
        for (const row of pick.then) put(row.at, line(row));
      });
      talk.silence?.forEach((row, n) => {
        put(
          row.at,
          n === 0
            ? `If you say nothing:${row.bits.length ? ` ${line(row)}` : ""}`
            : line(row),
        );
      });
    }
  }
  return out;
}
const piecewords = (piece: PagePiece) =>
  `${piece.name}. ${wordsOf(piece.bits)}`;

export interface Difference {
  readonly at: number;
  readonly wrote: string;
  readonly read: string | null;
}
/** Every paragraph that doesn't come back as the writer wrote it. */
export function differences(
  page: WrittenPage,
  lines: readonly string[],
): Difference[] {
  const back = pageLines(page);
  const plain = (text: string) =>
    text.replace(/^- You: /, "").replace(/^\d+\. /, "");
  return lines.flatMap((wrote, index) => {
    const at = index + 1;
    if (page.left.includes(at)) return [];
    const read = back[index]!;
    const same =
      read !== null &&
      (read === wrote ||
        read.replace(/^\d+\. /, "") === plain(wrote) ||
        plain(read) === plain(wrote));
    return same ? [] : [{ at, wrote, read }];
  });
}

/** Each paragraph's fingerprint, from the words the page keeps. */
export function printsOf(page: Omit<WrittenPage, "prints">): (string | null)[] {
  return pageLines(page).map((text) =>
    text === null
      ? null
      : createHash("sha256").update(text).digest("hex").slice(0, 8),
  );
}

/**
 * What's wrong with the written pages, if anything. A page goes in the game
 * only when every asking on it has a meaning, every fact it names is one the
 * list describes, and nothing is said in place of something not known.
 */
import type {
  Bit,
  PageLine,
  PagePart,
  WrittenPage,
} from "../../src/director/pages/page-format";
import {
  asks,
  isInstead,
  isSaid,
  isSilence,
  listAt,
  paragraphOf,
  quoteOf,
  voicesOf,
} from "../../src/director/pages/page-lists";
import {
  LINE,
  meaningsFor,
  partNamed,
  PART,
  TOLD,
  type MeaningRow,
} from "../../src/director/pages/page-talk";
import { printsOf, wordsOf } from "./read-page";

export interface FactList {
  readonly facts: Readonly<Record<string, string>>;
  readonly fills: Readonly<Record<string, string>>;
  readonly subjects: Readonly<Record<string, string>>;
  /** The rules a page can say cost next to nothing. */
  readonly cheapRules: readonly string[];
  readonly rows: readonly MeaningRow[];
}
export interface Refused {
  readonly pages: readonly string[];
  readonly parts: Readonly<Record<string, readonly string[]>>;
}

/** Words that tell the game to say something when it doesn't know. */
const STAND_IN =
  /\bif the game (?:doesn['’]t|does not|can['’]t|didn['’]t) (?:know|have|keep|say|tell)\b[^.]*?(?:[,:] ?(?:say|use|it['’]s|just|go with|then)\b|: ?["“])/i;
const SIDE = /^(MORE|LESS|FOR|AGAINST|IF (IT|THEY|WE)\b.*\bALREADY)\b/;
/** Left over from the page's own directions, and not something a person says. */
const DIRECTION =
  /\bLIE\b|\bNeeds:|next time:|\bgo to [A-Z]{2}|\b(?:Them|You|Him|Her): ["“A-Z]/;

export interface Asking {
  readonly at: number;
  readonly says: string;
  readonly part: PagePart;
}

/** Every asking in the parts of a page that are said. */
export function askings(page: WrittenPage): Asking[] {
  const out: Asking[] = [];
  for (const part of page.parts) {
    const ask = (at: number, says: string) => out.push({ at, says, part });
    const bits = (at: number, all: readonly Bit[]) => {
      for (const bit of all) {
        if ("blank" in bit) ask(at, bit.blank);
        else if ("note" in bit) {
          if (bit.note) ask(at, bit.note);
          for (const swap of bit.swaps ?? []) {
            if (swap.when !== "If not") ask(at, swap.when);
            bits(at, swap.bits);
          }
        }
      }
    };
    const line = (row: PageLine) => {
      if (row.lead) ask(row.at, row.lead);
      if (!row.who && row.bits[0] && "say" in row.bits[0]) ask(row.at, TOLD);
      bits(row.at, row.bits);
    };
    for (const talk of part.talks) {
      talk.opens.forEach(line);
      for (const pick of talk.picks) {
        bits(pick.at, pick.bits);
        pick.then.forEach(line);
      }
      talk.silence?.forEach(line);
    }
    for (const piece of part.pieces) bits(piece.at, piece.bits);
  }
  return out;
}

export function pageFaults(
  page: WrittenPage,
  list: FactList,
  refused: Refused,
): string[] {
  const { code } = page;
  if (refused.pages.includes(code)) return [`${code} is out, for good.`];
  const faults: string[] = [];
  const subjects = new Set(
    Object.keys(list.subjects).map((place) => place.split("#")[0]),
  );
  const means = meaningsFor(code, list.rows);
  const partMeaning = (part: PagePart) => {
    for (let at: PagePart | undefined = part; at; at = above(page, at)) {
      const meaning = means(PART, at.at);
      if (meaning) return meaning;
    }
    return undefined;
  };
  const waiting = (part: PagePart) =>
    !!(partMeaning(part)?.missing || partMeaning(part)?.waits);
  for (const part of page.parts) {
    const name = part.id.split(" / ").pop()!;
    if (refused.parts[code]?.some((out) => name.startsWith(out)))
      faults.push(`${code}:${part.at} "${name}" is out.`);
    if (part.talks.length && !partMeaning(part))
      faults.push(`${code}:${part.at} nothing says when "${name}" can happen.`);
    for (const piece of part.pieces)
      if (!SIDE.test(piece.name) && subjects.has(`${code}:${part.at}`))
        if (!/^IF SOMEBODY ASKS/.test(piece.name))
          faults.push(`${code}:${piece.at} "${piece.name}" has no side.`);
    for (const talk of part.talks)
      for (const row of [
        ...talk.opens,
        ...talk.picks.flatMap((pick) => [pick, ...pick.then]),
        ...(talk.silence ?? []),
      ])
        for (const bit of row.bits)
          if ("say" in bit && DIRECTION.test(bit.say))
            faults.push(`${code}:${row.at} a direction would be said aloud.`);
  }
  for (const { at, says, part } of askings(page)) {
    if (STAND_IN.test(says))
      faults.push(`${code}:${at} says something when the game doesn't know.`);
    if (waiting(part)) continue;
    const meaning = means(says, at);
    if (!meaning) {
      faults.push(
        `${code}:${at} asks for "${says}", and nothing says what that is.`,
      );
      continue;
    }
    if (meaning.goes && !partNamed(page, meaning.goes))
      faults.push(`${code}:${at} goes to "${meaning.goes}", which isn't here.`);
    if (meaning.otherwise && !paragraph(page, at).includes(meaning.otherwise))
      faults.push(`${code}:${at} says words the paragraph doesn't have.`);
    if (typeof meaning.shown === "string" && !says.includes(meaning.shown))
      faults.push(`${code}:${at} shows words the paragraph doesn't have.`);
  }
  return faults;
}

/** What a spot row says (src/director/data/spots.json), as this check reads it. */
export interface Spot {
  readonly key: string;
  readonly page: string;
  readonly part: string;
  readonly opens?: string;
  readonly picks?: string;
  readonly line?: string;
  readonly does?: string;
  readonly is?: readonly string[];
  readonly when: readonly string[];
  readonly leaveOut?: readonly string[];
  readonly stopsAt?: readonly string[];
  readonly keeps?: Readonly<Record<string, readonly string[]>>;
}

/** Every asking in a part's lists: on its cues and on its lines. */
const listAskings = (part: PagePart) =>
  (part.lists ?? []).flatMap((list) => [
    ...(isSilence(list) && !list.bullet
      ? []
      : list.cue.map((bit) => ({ at: list.at, says: asks(bit) }))),
    ...list.lines.flatMap(({ at, bits }) =>
      bits.map((bit) => ({ at, says: asks(bit) })),
    ),
  ]);

/** What would stop a spot's page from being said right, or make it say something wrong. */
export function spotFaults(
  spot: Spot,
  pages: readonly WrittenPage[],
  list: FactList,
  refused: Refused,
  ways: number,
  work: Readonly<Record<string, readonly string[]>>,
): string[] {
  const page = pages.find((row) => row.code === spot.page);
  if (!page) return [`${spot.key}: ${spot.page} isn't in the game.`];
  if (refused.pages.includes(page.code)) return [`${spot.key}: it's out.`];
  const faults: string[] = [];
  const known = new Map([[page.code, page]]);
  const say = (fault: string) => faults.push(`${spot.key}: ${fault}`);
  for (const place of [
    spot.part,
    ...(spot.opens ? [spot.opens] : []),
    ...(spot.picks ? [spot.picks] : []),
    ...(spot.leaveOut ?? []),
    ...(spot.stopsAt ?? []),
    ...Object.values(spot.keeps ?? {}).flat(),
  ]) {
    const wrong = moved(place, known);
    if (wrong) say(wrong);
  }
  for (const name of [...(spot.is ?? []), ...spot.when])
    if (!list.facts[name.replace(/^!/, "")]) say(`"${name}" isn't a fact.`);
  if (spot.does && !work[spot.does]?.length)
    say(`"${spot.does}" is no work on the list.`);
  const part = page.parts.find((row) => row.at === paragraphOf(spot.part));
  if (!part) return [...faults, `${spot.key}: no part starts there.`];
  if (spot.line === "page") {
    const voices = voicesOf(page, part);
    if (!voices)
      say(`${page.code}:${part.at} isn't marked with a voice, so it's quiet.`);
    if (voices?.some((voice) => !(voice >= 1 && voice <= ways)))
      say("nobody talks one of those ways.");
  }
  const means = meaningsFor(page.code, list.rows);
  for (const place of spot.stopsAt ?? [])
    if (page.parts.find((row) => row.at === paragraphOf(place))?.talks.length)
      say(`${place} is in the game now, so the talk doesn't stop there.`);
  if (!spot.opens) {
    if (!part.talks.length) say("nobody says anything in that part.");
    return faults;
  }
  const lists = part.lists ?? [];
  if (!lists.some((row) => row.at === paragraphOf(spot.opens!)))
    say("the list it opens on isn't in that part.");
  if (
    spot.picks &&
    !page.parts.some(
      (row) => row.at === paragraphOf(spot.picks!) && row.lists?.some(isSaid),
    )
  )
    say("there's nothing to say in the part its picks come from.");
  if (!means(PART, part.at)) say("nothing says when that part can happen.");
  for (const row of lists) {
    const lead = row.cue.map((bit) => means(asks(bit), row.at)?.uses);
    if (spot.line !== "voice" || lead.some(Boolean)) continue;
    // A cue that's never opened on, said or answered is a note to the builder.
    const used =
      row.at === paragraphOf(spot.opens) ||
      isSaid(row) ||
      isSilence(row) ||
      isInstead(row);
    if (used && row.lines.length && row.lines.length !== ways)
      say(`${page.code}:${row.at} has ${row.lines.length} lines, not ${ways}.`);
    for (const { at, bits } of row.lines)
      for (const bit of bits)
        if ("say" in bit && DIRECTION.test(bit.say))
          say(`${page.code}:${at} a direction would be said aloud.`);
  }
  for (const { at, says } of listAskings(part))
    if (says && !means(says, at))
      say(
        `${page.code}:${at} asks for "${says}", and nothing says what that is.`,
      );
  return faults;
}

/** The part a part sits under, by its headings. */
function above(page: WrittenPage, part: PagePart): PagePart | undefined {
  const id = part.id.split(" / ").slice(0, -1).join(" / ");
  return id ? page.parts.find((row) => row.id === id) : undefined;
}

function paragraph(page: WrittenPage, at: number): string {
  const words: string[] = [];
  const add = (row: { at: number; bits: readonly Bit[] }) => {
    if (row.at === at) words.push(wordsOf(row.bits));
  };
  for (const part of page.parts) {
    part.pieces.forEach(add);
    for (const talk of part.talks) {
      talk.opens.forEach(add);
      talk.silence?.forEach(add);
      for (const pick of talk.picks) {
        add(pick);
        pick.then.forEach(add);
      }
    }
  }
  return words.join(" ");
}

/** What's wrong with the list itself. */
export function listFaults(
  list: FactList,
  pages: readonly WrittenPage[],
): string[] {
  const faults: string[] = [];
  const known = new Map(pages.map((page) => [page.code, page]));
  const asked = new Set(
    pages.flatMap((page) =>
      [...askings(page), ...page.parts.flatMap(listAskings)].flatMap((row) => [
        row.says,
        `${page.code}:${row.at}|${row.says}`,
      ]),
    ),
  );
  const listLines = new Set(
    pages.flatMap((page) =>
      page.parts.flatMap((part) =>
        (part.lists ?? []).flatMap((row) =>
          row.lines.map((line) => `${page.code}:${line.at}`),
        ),
      ),
    ),
  );
  for (const place of Object.keys(list.subjects)) {
    const wrong = moved(place, known);
    if (wrong) faults.push(`The subject at ${place}: ${wrong}`);
  }
  for (const row of list.rows) {
    const where = `"${row.says}"${row.at ? ` at ${row.at.join(", ")}` : ""}`;
    const { safe } = row;
    for (const place of [
      ...(safe ? [safe.at] : []),
      ...(row.uses ? [row.uses] : []),
    ]) {
      const wrong = moved(place, known);
      const page = known.get(place.split(":")[0]!);
      if (wrong || !page) faults.push(`${where}: ${wrong ?? "no such page"}`);
      else if (place === row.uses) {
        if (!listAt(page, paragraphOf(place))?.lines.length)
          faults.push(`${where} is answered by a list that isn't there.`);
      } else if (!quoteOf(page, paragraphOf(place), safe!.quote))
        faults.push(`${where} has a safe line the page doesn't.`);
    }
    for (const name of [
      ...(row.needs ?? []),
      ...(safe?.needs ?? []),
      ...(row.lie ? [row.lie] : []),
    ])
      if (!list.facts[name.replace(/^!/, "")])
        faults.push(`${where} needs "${name}", which isn't on the list.`);
    if (row.fills && !list.fills[row.fills])
      faults.push(
        `${where} is filled by "${row.fills}", which isn't on the list.`,
      );
    const kinds = Object.keys(row).filter(
      (key) => !["says", "at", "safe", "without"].includes(key),
    );
    if (!kinds.length) faults.push(`${where} says nothing.`);
    if ((row.missing || row.waits) && kinds.length > 1)
      faults.push(`${where} is missing, so it can't mean something too.`);
    if (row.otherwise && !row.needs)
      faults.push(`${where} has other words and no fact to choose by.`);
    for (const place of row.at ?? []) {
      const wrong = moved(place, known);
      if (wrong) faults.push(`${where}: ${wrong}`);
    }
    const isName =
      row.says === PART ||
      (row.says === LINE &&
        !!row.at?.every((place) => listLines.has(place.split("#")[0]!))) ||
      pages.some((page) =>
        page.parts.some((part) =>
          part.pieces.some((piece) => piece.name === row.says),
        ),
      );
    if (
      !isName &&
      !(row.at
        ? row.at.every((place) =>
            asked.has(`${place.split("#")[0]}|${row.says}`),
          )
        : asked.has(row.says))
    )
      faults.push(`${where} isn't asked anywhere.`);
  }
  return faults;
}

/** Exchanges with more than four things to say, a lie not counted. */
export function crowded(page: WrittenPage): number[] {
  return page.parts.flatMap((part) =>
    part.talks.flatMap((talk) =>
      talk.picks.filter((pick) => !/\(LIE\b/.test(wordsOf(pick.bits))).length >
      4
        ? [talk.picks[0]!.at]
        : [],
    ),
  );
}

/** What's wrong with an address, if its words aren't the ones it was written for. */
function moved(
  address: string,
  pages: ReadonlyMap<string, WrittenPage>,
): string | null {
  const [place, print] = address.split("#");
  const [code, at] = place!.split(":");
  const page = pages.get(code!);
  if (!page || !(Number(at) >= 1 && Number(at) <= page.paragraphs))
    return `${address} is in no page here.`;
  const now = page.prints[Number(at) - 1];
  return print === now
    ? null
    : `the words at ${place} aren't the ones this was written for (now ${now}).`;
}

/** Paragraphs whose words were changed here and not brought in from the page. */
export function printFaults(page: WrittenPage): string[] {
  const now = printsOf(page);
  return now.flatMap((print, index) =>
    print === page.prints[index] || page.left.includes(index + 1)
      ? []
      : [`${page.code}:${index + 1} isn't what the writer wrote.`],
  );
}

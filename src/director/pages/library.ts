/** The written pages the game has, and what their askings mean. */
import { P } from "../../core2/parameters";
import type { PagePart, WrittenPage } from "./page-format";
import {
  meaningsFor,
  PART,
  type Meaning,
  type MeaningRow,
  type Meanings,
} from "./page-talk";
import B006b from "../../../data/english/pages/B006b.json" with { type: "json" };
import B008c from "../../../data/english/pages/B008c.json" with { type: "json" };
import B013 from "../../../data/english/pages/B013.json" with { type: "json" };
import list from "../../../data/english/pages/facts.json" with { type: "json" };

const PAGES = new Map(
  ([B006b, B008c, B013] as unknown as WrittenPage[]).map((page) => [
    page.code,
    page,
  ]),
);
/** What each part about a subject is about, by the part's address. */
export const SUBJECTS = list.subjects as Readonly<Record<string, string>>;
/** How many things can be picked from at a time. */
export const AT_ONCE = list.atOnce;
/** The rules that cost a government next to nothing to have. */
export const CHEAP_RULES: ReadonlySet<string> = new Set(list.cheapRules);
const meanings = new Map<string, Meanings>();

export function writtenPage(code: string): WrittenPage {
  const page = PAGES.get(code);
  if (!page) throw new Error(`No written page ${code}.`);
  return page;
}

export function pageMeanings(code: string): Meanings {
  let kept = meanings.get(code);
  if (!kept)
    meanings.set(
      code,
      (kept = meaningsFor(code, list.rows as readonly MeaningRow[])),
    );
  return kept;
}

/** When a part can happen: its own condition, or the one of the part it sits under. */
export function partCondition(
  page: WrittenPage,
  part: PagePart,
): Meaning | undefined {
  const own = pageMeanings(page.code)(PART, part.at);
  if (own) return own;
  const above = part.id.split(" / ").slice(0, -1).join(" / ");
  const parent = above && page.parts.find((row) => row.id === above);
  return parent ? partCondition(page, parent) : undefined;
}

/**
 * A paragraph by its address: the page's code, its number, and the
 * fingerprint of its words ("B006b:19#1a2b3c4d"). It stops where the words
 * there now aren't the ones the address was written for.
 */
export function placeAt(address: string): { page: string; at: number } {
  const [place, print] = address.split("#");
  const [page, at] = place!.split(":");
  const now = writtenPage(page!).prints[Number(at) - P.one];
  if (!print || now !== print)
    throw new Error(`${address} has other words now (${now}).`);
  return { page: page!, at: Number(at) };
}

/** The address of a paragraph, for a record of what was said. */
export function addressOf(page: string, at: number): string {
  return `${page}:${at}#${writtenPage(page).prints[at - P.one]}`;
}

export function partAt(code: string, at: number): PagePart {
  const part = writtenPage(code).parts.find((row) => row.at === at);
  if (!part) throw new Error(`No part of ${code} starts at ${at}.`);
  return part;
}

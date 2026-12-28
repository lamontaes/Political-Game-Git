/**
 * The written pages: nothing on one goes unread, nothing it asks for goes
 * unanswered, and nothing is said in place of what the game doesn't know
 * (owner, Dec 28: "No fucking fallbacks. No putbacks.").
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  crowded,
  listFaults,
  pageFaults,
  printFaults,
  type FactList,
  type Refused,
} from "../../scripts/pages/check";
import { differences, readPage } from "../../scripts/pages/read-page";
import type { WrittenPage } from "../../src/director/pages/page-format";

const DIR = join(import.meta.dirname, "..", "..", "data", "english", "pages");
const read = <T>(name: string) =>
  JSON.parse(readFileSync(join(DIR, name), "utf8")) as T;
const NOT_PAGES = new Set(["facts.json", "refused.json"]);
const list = read<FactList>("facts.json");
const refused = read<Refused>("refused.json");
const pages = readdirSync(DIR)
  .filter((name) => name.endsWith(".json") && !NOT_PAGES.has(name))
  .map((name) => read<WrittenPage>(name));

/** A small page, so each fault can be put in it by hand. */
const SMALL = [
  "Written new.",
  "# AT THE DOOR",
  "Them: Is it you? [Needs: they've met you.]",
  '1. "It is."',
  "Them: (They laugh.) Come in.",
  '2. "Who?"',
  "Them: Never mind. (go to LATER ON)",
  "If you say nothing:",
  "Them: Well.",
  "## LATER ON",
  "Them: You came back.",
];
const at = (paragraph: number) =>
  `X001:${paragraph}#${readPage("X001", SMALL).prints[paragraph - 1]}`;
const smallList = (rows: FactList["rows"] = []): FactList => ({
  facts: { "them.met": "They've met." },
  fills: {},
  subjects: {},
  cheapRules: [],
  rows: [
    { says: "(part)", at: [at(2)], needs: ["them.met"] },
    { says: "Needs: they've met you.", needs: ["them.met"] },
    { says: "They laugh.", shown: true },
    ...rows,
  ],
});
const NONE: Refused = { pages: [], parts: {} };
const faultsOf = (lines: string[], facts = smallList(), out = NONE) =>
  pageFaults(readPage("X001", lines), facts, out);
const changed = (at: number, line: string) =>
  SMALL.map((row, index) => (index === at - 1 ? line : row));

describe("written pages", () => {
  it("has pages to check", () => {
    expect(pages.length).toBeGreaterThan(0);
  });

  it("has a meaning for everything a page asks", () => {
    expect(pages.flatMap((page) => pageFaults(page, list, refused))).toEqual(
      [],
    );
  });

  it("keeps a list with nothing unknown or unused on it", () => {
    expect(listFaults(list, pages)).toEqual([]);
  });

  it("keeps the writers' words as they came in", () => {
    expect(pages.flatMap(printFaults)).toEqual([]);
  });

  it("keeps everything but what it was told to leave", () => {
    for (const page of pages) {
      const held = new Set<number>(page.left);
      for (const part of page.parts) {
        held.add(part.at);
        for (const row of [...part.notes, ...part.pieces]) held.add(row.at);
        for (const talk of part.talks) {
          for (const row of [...talk.opens, ...(talk.silence ?? [])])
            held.add(row.at);
          for (const pick of talk.picks) {
            held.add(pick.at);
            for (const row of pick.then) held.add(row.at);
          }
        }
      }
      expect(held.size, page.code).toBe(page.paragraphs);
    }
  });

  it("offers no more than four things to say, and a lie", () => {
    expect(
      pages.flatMap((page) => crowded(page).map((at) => `${page.code}:${at}`)),
    ).toEqual([]);
  });
});

describe("the check on written pages", () => {
  it("passes a page with everything answered, word for word", () => {
    expect(faultsOf(SMALL)).toEqual([]);
    expect(differences(readPage("X001", SMALL), SMALL)).toEqual([]);
  });

  it("says no to a page that's out", () => {
    expect(
      faultsOf(SMALL, smallList(), { pages: ["X001"], parts: {} }),
    ).toHaveLength(1);
    expect(
      faultsOf(SMALL, smallList(), { pages: [], parts: { X001: ["LATER"] } }),
    ).toHaveLength(1);
  });

  it("says no to an asking with no meaning", () => {
    expect(
      faultsOf(changed(5, "Them: Come in. [Needs: it's raining.]")),
    ).toEqual([expect.stringContaining("X001:5")]);
    expect(faultsOf(changed(5, "Them: Hi, [your name]."))).toHaveLength(1);
  });

  it("says no to words for when the game doesn't know", () => {
    const line = 'Them: Come in. (If the game doesn\'t know, say "Hello.")';
    const says = 'If the game doesn\'t know, say "Hello."';
    expect(
      faultsOf(changed(5, line), smallList([{ says, aside: true }])),
    ).toEqual([expect.stringContaining("doesn't know")]);
  });

  it("says no when a paragraph's words moved or were changed here", () => {
    const longer = [...SMALL.slice(0, 1), "Another line.", ...SMALL.slice(1)];
    expect(listFaults(smallList(), [readPage("X001", longer)])).toEqual([
      expect.stringContaining("aren't the ones this was written for"),
    ]);
    const page = readPage("X001", SMALL);
    const edited = JSON.parse(
      JSON.stringify(page).replace("Never mind.", "Whatever."),
    ) as WrittenPage;
    expect(printFaults(page)).toEqual([]);
    expect(printFaults(edited)).toEqual([expect.stringContaining("X001:7")]);
  });

  it("says no to a jump to nowhere, and to a direction said aloud", () => {
    expect(faultsOf(changed(7, "Them: No. (go to NOWHERE)"))).toEqual([
      expect.stringContaining("NOWHERE"),
    ]);
    expect(faultsOf(changed(5, "Them: Come in. next time: DOGS"))).toEqual([
      expect.stringContaining("said aloud"),
    ]);
  });

  it("says no to a part with nothing to say when it can happen", () => {
    const facts = smallList();
    expect(
      faultsOf(SMALL, { ...facts, rows: facts.rows.slice(1) }),
    ).toHaveLength(2);
  });

  it("says no to a way of putting a stand with no side to it", () => {
    const lines = [
      "Written new.",
      "# THE POLICE",
      "MORE, PLAIN. Yes.",
      "HMM. No.",
    ];
    const print = readPage("X001", lines).prints[1];
    const facts = { ...smallList([]), subjects: { [`X001:2#${print}`]: "x" } };
    expect(faultsOf(lines, facts)).toEqual([
      expect.stringContaining('"HMM" has no side'),
    ]);
  });

  it("says no to a list that names a fact nobody described", () => {
    const page = readPage("X001", SMALL);
    const facts = smallList();
    expect(listFaults(facts, [page])).toEqual([]);
    expect(listFaults({ ...facts, facts: {} }, [page]).length).toBeGreaterThan(
      0,
    );
    expect(
      listFaults(smallList([{ says: "never asked", aside: true }]), [page]),
    ).toHaveLength(1);
  });
});

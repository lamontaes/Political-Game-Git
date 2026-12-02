// @vitest-environment node
// A paper's masthead prints the edition's date: the day of its newest story, as the news rows
// carry it, not the day the player opens it (stop 7, S52: the News tab's paper dated Wednesday
// over stories from the Friday before). The helper both mastheads call (the News tab's board and
// the opening evening's reader), and the board itself drawn with stand-in nodes.
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { editionDate } from "../../../src/bench/ui/newspaper.mjs";
import { newsBoard } from "../../../src/bench/ui/news-board.mjs";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";

interface Node {
  tag: string;
  className?: string;
  textContent?: string;
  children: Node[];
  [key: string]: unknown;
}
const make = (tag: string): Node => {
  const node: Node = {
    tag,
    children: [],
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    style: {},
    setAttribute() {},
    addEventListener() {},
    querySelector: () => make("b"),
    querySelectorAll: () => [],
    append(...c: Node[]) {
      node.children.push(...c);
    },
    replaceChildren(...c: Node[]) {
      node.children = c;
    },
  };
  return node;
};
(globalThis as Record<string, unknown>).document = {
  createElement: make,
  createTextNode: (text: string) => ({ ...make("#text"), textContent: text }),
};
const find = (node: Node, test: (n: Node) => boolean): Node | undefined =>
  test(node)
    ? node
    : node.children.reduce<Node | undefined>(
        (found, child) => found ?? find(child, test),
        undefined,
      );

const labels = {
  title: "News",
  nothingYet: "",
  printedNothing: "",
  follow: "Follow",
  unfollow: "Stop following",
};

for (const seed of ["masthead-a", "masthead-b"]) {
  const place = drawPlace(seed);
  describe(`masthead date, ${place.name} (${place.state}), seed ${seed}`, () => {
    // A day from the drawn seed, never a named date.
    const older = addDays(
      makeIsoDate("2026-01-01"),
      [...seed].reduce((n, c) => n + c.charCodeAt(0), 0) % 300,
    );
    const newest = addDays(older, 2);
    const opened = addDays(newest, 5);
    const stories = [older, newest, older].map((date, i) => ({
      id: `s${i}`,
      date,
      headline: `Headline ${i}`,
    }));
    it("is the day of the newest story, not the day it is opened", () => {
      expect(editionDate(stories, opened)).toBe(newest);
    });
    it("falls back to the day it is read when no story has a print day", () => {
      expect(editionDate([], opened)).toBe(opened);
      expect(editionDate(undefined, opened)).toBe(opened);
      expect(editionDate([{ date: "soon" }, {}], opened)).toBe(opened);
    });
    it("is what the News tab's masthead prints", () => {
      const board = newsBoard({
        outlets: new Map([["paper", { id: "paper", name: "Paper", stories }]]),
        labels,
        date: opened,
        headlineOf: (story: { headline: string }) => story.headline,
        photoOf: () => undefined,
        chosenKey: "paper",
        followed: new Map(),
      }) as unknown as Node;
      const header = find(board, (n) => n.className === "news-masthead")!;
      const span = header.children.find((n) => n.tag === "span")!;
      const day = new Date(`${newest}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        timeZone: "UTC",
      });
      expect(span.textContent, `${place.key} ${seed}`).toBe(day);
    });
  });
}

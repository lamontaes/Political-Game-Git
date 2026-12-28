/**
 * The planner's bridges (the owner, Dec 2, on the President's inaugural: box 5
 * said "People the storms hit are still dealing with insurance, repairs and
 * paperwork", box 6 "Meet the people of the country on an ordinary day and
 * you'll see why I'm optimistic": "that's a jarring transition"). A section a
 * kind lists in `bridges`, opening a new paragraph after another, leads with a
 * bridge piece that follows the sentence before, unless its opening already
 * ties back to that sentence (composed-checks' `connectsBack`, the one measure
 * the read loop's `sentence-connects` check also uses). With no bridge that
 * fits, the planner tells `onMiss` of the unbridged jump.
 *
 * The kinds and pieces here are the test's own, in our words, mocked into the
 * planner's data; the bank's words are the Story writers'.
 */
import { describe, expect, it, vi } from "vitest";

const JUMP_KIND = "bridge-jump-test";
const BARE_KIND = "bridge-bare-test";
const TIED_KIND = "bridge-tied-test";
const use = (subject: string) => [{ subject, role: "test", requiresFacts: [] }];
const say = (subject: string, move: string, text: string) => ({
  key: `${subject}.${move}`,
  move,
  text,
  uses: use(subject),
});
const BRIDGE = {
  key: `${JUMP_KIND}.bridge`,
  move: "bridge",
  text: "There is a second worry I carry with me.",
  uses: [{ subject: JUMP_KIND, role: "bridge", requiresFacts: [] }],
  after: ["storms"],
};
const PIECES = [
  say(
    JUMP_KIND,
    "storms",
    "People the storms hit are still dealing with repairs.",
  ),
  say(JUMP_KIND, "farms", "Farmers of the valley rise before dawn."),
  BRIDGE,
  {
    ...BRIDGE,
    key: `${TIED_KIND}.bridge`,
    uses: use(TIED_KIND),
    after: ["storms", "so", "again"],
  },
  say(
    BARE_KIND,
    "storms",
    "People the storms hit are still dealing with repairs.",
  ),
  say(BARE_KIND, "farms", "Farmers of the valley rise before dawn."),
  say(
    TIED_KIND,
    "storms",
    "People the storms hit are still dealing with repairs.",
  ),
  say(TIED_KIND, "so", "So the farmers of the valley feel it too."),
  say(
    TIED_KIND,
    "again",
    "Repairs weigh on the valley as they do on the coast.",
  ),
];
const sections = (moves: string[]) =>
  moves.map((move) => ({ name: move, shapes: [move] }));
const shapes = Object.fromEntries(
  ["storms", "farms", "so", "again"].map((move) => [move, { moves: [move] }]),
);

vi.mock("../../../data/english/parts/outline-call.json", async (original) => {
  const bank = (await original()) as { default: { parts: unknown[] } };
  return {
    default: { ...bank.default, parts: [...bank.default.parts, ...PIECES] },
  };
});
vi.mock("../../../data/english/outlines.json", async (original) => {
  const data = (await original()) as {
    default: { kinds: object; shapes: object };
  };
  const row = (moves: string[], bridges: string[]) => ({
    surface: "dialogue",
    bridges,
    sections: sections(moves),
  });
  return {
    default: {
      ...data.default,
      kinds: {
        ...data.default.kinds,
        [JUMP_KIND]: row(["storms", "farms"], ["farms"]),
        [BARE_KIND]: row(["storms", "farms"], ["farms"]),
        [TIED_KIND]: row(["storms", "so", "again"], ["so", "again"]),
      },
      shapes: { ...data.default.shapes, ...shapes },
    },
  };
});

const { tell } = await import("../../../src/english/outline-planner");

const told = (kind: string, misses: string[][] = []) =>
  tell({
    kind,
    facts: {},
    momentKey: "bridge",
    worldSeed: "bridge-test",
    sourceRecordIds: ["test:text"],
    knower: "person:bridge-test" as never,
    onMiss: (section, shape, move) => misses.push([section, shape, move]),
  })!;

describe("a bridge into a new subject", () => {
  it("leads the second paragraph with the bridge that follows the sentence before", () => {
    const misses: string[][] = [];
    const text = told(JUMP_KIND, misses);
    expect(text.sentences.map((row) => row.text)).toEqual([
      "People the storms hit are still dealing with repairs.",
      "There is a second worry I carry with me.",
      "Farmers of the valley rise before dawn.",
    ]);
    const [, bridge, opening] = text.sentences;
    expect(bridge!.move).toBe("bridge");
    expect(bridge!.paragraph).toBe(opening!.paragraph);
    expect(misses.filter(([, shape]) => shape === "bridge")).toEqual([]);
  });

  it("tells the caller of the unbridged jump when no bridge piece fits", () => {
    const misses: string[][] = [];
    const text = told(BARE_KIND, misses);
    expect(text.sentences.map((row) => row.move)).toEqual(["storms", "farms"]);
    expect(misses).toContainEqual(["farms", "bridge", "storms"]);
  });

  it("adds none where the opening already ties back, with a bridge there to be had", () => {
    const misses: string[][] = [];
    const text = told(TIED_KIND, misses);
    expect(text.sentences.map((row) => row.move)).toEqual([
      "storms",
      "so",
      "again",
    ]);
    expect(misses.filter(([, shape]) => shape === "bridge")).toEqual([]);
  });
});

/**
 * The planner's paragraph step (owner, Dec 1, Desk Q4: an address makes "2 or
 * 3 points, each a paragraph"; his complaint since Nov 12: one fact per
 * sentence). A clause (a piece that ends on a comma) goes on into the
 * sentence after it as one sentence of both pieces; a point section that
 * said fewer than `least` sentences goes on with its `develop` moves; every
 * sentence opens on a capital; and an address's record re-says each sentence
 * from its pieces in the same words (`sentenceText`).
 *
 * The kind and its pieces here are the test's own, in our words, mocked into
 * the planner's data; the bank's words are the Story writers'.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const KIND = "paragraph-test";
const SHORT_KIND = "short-test";
const REALM_KIND = "short-realm-test";
const use = (requiresFacts: string[] = []) => [
  { subject: KIND, role: "test", requiresFacts },
];
const PIECES = [
  {
    key: "paragraph-test.context",
    move: "context",
    text: "For {years} years {trend},",
    uses: use(["years", "trend"]),
  },
  {
    key: "paragraph-test.stand",
    move: "stand",
    text: "That's the cost I mean to bring down.",
    uses: use(),
  },
  {
    key: "paragraph-test.lead",
    move: "lead",
    text: "{trend} in {place}, and nobody chose it,",
    uses: use(["trend", "place"]),
  },
  {
    key: "paragraph-test.reason",
    move: "reason",
    text: "Families in {place} can't plan around it.",
    uses: use(["place"]),
  },
  {
    key: "paragraph-test.against",
    move: "turn",
    text: "I'll keep standing against it in {place}.",
    uses: use(["stance-against", "place"]),
  },
  {
    key: "paragraph-test.for",
    move: "turn",
    text: "I'll stand for it in {place}.",
    uses: use(["stance-for", "place"]),
  },
  {
    key: "paragraph-test.pledge",
    move: "pledge",
    text: "I'll sign the first bill that does it.",
    uses: use(),
  },
  ...["first", "again", "third"].map((move) => ({
    key: `short-test.${move}`,
    move: `short-${move}`,
    text: `We owe {nation} a ${move} look at the budget.`,
    uses: [{ subject: SHORT_KIND, role: "test", requiresFacts: ["nation"] }],
  })),
  ...["first", "again", "close"].map((move) => ({
    key: `short-realm-test.${move}`,
    move: `realm-${move}`,
    text: `Families in {realm-name} want a ${move} look at the budget.`,
    uses: [
      { subject: REALM_KIND, role: "test", requiresFacts: ["realm-name"] },
    ],
  })),
];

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
  return {
    default: {
      ...data.default,
      kinds: {
        ...data.default.kinds,
        [KIND]: {
          surface: "dialogue",
          sections: [
            {
              name: "point",
              required: true,
              shapes: ["context-then-stand"],
              develop: ["reason", "pledge"],
              least: { value: 3 },
            },
            { name: "loose", shapes: ["lead-alone"] },
            { name: "second", point: 1, shapes: ["turn-alone"] },
          ],
        },
        [SHORT_KIND]: {
          surface: "dialogue",
          budgets: { nation: 1 },
          sections: ["first", "again", "third"].map((move) => ({
            name: move,
            shapes: [`short-${move}`],
          })),
        },
        [REALM_KIND]: {
          surface: "dialogue",
          budgets: { "realm-name": 1 },
          shortForms: {
            "realm-name": {
              said: "the town",
              endings: { County: "the county" },
              fullAt: ["realm-close"],
            },
          },
          sections: ["first", "again", "close"].map((move) => ({
            name: move,
            shapes: [`realm-${move}`],
          })),
        },
      },
      shapes: {
        ...data.default.shapes,
        "context-then-stand": { moves: ["context", "stand"] },
        "lead-alone": { moves: ["lead", "missing?"] },
        "turn-alone": { moves: ["turn"] },
        "short-first": { moves: ["short-first"] },
        "short-again": { moves: ["short-again"] },
        "short-third": { moves: ["short-third"] },
        "realm-first": { moves: ["realm-first"] },
        "realm-again": { moves: ["realm-again"] },
        "realm-close": { moves: ["realm-close"] },
      },
    },
  };
});

const { tell } = await import("../../../src/english/outline-planner");
const { sentenceText } = await import("../../../src/director/address-render");
const { joinPieces } = await import("../../../src/english/english-composition");

const facts = {
  years: { text: "ten", sourceRecordIds: ["test:years"] },
  trend: { text: "rents have climbed", sourceRecordIds: ["test:trend"] },
  place: { text: "Millbrook", sourceRecordIds: ["test:place"] },
};
const told = (momentKey: string) =>
  tell({
    kind: KIND,
    facts,
    momentKey,
    worldSeed: "paragraph-test",
    sourceRecordIds: ["test:text"],
    knower: "person:paragraph-test" as never,
  });

describe("the planner's paragraph step", () => {
  it("joins pieces by one rule: a capital to start, lower case after a clause's comma where the word takes one only to start", () => {
    expect(
      joinPieces(["for ten years rents have climbed,", "That's why."]),
    ).toBe("For ten years rents have climbed, that's why.");
    expect(joinPieces(["Since spring,", "I'm ready."])).toBe(
      "Since spring, I'm ready.",
    );
    expect(joinPieces(["statehood stays."])).toBe("Statehood stays.");
  });

  it("goes on from a clause into the sentence after it, as one sentence of both pieces", () => {
    const text = told("one")!;
    const [first] = text.sentences;
    expect(first!.text).toBe(
      "For ten years rents have climbed, that's the cost I mean to bring down.",
    );
    expect(first!.pieces).toEqual([
      "paragraph-test.context",
      "paragraph-test.stand",
    ]);
  });

  it("says a point as a paragraph: it goes on with its develop moves to its least", () => {
    const point = told("two")!.sentences.filter(
      (row) => row.section === "point",
    );
    expect(point.length).toBeGreaterThanOrEqual(3);
    // The develop moves go on in the order the text's draw starts them at.
    expect(point[0]!.move).toBe("stand");
    expect(new Set(point.map((row) => row.move))).toEqual(
      new Set(["stand", "reason", "pledge"]),
    );
    expect(new Set(point.map((row) => row.paragraph)).size).toBe(1);
  });

  it("leaves out a clause with nothing after it, and opens every sentence on a capital", () => {
    const text = told("three")!;
    expect(text.sentences.some((row) => row.section === "loose")).toBe(false);
    for (const row of text.sentences) expect(row.text).toMatch(/^[A-Z]/);
  });

  it("every sentence comes back in the same words from its record's pieces and values", () => {
    for (const key of ["one", "two", "three"])
      for (const row of told(key)!.sentences)
        expect(
          sentenceText({
            pieces: row.pieces,
            values: Object.fromEntries(
              row.facts.map((name) => [
                name,
                facts[name as keyof typeof facts]?.text ?? "",
              ]),
            ),
          }),
        ).toBe(row.text);
  });
});

describe("a further point", () => {
  it("says its own stance, never one the first point held", () => {
    const text = tell({
      kind: KIND,
      facts: {
        ...facts,
        "stance-against": { text: "yes", sourceRecordIds: ["test:first"] },
      },
      points: [
        { "stance-for": { text: "yes", sourceRecordIds: ["test:second"] } },
      ],
      momentKey: "point",
      worldSeed: "paragraph-test",
      sourceRecordIds: ["test:text"],
      knower: "person:paragraph-test" as never,
    })!;
    const second = text.sentences.filter((row) => row.section === "second");
    expect(second.map((row) => row.piece)).toEqual(["paragraph-test.for"]);
  });
});

describe("a slot whose budget is spent", () => {
  it("is said by its short form, which has a budget of its own, instead of skipping the piece", () => {
    const text = tell({
      kind: SHORT_KIND,
      facts: {
        nation: { text: "America", sourceRecordIds: ["test:nation"] },
      },
      momentKey: "short",
      worldSeed: "paragraph-test",
      sourceRecordIds: ["test:text"],
      knower: "person:paragraph-test" as never,
    })!;
    expect(text.sentences.map((row) => row.text)).toEqual([
      "We owe America a first look at the budget.",
      "We owe the country a again look at the budget.",
    ]);
  });
});

describe("a kind's own short form", () => {
  const realm = (text: string) =>
    tell({
      kind: REALM_KIND,
      facts: { "realm-name": { text, sourceRecordIds: ["test:realm"] } },
      momentKey: "realm",
      worldSeed: "paragraph-test",
      sourceRecordIds: ["test:text"],
      knower: "person:paragraph-test" as never,
    })!.sentences.map((row) => row.text);
  it("says the kind's short form, or the one its words end on, but the name in full at a move that keeps it", () => {
    expect(realm("Millbrook")).toEqual([
      "Families in Millbrook want a first look at the budget.",
      "Families in the town want a again look at the budget.",
      "Families in Millbrook want a close look at the budget.",
    ]);
    expect(realm("Washington County")).toEqual([
      "Families in Washington County want a first look at the budget.",
      "Families in the county want a again look at the budget.",
      "Families in Washington County want a close look at the budget.",
    ]);
  });
});

describe("addresses as recorded", () => {
  // Every sentence an address tells from the recorded inputs comes back from
  // its pieces in the same words (the record's `sentenceText`).
  it("re-says every sentence of every recorded address from its pieces", () => {
    const misses: string[] = [];
    for (const kind of [
      "state-of-the-union",
      "state-of-the-union",
      "state-of-the-state",
      "town-address",
    ]) {
      const rows = readFileSync(
        `scripts/sameness/inputs/${kind}-six.jsonl`,
        "utf8",
      )
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      for (const row of rows) {
        const text = tell({
          kind,
          facts: row.facts,
          ...(row.points ? { points: row.points } : {}),
          momentKey: row.momentKey,
          worldSeed: row.worldSeed,
          sourceRecordIds: ["test:address"],
          knower: "person:paragraph-test" as never,
          traits: row.traits,
        });
        for (const sentence of text?.sentences ?? []) {
          const here =
            sentence.section === "second" && row.points?.[0]
              ? { ...row.facts, ...row.points[0] }
              : row.facts;
          const back = sentenceText({
            pieces: sentence.pieces,
            values: Object.fromEntries(
              sentence.facts.map((name) => [
                name,
                sentence.said?.[name] ?? here[name]?.text ?? "",
              ]),
            ),
          });
          if (back !== sentence.text)
            misses.push(`${kind}: "${sentence.text}" came back "${back}"`);
        }
      }
    }
    expect(misses).toEqual([]);
  });
});

import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import baseline from "./line-inserts-baseline.json";

/**
 * Every line goes through the English engine (owner, Nov 11, 2026: "all the
 * lines in the game need to be run through the English engine... There needs
 * to be a ton of different speech versions, a ton of different inserts for
 * it"). A bank line with no insert is a whole stock sentence picked as it
 * stands: it says the same thing in every town, to every person, about every
 * record. A line carries an insert when its text names a slot in braces
 * (`{name}`, `{place}`), which the engine fills from the world's records.
 *
 * What may stay fixed is the owner's own ruling (Nov 11, 2026, call 12 on the
 * decisions page: "Replies of one to three words and action names stay;
 * everything else is rewritten."), and it is excused here by rule, never by
 * a list of keys:
 *  - a line of one to three words ("Hello.", "You won.", "Got a second?");
 *  - the name of an action the player picks ("Go to work.", "Rest."): every
 *    line of a bank in ACTION_NAME_BANKS;
 *  - a piece the engine joins, when the sentence it makes carries an insert.
 *    A piece says so in its `piece` field: `of` names the sentence it belongs
 *    to, `part` which part of it this is (an opener, a core, a reason), and
 *    `required` whether every such sentence has that part. The pieces of a
 *    sentence are excused when one of its required parts carries an insert
 *    in every wording, since then no joined sentence can lack one;
 *
 * What is NOT excused any more: a line "the world places". From Nov 14 to
 * Nov 16, 2026 a fixed line whose every use carried a condition on a fact, a
 * caused scene purpose or a record-raised subject was left out of the count
 * (owner's card of Nov 14, 06:38Z, on padded names). By Nov 16 that excuse
 * covered 5,339 lines. Asked whether to keep excusing them, the owner answered
 * (Nov 16, relayed by the CTO on the Story thread, issue #9750): "No. Count
 * them again and rewrite them with inserts", with the note "either that or
 * remove them and start fresh". So they are counted again here, by bank, and
 * each rewrite or deletion lowers its bank's count. The padded-name check
 * below (the other half of his Nov 14 card) stands.
 *
 * What is read: every part of every bank under data/english/parts. Every
 * other line with no insert is counted by bank in
 * ./line-inserts-baseline.json; a count may only go down, and a bank the
 * baseline does not name may hold none. Nobody widens what is excused
 * without a ruling in docs/coordination/OWNER-DECISIONS.md.
 */

const ROOT = path.resolve(__dirname, "../../..");
const BANK_DIR = "data/english/parts";

/** A slot the engine fills, written in braces. */
const INSERT = /\{[^{}\s]+\}/;
/** The most words a fixed line may have (the owner's "one to three words"). */
const SHORT_WORDS = 3;
/** The banks that hold the names of actions the player picks. */
const ACTION_NAME_BANKS: readonly string[] = ["choice-names"];

/** Whether a line's text carries at least one insert. */
export function hasInsert(text: string): boolean {
  return INSERT.test(text);
}

/** How many words a line has. */
export function wordsIn(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export interface BankPartUse {
  readonly requiresFacts?: readonly string[];
  readonly excludesFacts?: readonly string[];
  /** A second fact list (#9130): filters like requiresFacts, adds no rank. */
  readonly onlyWhen?: readonly string[];
  /** The scene purpose the part is said under. */
  readonly purpose?: string;
  /** The conversation subject the part is said about. */
  readonly subject?: string;
  /** A scene part's step (reply, follow, continue ...), the move it answers and the beat it plays in. */
  readonly step?: string;
  readonly move?: string;
  readonly after?: string;
  readonly beat?: string;
}

export interface BankPart {
  readonly key?: string;
  readonly text?: string;
  /** The speaker's bearing; it places nothing. */
  readonly bearing?: string;
  /** Where the part is said, and the facts each place needs or rules out. */
  readonly uses?: readonly BankPartUse[];
  /** A piece the engine joins into a sentence with others. */
  readonly piece?: {
    readonly of: string;
    readonly part: string;
    readonly required?: boolean;
  };
}

/**
 * The sentences whose joined form always carries an insert: those with a
 * required part every wording of which names a slot.
 */
export function sentencesWithAnInsert(
  parts: readonly BankPart[],
): ReadonlySet<string> {
  const wordings = new Map<string, { required: boolean; all: boolean }>();
  for (const part of parts) {
    if (!part.piece) continue;
    const id = `${part.piece.of}\u0000${part.piece.part}`;
    const row = wordings.get(id) ?? { required: true, all: true };
    row.required &&= part.piece.required === true;
    row.all &&= hasInsert(part.text ?? "");
    wordings.set(id, row);
  }
  const out = new Set<string>();
  for (const [id, row] of wordings)
    if (row.required && row.all) out.add(id.split("\u0000")[0]!);
  return out;
}

/** Why a line with no insert may stay fixed under the owner's ruling, or null when it may not. */
export function excusedAs(
  bank: string,
  part: BankPart,
  composed: ReadonlySet<string>,
): "short" | "action-name" | "joined" | null {
  if (ACTION_NAME_BANKS.includes(bank)) return "action-name";
  if (wordsIn(part.text ?? "") <= SHORT_WORDS) return "short";
  if (part.piece && composed.has(part.piece.of)) return "joined";
  return null;
}

/**
 * A reply or follow inside a beat answers a line that carries the insert
 * (the CTO, Dec 2, 01:53 UTC on #10703, for Story Home: "a reply or follow
 * inside a beat counts as joined to the line it answers, but only when that
 * line carries an insert"). The line it answers is the opener of its beat
 * (for a reply) or the reply (for a follow), found by the use's `after`: a
 * piece key, or the move of the lines in that beat. It holds only while every
 * line the part can answer carries an insert, itself or by the same rule.
 */
export function beatAnswerCarriesInsert(
  part: BankPart,
  parts: readonly BankPart[],
  seen: ReadonlySet<string> = new Set(),
): boolean {
  const uses = (part.uses ?? []).filter((use) => use.beat !== undefined);
  if (!uses.length || uses.length !== (part.uses ?? []).length) return false;
  if (seen.has(part.key ?? "")) return false;
  const next = new Set(seen).add(part.key ?? "");
  return uses.every((use) => {
    if (use.step !== "reply" && use.step !== "follow") return false;
    const answers = parts.filter(
      (other) =>
        other !== part &&
        (other.uses ?? []).some(
          (u) =>
            u.purpose === use.purpose &&
            u.beat !== undefined &&
            (use.beat ?? "").endsWith(u.beat) &&
            (use.after === other.key ||
              (u.step === (use.step === "reply" ? "continue" : "reply") &&
                u.move === use.after)),
        ),
    );
    return (
      answers.length > 0 &&
      answers.every(
        (other) =>
          hasInsert(other.text ?? "") ||
          beatAnswerCarriesInsert(other, parts, next),
      )
    );
  });
}

/** For each bank, the keys of its lines that carry no insert and are not excused. */
export function linesWithNoInsert(dir: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".json")) continue;
    const name = file.slice(0, -".json".length);
    const parts =
      (
        JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
          parts?: readonly BankPart[];
        }
      ).parts ?? [];
    const composed = sentencesWithAnInsert(parts);
    out[name] = parts
      .filter(
        (part) =>
          !hasInsert(part.text ?? "") &&
          !excusedAs(name, part, composed) &&
          !beatAnswerCarriesInsert(part, parts),
      )
      .map((part) => part.key ?? part.text ?? "");
  }
  return out;
}

describe("every bank line carries an insert from the world's records", () => {
  const found = linesWithNoInsert(path.join(ROOT, BANK_DIR));
  const known = baseline.banks as Record<string, number>;

  it("adds no line without an insert to any bank", () => {
    const over = Object.entries(found)
      .filter(([bank, keys]) => keys.length > (known[bank] ?? 0))
      .map(
        ([bank, keys]) =>
          `${BANK_DIR}/${bank}.json: ${keys.length} lines with no insert, ${known[bank] ?? 0} known. A new line of four words or more names at least one slot in braces that the engine fills from a record, or is a piece of a sentence that always carries one; the newest without one include ${keys.slice(-3).join(", ")}`,
      );
    expect(over).toEqual([]);
  });

  it("lowers a bank's known count as soon as its lines gain inserts or are deleted", () => {
    const stale = Object.entries(known)
      .filter(([bank, n]) => (found[bank]?.length ?? 0) < n)
      .map(
        ([bank, n]) =>
          `${bank}: lower ${n} to ${found[bank]?.length ?? 0} in tests/guards/english/line-inserts-baseline.json`,
      );
    expect(stale).toEqual([]);
  });

  it("excuses a reply or follow in a beat only while the line it answers carries an insert", () => {
    const use = (step: string, move: string, after: string, beat: string) => ({
      step,
      move,
      after,
      beat,
      purpose: "p",
    });
    const opener: BankPart = {
      key: "o",
      text: "Maybe we wait for {child}.",
      uses: [use("continue", "suggest", "agree", "suggest")],
    };
    const reply: BankPart = {
      key: "r",
      text: "A little at a time is right.",
      uses: [use("reply", "agree", "suggest", "suggest")],
    };
    const follow: BankPart = {
      key: "f",
      text: "Good, thank you for that.",
      uses: [use("follow", "thank", "r", "suggest")],
    };
    const bare: BankPart = {
      key: "b",
      text: "Maybe we wait a while.",
      uses: [use("continue", "suggest", "agree", "suggest")],
    };
    expect(beatAnswerCarriesInsert(reply, [opener, reply, follow])).toBe(true);
    expect(beatAnswerCarriesInsert(follow, [opener, reply, follow])).toBe(true);
    // The opener has no insert: the reply must carry its own.
    expect(beatAnswerCarriesInsert(reply, [bare, reply])).toBe(false);
    // A line outside a beat is never excused.
    expect(
      beatAnswerCarriesInsert({ ...reply, uses: [{ step: "reply" }] }, [
        opener,
      ]),
    ).toBe(false);
  });

  it("tells a line with an insert from one without", () => {
    expect(hasInsert("I've heard those promises too many times.")).toBe(false);
    expect(
      hasInsert("Did you hear what the President said about {topic}?"),
    ).toBe(true);
    // Braces around nothing, or around words with spaces, are not a slot.
    expect(hasInsert("An empty pair {} is not a slot.")).toBe(false);
    expect(hasInsert("Nor is {two words}.")).toBe(false);
  });

  it("excuses what the owner ruled may stay fixed, and nothing else", () => {
    const none = new Set<string>();
    expect(excusedAs("conversation", { text: "Hello." }, none)).toBe("short");
    expect(excusedAs("scene-talk", { text: "Got a second?" }, none)).toBe(
      "short",
    );
    expect(
      excusedAs("choice-names", { text: "Take it easy today." }, none),
    ).toBe("action-name");
    expect(
      excusedAs(
        "conversation",
        { text: "I've heard those promises too many times." },
        none,
      ),
    ).toBeNull();
    // A sentence joined from an opener and a core: every core names a slot
    // and a core is required, so its fixed opener is excused.
    const joined: BankPart[] = [
      {
        text: "I'll tell you what I think,",
        piece: { of: "address-point", part: "opener" },
      },
      {
        text: "{about} is the part that got me.",
        piece: { of: "address-point", part: "core", required: true },
      },
      {
        text: "what he said about {about} is what I heard.",
        piece: { of: "address-point", part: "core", required: true },
      },
    ];
    const composed = sentencesWithAnInsert(joined);
    expect(excusedAs("conversation", joined[0]!, composed)).toBe("joined");
    // One core wording with no slot, and the opener is no longer excused.
    const broken = [
      ...joined,
      {
        text: "that speech went on a long while.",
        piece: { of: "address-point", part: "core", required: true },
      },
    ];
    expect(
      excusedAs("conversation", broken[0]!, sentencesWithAnInsert(broken)),
    ).toBeNull();
    // A part that is not required cannot carry the sentence.
    const optional: BankPart[] = [
      {
        text: "that's all I have to say about it.",
        piece: { of: "s", part: "closer" },
      },
      { text: "ask {name}.", piece: { of: "s", part: "reason" } },
    ];
    expect(
      excusedAs("conversation", optional[0]!, sentencesWithAnInsert(optional)),
    ).toBeNull();
  });
});

/**
 * A listener's name tacked onto a line (owner, Nov 14, 2026, 06:38Z: "Lines
 * keep saying the listener's name ('Thanks, Alice.' 'Not yet, Eva.') only to
 * pass a rule... The padded names come out."). The check above counts a line
 * as carrying an insert the moment it names any slot, and excuses a line the
 * world places, so a line with a gate on a fact AND a name on its end passed
 * both: eighteen such lines came in on Nov 12 to 14 (Words lead's reader,
 * Nov 14). The name is read here by itself: the listener's given name
 * (`{first}`, `{their-first}`, `{player-first}`) at the head of a sentence or
 * before its closing punctuation. The Words lead's rulings let it stay for a
 * thank-you, an apology, a plea (a line with thank, thanks, sorry, apolog or
 * please in it) and for a call across a room (a part of a greeting, an
 * `open-greet` move). A speaker's own name (`{self}`, "I'm {self}") is an
 * introduction, never read as padding. Every other line with the name is
 * counted by bank in ./line-inserts-baseline.json (`vocativeNames`); a count
 * may only go down, and a bank the baseline does not name may hold none.
 */
const VOCATIVE =
  /(^\{(?:first|their-first|player-first)\}[,.!?] )|(, \{(?:first|their-first|player-first)\}(?=[,.!?]))/;
const NAME_MAY_STAY = /\b(thank|thanks|sorry|apolog\w*|please|dear)\b/i;

/** Whether a spoken line carries the listener's name as padding. */
export function padsTheListenersName(part: BankPart): boolean {
  const text = part.text ?? "";
  if (!VOCATIVE.test(text) || NAME_MAY_STAY.test(text)) return false;
  return !/\.open-greet\./.test(part.key ?? "");
}

/** For each bank, the keys of its lines that carry the listener's name as padding. */
export function linesWithPaddedNames(dir: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".json")) continue;
    const parts =
      (
        JSON.parse(readFileSync(path.join(dir, file), "utf8")) as {
          parts?: readonly BankPart[];
        }
      ).parts ?? [];
    const keys = parts
      .filter(padsTheListenersName)
      .map((part) => part.key ?? part.text ?? "");
    if (keys.length) out[file.slice(0, -".json".length)] = keys;
  }
  return out;
}

describe("a listener's name is not tacked onto a line", () => {
  const found = linesWithPaddedNames(path.join(ROOT, BANK_DIR));
  const known =
    (baseline as { vocativeNames?: Record<string, number> }).vocativeNames ??
    {};

  it("adds no padded name to any bank", () => {
    const over = Object.entries(found)
      .filter(([bank, keys]) => keys.length > (known[bank] ?? 0))
      .map(
        ([bank, keys]) =>
          `${bank}: ${keys.length} lines carry the listener's name as padding, more than the ${known[bank] ?? 0} known. Leave the name off, or keep it only for a thank-you, an apology, a plea or a call across a room. First lines: ${keys.slice(0, 3).join(", ")}`,
      );
    expect(over).toEqual([]);
  });

  it("lowers a bank's known count as soon as its names come out", () => {
    const stale = Object.entries(known)
      .filter(([bank, count]) => (found[bank]?.length ?? 0) < count)
      .map(
        ([bank, count]) =>
          `${bank}: ${found[bank]?.length ?? 0} lines carry the name now, below the ${count} in line-inserts-baseline.json; lower it.`,
      );
    expect(stale).toEqual([]);
  });

  it("reads the name where a line says it, and nothing else", () => {
    const pads = (text: string, key = "x.y.z") =>
      padsTheListenersName({ text, key });
    expect(pads("I'm for it, {first}.")).toBe(true);
    expect(pads("{first}, you know how these go.")).toBe(true);
    expect(pads("Thanks, {first}. That means a lot.")).toBe(false);
    expect(pads("Please, {first}. I have nothing else.")).toBe(false);
    expect(pads("Hey, {first}.", "scene-talk.open-greet.hey-first")).toBe(
      false,
    );
    expect(pads("{self}. Good to meet you.")).toBe(false);
    expect(pads("I'm {self}, from {place}.")).toBe(false);
    expect(pads("I'm for it.")).toBe(false);
  });
});

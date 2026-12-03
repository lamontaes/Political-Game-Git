import { existsSync, readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { checkAmericanEnglish } from "../scripts/prose-eval/american-english";
import { directorSlots } from "../src/english/bank-parts";

/**
 * Part banks: pieces mined from public records (EM-1) and pieces authored to
 * the calibrated patterns (owner, Oct 15: the text rule), with their era and
 * register check (EM-3). A mined part carries a source a reader can open; an
 * authored part is tagged `origin: "authored"` with its author and date and
 * any source as a note. Every part stays within its register's length and is
 * current American English with no developer wording.
 */

const PARTS_DIR = path.resolve(__dirname, "../data/english/parts");

const DEVELOPER_WORDS = [
  "game profile",
  "catalog",
  "does not establish",
  "disclosed",
  "fictional",
  "row",
  "piece",
  "stub",
  "todo",
];

type Part = {
  key: string;
  move: string;
  kind: "spoken" | "written";
  text: string;
  /** An authored part names who wrote it and when; a mined part names its source. */
  origin?: "authored" | "owner-voice";
  author?: string;
  date?: string;
  source?: {
    document: string;
    date: string;
    granule?: string;
    url?: string;
  };
};

/** What is wrong with how a part says where it came from; empty when nothing is. */
export function provenanceProblems(part: Part): string[] {
  const problems: string[] = [];
  // An owner-voice part is authored from wording the owner said or chose in a
  // voice note (docs/english/owner-voice.md): it names the note it draws on,
  // so a reader can find his words. A note on main is named by its file. His
  // notes since Nov 10 stay off main (his ruling), so such a note is cited by
  // its date, its batch and the branch that keeps it (CTO ruling, Nov 10, on
  // pull request 8114): "owner voice note, Nov 9, batch 2 (kept off main,
  // branch cto/voice-batch-2-part-1)". Nothing else about the part differs.
  if (part.origin === "owner-voice") {
    const document = part.source?.document ?? "";
    if (
      !/^docs\/coordination\/voice-notes\/[\w.-]+\.md$/.test(document) &&
      !/^owner voice note, [A-Z][a-z]{2} \d{1,2}, batch \d+ \(kept off main, branch [\w./-]+\)$/.test(
        document,
      )
    )
      problems.push("an owner-voice part names its voice note");
    if (!part.author?.trim())
      problems.push("an owner-voice part names its author");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(part.date ?? ""))
      problems.push("an owner-voice part carries the date it was written");
    return problems;
  }
  if (part.origin === "authored") {
    if (!part.author?.trim())
      problems.push("an authored part names its author");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(part.date ?? ""))
      problems.push("an authored part carries the date it was written");
    // A source on an authored part is a note, not a requirement.
    return problems;
  }
  const source = part.source;
  if (!source?.document.trim())
    problems.push("a mined part names its source document");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source?.date ?? ""))
    problems.push("a mined part carries its source date");
  // Where the wording came from never decides whether it plays; the source
  // is a note.
  if (!/^https:\/\//.test(source?.url ?? ""))
    problems.push("a mined part carries an https source url");
  return problems;
}

type Bank = {
  schema: string;
  register: string;
  slots: Record<string, string>;
  maxWords: number;
  parts: Part[];
};

const banks = readdirSync(PARTS_DIR)
  .filter((name) => name.endsWith(".json"))
  .map((name) => ({
    name,
    bank: JSON.parse(readFileSync(path.join(PARTS_DIR, name), "utf8")) as Bank,
  }));

/**
 * The banks the cut of Nov 17 emptied (owner: delete every line written before
 * Nov 15; CTO, Nov 18 18:27Z on #9750: a named list that only shrinks). Their
 * files and readers stay, and the screens show the records through labels.
 */
const CUT_BANKS = new Set<string>([]);

describe("English part banks", () => {
  it("has at least one bank", () => {
    expect(banks.length).toBeGreaterThan(0);
  });

  it("accepts an authored part with no source document, and still asks a mined part for one", () => {
    const base = {
      key: "x.y.1",
      move: "y",
      kind: "spoken" as const,
      text: "Hello.",
    };
    expect(
      provenanceProblems({
        ...base,
        origin: "authored",
        author: "the Words session",
        date: "2026-10-15",
      }),
    ).toEqual([]);
    expect(
      provenanceProblems({ ...base, origin: "authored", date: "2026-10-15" }),
    ).toHaveLength(1);
    expect(provenanceProblems(base).length).toBeGreaterThan(0);
    expect(
      provenanceProblems({
        ...base,
        source: {
          document: "A federal record",
          date: "2024-05-01",
          url: "https://www.example.gov/record",
        },
      }),
    ).toEqual([]);
  });

  it("accepts an owner-voice part that names an existing voice-note file, and refuses one that does not", () => {
    const base = {
      key: "x.y.1",
      move: "y",
      kind: "spoken" as const,
      text: "All right, I got you.",
      origin: "owner-voice" as const,
      author: "the Words session",
      date: "2026-11-08",
    };
    const document = "docs/coordination/voice-notes/2026-11-08-morning.md";
    expect(
      provenanceProblems({ ...base, source: { document, date: "2026-11-08" } }),
    ).toEqual([]);
    expect(existsSync(path.resolve(__dirname, "..", document))).toBe(true);
    expect(provenanceProblems(base)).toHaveLength(1);
  });

  for (const { name, bank } of banks) {
    describe(name, () => {
      // The owner's grades (`data/english/part-grades.json`, read by
      // `heldByGrades`) are the one gate on what plays; a part has no flag.
      it("leaves what plays to the owner's grades: no part carries a flag of its own", () => {
        for (const part of bank.parts)
          expect(Object.keys(part), part.key).not.toContain("shippable");
      });

      it("validates against the bank schema", () => {
        expect(bank.schema).toBe("english-parts/1");
        expect(`${bank.register}.json`).toBe(name);
        expect(bank.maxWords).toBeGreaterThan(0);
        // A bank the cut of Nov 17 emptied waits empty for its new lines and
        // leaves CUT_BANKS the moment one returns; no other bank may be empty.
        if (CUT_BANKS.has(name))
          expect(
            bank.parts,
            `${name} has lines again: take it off CUT_BANKS`,
          ).toEqual([]);
        else expect(bank.parts.length).toBeGreaterThan(0);
        const keys = bank.parts.map((part) => part.key);
        expect(new Set(keys).size).toBe(keys.length);
        const texts = bank.parts.map((part) => part.text.toLowerCase());
        expect(new Set(texts).size).toBe(texts.length);
      });

      it("gives every part a move type, a kind and its provenance", () => {
        for (const part of bank.parts) {
          // A note named by its file is on main; one kept off main is cited
          // by date, batch and branch (provenanceProblems checks its shape).
          if (
            part.origin === "owner-voice" &&
            part.source!.document.startsWith("docs/")
          )
            expect(
              existsSync(path.resolve(__dirname, "..", part.source!.document)),
              part.key,
            ).toBe(true);
          expect(["spoken", "written"]).toContain(part.kind);
          expect(part.key.startsWith(`${bank.register}.${part.move}.`)).toBe(
            true,
          );
          expect(provenanceProblems(part), part.key).toEqual([]);
        }
      });

      it("uses only declared slots and stays within the register's length", () => {
        for (const part of bank.parts) {
          // A slot may carry a hyphen ({last-together}); every brace is a
          // slot's, so the one converter (`directorSlots`) fills it.
          for (const [, slot] of part.text.matchAll(/\{([\w-]+)\}/g))
            expect(Object.keys(bank.slots)).toContain(slot);
          expect(
            directorSlots(part.text).replace(/\{\{[a-z][a-z0-9-]*\}\}/g, ""),
            part.key,
          ).not.toMatch(/[{}]/);
          const words = part.text
            .replace(/\{[\w-]+\},?/g, "")
            .trim()
            .split(/\s+/);
          // CTO, Dec 2 00:52 on #10703 (Story lead: for Story Home): the
          // conversation bank's answers to a stand (the why-answer and the
          // takes) may run to 16 words, the owner's Oct 16 rule "Not every
          // line short; some carry an argument or a reason". Nothing else moves.
          const answersAStand =
            name === "conversation.json" &&
            /^own-view-(back|take)/.test(part.move);
          // CTO, Dec 2 02:22 on #10703 (Story Campaign's interviews, Q12):
          // the reporter's takes and pushes in an interview or a debate may
          // run to 16 words, so a take can state what was said and press on it.
          // Nothing else in conversation.json moves.
          const reportersTake =
            name === "conversation.json" &&
            /^(interview|debate)-(take|push)-/.test(part.move);
          expect(words.length).toBeLessThanOrEqual(
            answersAStand || reportersTake
              ? Math.max(bank.maxWords, 16)
              : bank.maxWords,
          );
        }
      });

      it("is current American English with no developer wording", () => {
        const findings = checkAmericanEnglish(
          bank.parts.map((part) => ({
            path: `${name}:${part.key}`,
            text: part.text,
            provenance: "authored" as const,
          })),
        );
        expect(findings).toEqual([]);
        for (const part of bank.parts) {
          const lower = part.text.toLowerCase();
          for (const word of DEVELOPER_WORDS)
            expect(lower).not.toMatch(new RegExp(`\\b${word}\\b`));
        }
      });
    });
  }
});

// A relative day in narration is true only against the clock: "today",
// "tonight" and "this morning" only on the record's own day (the director's
// `same-day` fact), "yesterday" only the day after (`day-after`). A scene
// that plays later falls to a piece that names no day.
describe("relative days in scene narration", () => {
  const sceneTalk = banks.find((row) => row.name === "scene-talk.json")!.bank;
  type Use = { step?: string; requiresFacts?: string[]; onlyWhen?: string[] };
  it("says today, tonight, tomorrow or yesterday only with the fact that makes it true", () => {
    const wrong: string[] = [];
    for (const part of sceneTalk.parts as (Part & { uses: Use[] })[])
      for (const use of part.uses.filter((row) => row.step === "narrate")) {
        const needs = [...(use.requiresFacts ?? []), ...(use.onlyWhen ?? [])];
        if (
          /\b(?:today|tonight|this (?:morning|afternoon|evening))\b/i.test(
            part.text,
          ) &&
          !needs.includes("same-day") &&
          // The vote's own day is today too (the vote a count is for).
          !needs.includes("vote-today")
        )
          wrong.push(`${part.key}: needs same-day`);
        if (/\byesterday\b/i.test(part.text) && !needs.includes("day-after"))
          wrong.push(`${part.key}: needs day-after`);
        // "Tomorrow" is the day before the vote's floor date, and only then
        // (the governing walk, Oct 29: "tomorrow" was said on the vote day).
        if (
          /\b(?:tomorrow|the evening before)\b/i.test(part.text) &&
          !needs.includes("vote-tomorrow")
        )
          wrong.push(`${part.key}: needs vote-tomorrow`);
      }
    expect(wrong).toEqual([]);
  });
});

// The time of day in scene talk is true only against the scene's own hour
// (the director's `morning`, `afternoon`, `daytime` and `evening` marks, from
// the player's clock). A line that says the present is the evening ("Thanks
// for your time tonight.") is held back in the daytime, one that says the
// afternoon is still ahead is held back in the evening, and a morning
// greeting is held back after noon. A line whose "tonight" is still to come ("I'll
// read it tonight.") is true at any hour of the day; it is listed here, so
// every line that names the evening is decided one way or the other.
const EVENING_AHEAD = new Set([
  // The bill's vote that evening, from its floor date (rule 22).
  "scene-talk.follow-answer.short-well-know-tonight-when-bill-comes-up",
]);
describe("the time of day in scene talk", () => {
  const sceneTalk = banks.find((row) => row.name === "scene-talk.json")!.bank;
  type Use = { excludesFacts?: string[] };
  const parts = sceneTalk.parts as (Part & { uses: Use[] })[];
  const evening =
    /\b(?:tonight|this evening|good evening|good night|your evening)\b|^evening\b/i;
  // "Morning." as a greeting, not "Morning, then." (a time agreed for later).
  const morning = /^(?:good )?morning\b(?!, then)/i;
  const heldBack = (part: (typeof parts)[number], mark: string) =>
    part.uses.every((use) => use.excludesFacts?.includes(mark));
  it("says what hour it is only with the mark that makes it true", () => {
    const wrong: string[] = [];
    for (const part of parts) {
      if (
        evening.test(part.text) &&
        !heldBack(part, "daytime") &&
        !EVENING_AHEAD.has(part.key)
      )
        wrong.push(`${part.key}: names the evening without the daytime mark`);
      if (/\bthis afternoon\b/i.test(part.text) && !heldBack(part, "evening"))
        wrong.push(`${part.key}: names the afternoon without the evening mark`);
      if (
        morning.test(part.text) &&
        !(heldBack(part, "afternoon") && heldBack(part, "evening"))
      )
        wrong.push(`${part.key}: greets the morning without the later marks`);
    }
    expect(wrong).toEqual([]);
  });
  it("lists as looking ahead only lines that name the evening and play all day", () => {
    const byKey = new Map(parts.map((part) => [part.key, part]));
    const stale = [...EVENING_AHEAD].filter((key) => {
      const part = byKey.get(key);
      return !part || !evening.test(part.text) || heldBack(part, "daytime");
    });
    expect(stale).toEqual([]);
  });
});

// A follow that ends the scene (the director's terminal follows: a thank or
// an accept) never asks a question: nothing answers it, and the scene would
// end on it ("Then we start tonight. Where do you keep your contacts?").
describe("the line that ends a scene", () => {
  const sceneTalk = banks.find((row) => row.name === "scene-talk.json")!.bank;
  const terminal: readonly string[] = JSON.parse(
    readFileSync(
      path.join(__dirname, "../src/director/data/scene-talk-rules.json"),
      "utf8",
    ),
  ).terminalFollow;
  type Use = { step?: string; move?: string };
  it("asks no question where it ends the talk", () => {
    const asking = (sceneTalk.parts as (Part & { uses: Use[] })[])
      .filter(
        (part) =>
          /\?\s*$/.test(part.text) &&
          part.uses.some(
            (use) => use.step === "follow" && terminal.includes(use.move ?? ""),
          ),
      )
      .map((part) => `${part.key}: ${part.text}`);
    expect(asking).toEqual([]);
  });
});

// The household's filing talk (family-filing) is said to a candidate for any
// office: a piece names a body (council, board, legislature) only where it
// needs the fact that the race is for one, and claims no span of years.
describe("the household's filing talk", () => {
  const sceneTalk = banks.find((row) => row.name === "scene-talk.json")!.bank;
  const pieces = sceneTalk.parts.filter((part) =>
    (part as Part & { uses?: { purpose?: string }[] }).uses?.some(
      (use) => use.purpose === "family-filing",
    ),
  );
  it("names no body by a fixed word and claims no span of years", () => {
    expect(pieces.length).toBeGreaterThan(0);
    for (const part of pieces) {
      const needs = (
        part as Part & { uses?: { requiresFacts?: string[] }[] }
      ).uses?.flatMap((use) => use.requiresFacts ?? []);
      for (const body of ["council", "board", "legislature", "commission"])
        if (new RegExp(`\\b${body}\\b`, "i").test(part.text))
          expect(
            needs?.some((fact) => fact.includes(body)),
            part.key,
          ).toBe(true);
      expect(part.text, part.key).not.toMatch(
        /\b(?:\d+|two|three|five|ten|twenty) years\b/i,
      );
    }
  });
});

describe("the conversation's composed lines", () => {
  // A composed subject's bank lists each piece once per line part: a piece
  // with two uses in the same part gives the bank two variants with one key,
  // and the composer then refuses the whole bank, so the subject goes silent
  // (news-talk at Artesia, MS, Nov 19: no answer after the player took a side).
  it("gives no piece two uses in the same subject and line part", () => {
    const bank = JSON.parse(
      readFileSync("data/english/parts/conversation.json", "utf8"),
    ) as {
      parts: { key: string; uses: { subject?: string; role: string }[] }[];
    };
    const twice = bank.parts.flatMap((part) => {
      const seen = new Set<string>();
      return part.uses.flatMap((use) => {
        if (!["opener", "core", "reason", "closer"].includes(use.role))
          return [];
        const at = `${use.subject}|${use.role}`;
        if (seen.has(at)) return [`${part.key}: ${at}`];
        seen.add(at);
        return [];
      });
    });
    expect(twice).toEqual([]);
  });
});

describe("a person slot in the conversation bank", () => {
  // The President's slot is "he" or "she" after the first mention, so in an
  // object's place it must be the object slot ("push back on him"), never the
  // subject one (the Player, Nov 19: "I'd push back on he there").
  it("takes its object form after a preposition", () => {
    const bank = JSON.parse(
      readFileSync("data/english/parts/conversation.json", "utf8"),
    ) as { parts: { key: string; text: string }[] };
    const wrong = bank.parts
      .filter((part) =>
        /\b(on|to|with|for|about|against|from|at|by|behind|of)\s+\{president\}/i.test(
          part.text,
        ),
      )
      .map((part) => `${part.key}: ${part.text}`);
    expect(wrong).toEqual([]);
  });
});

/**
 * What the words machine has read besides the rules' own words: the owner's
 * rulings about words from his rulings log, the playtest blocks, the prior
 * rulings and the play-first law (`data/english/rulings-read.json`), and his
 * grade notes, with the reason each note that no rule cites is not a rule
 * (`data/english/notes-not-rules.json`). Both files are read by the report of
 * `npm run words:rules`; `line-rules.test.ts` checks them.
 *
 * Pure: no files. The script and the test read the files.
 */
import type { LineRule } from "./line-rules";

interface RulingRead {
  readonly id: string;
  /** `path :: heading`: the file his words are copied from, and the heading they sit under. */
  readonly source: string;
  readonly date: string;
  /** His words, copied exactly from the source file. */
  readonly words: string;
  /** The id of the rule it is attached to in line-rules.json. */
  readonly rule?: string;
  /** Why it is not a rule. */
  readonly notARule?: string;
  /** The row of a later ruling that replaces this one. */
  readonly supersededBy?: string;
  readonly note?: string;
}

export interface RulingsReadFile {
  readonly schema: "english-rulings-read/1";
  readonly about: string;
  /** Rule ids another session is building: rulings may name them before they exist. */
  readonly pendingRules: Readonly<Record<string, string>>;
  readonly rulings: readonly RulingRead[];
}

interface NoteNotRule {
  readonly file: string;
  readonly key: string;
  readonly date: string;
  readonly note: string;
  readonly reason: string;
}

export interface NotesNotRulesFile {
  readonly schema: "english-notes-not-rules/1";
  readonly about: string;
  /**
   * Phrases he says of many lines ("I don't like that"), each with why: four
   * words that hold one are never a citation (the CTO, Dec 2, 7:51 p.m.).
   */
  readonly stockPhrases?: readonly {
    readonly words: string;
    readonly why: string;
  }[];
  readonly notes: readonly NoteNotRule[];
}

/** One grade row as the grade files hold it; only what the reading needs. */
export interface GradeRow {
  readonly key?: string;
  readonly parts?: readonly string[];
  readonly note?: string;
}

export interface GradeNote {
  /** The grade file's name, without its folder. */
  readonly file: string;
  /** The ledger key of the piece he graded. */
  readonly key: string;
  readonly note: string;
}

const normalWords = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .match(/[a-z0-9']+/g) ?? [];

const GRAM = 4;

/**
 * A voice note's heading, when he gave it and for which batch ("Oct 16,
 * morning: batch 15 review:"), says where the note sits, not what he said:
 * every note of a batch shares it, so a rule quoting one note of the batch
 * shares four words with all of them ("liked" and "good" beside "a weird
 * answer").
 */
const HEADING = /^(?:[^:]*:\s*)?batch \d+ review:\s*/i;
const grams = (words: readonly string[]): string[] =>
  words
    .slice(0, Math.max(0, words.length - GRAM + 1))
    .map((_, i) => words.slice(i, i + GRAM).join(" "));

/** Every grade row with a note, in file order. */
export function gradeNotesOf(
  files: readonly { file: string; grades: readonly GradeRow[] }[],
): GradeNote[] {
  return files.flatMap(({ file, grades }) =>
    grades.flatMap((row) =>
      row.note && (row.key ?? row.parts?.[0])
        ? [{ file, key: (row.key ?? row.parts?.[0])!, note: row.note }]
        : [],
    ),
  );
}

/**
 * Whether a rule cites the note: some four words of the note run through
 * the words a rule keeps from him (`from` and `examples`), or the whole note
 * sits inside one of them. Four words that hold a stock phrase (`stock`)
 * cite nothing: he says them of many lines.
 */
function noteMatcher(
  rules: readonly LineRule[],
  stock: readonly string[] = [],
): (note: string) => boolean {
  const stockRuns = stock.map((words) => ` ${normalWords(words).join(" ")} `);
  const cites = (gram: string) =>
    !stockRuns.some((run) => ` ${gram} `.includes(run));
  const said = rules.flatMap((rule) => [
    ...rule.from.map((entry) => entry.words),
    ...(rule.examples ?? []).map((entry) => entry.words),
  ]);
  const sources = said.map(normalWords);
  // The four words a note and a rule share are words he said, never the
  // heading every note of a batch shares (`HEADING`).
  const seen = new Set(
    said.map((words) => normalWords(words.replace(HEADING, ""))).flatMap(grams),
  );
  const padded = sources.map((words) => ` ${words.join(" ")} `);
  return (note) => {
    const words = normalWords(note);
    if (!words.length) return false;
    if (
      grams(normalWords(note.replace(HEADING, ""))).some(
        (gram) => seen.has(gram) && cites(gram),
      )
    )
      return true;
    const whole = ` ${words.join(" ")} `;
    return padded.some((source) => source.includes(whole));
  };
}

export interface ReadingReport {
  readonly notes: readonly GradeNote[];
  readonly unattachedNotes: readonly (GradeNote & {
    readonly date: string;
    readonly reason: string;
  })[];
  readonly rulings: readonly RulingRead[];
  readonly attachedRulings: number;
  /** Rulings per file, for the totals. */
  readonly perPlace: Readonly<Record<string, number>>;
}

const PLACES: readonly [string, (source: string) => boolean][] = [
  ["OWNER-DECISIONS.md", (s) => s.includes("coordination/OWNER-DECISIONS.md")],
  ["playtest blocks", (s) => s.includes("coordination/playtest/")],
  ["prior-rulings", (s) => s.includes("coordination/prior-rulings/")],
  ["play-first LAW.md", (s) => s.includes("play-first/LAW.md")],
];

/** The reading, joined: notes against the rules, rulings against their rules. */
export function readingOf(
  rules: readonly LineRule[],
  notes: readonly GradeNote[],
  rulings: RulingsReadFile,
  reasons: NotesNotRulesFile,
): ReadingReport {
  const attached = noteMatcher(
    rules,
    (reasons.stockPhrases ?? []).map((phrase) => phrase.words),
  );
  const why = new Map(
    reasons.notes.map((row) => [`${row.file}::${row.key}`, row]),
  );
  const unattachedNotes = notes
    .filter((note) => !attached(note.note))
    .map((note) => {
      const row = why.get(`${note.file}::${note.key}`);
      return {
        ...note,
        date: row?.date ?? "",
        reason: row?.reason ?? "",
      };
    });
  const perPlace: Record<string, number> = {};
  for (const [name, test] of PLACES)
    perPlace[name] = rulings.rulings.filter((r) => test(r.source)).length;
  return {
    notes,
    unattachedNotes,
    rulings: rulings.rulings,
    attachedRulings: rulings.rulings.filter((r) => r.rule).length,
    perPlace,
  };
}

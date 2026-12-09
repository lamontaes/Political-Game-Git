/**
 * The owner's grades, as the record of what he said about each line.
 *
 * The owner's grades come from his voice notes on played scenes, or from the
 * grade control in play, as one grade file per set in `data/english/grades/`.
 * Each row names the part keys of the line it grades:
 *
 *   { "batch": "voice-notes-oct15-28", "grades": [
 *     { "i": 1, "grade": "GOOD", "parts": ["conversation.greet.a"] },
 *     { "i": 4, "grade": "BAD", "note": "...", "parts": ["journal.vote.b"] } ] }
 *
 * `scripts/dialogue-batch/apply-grades.ts` folds every grade file into one
 * ledger, `data/english/part-grades.json`, counted per part key.
 *
 * Nothing reads the ledger at play time (owner, Dec 2: "No, don't block.
 * Remove. Change. This is how we get bloat."). A line he failed is changed in
 * place or deleted from its bank by that bank's writer, so a part still in a
 * bank that he graded BAD or FIX and never GOOD is a defect: `gradedBad` is
 * what the grading tooling and the build check read to name it.
 *
 * Pure: reads data, never the world.
 */
import ledgerFile from "../../data/english/part-grades.json" with { type: "json" };

export type OwnerGrade = "good" | "bad" | "fix";

/** Grades of one axis (formality, length, ...) a part was graded on. */
export interface AxisGradeCounts {
  readonly good: number;
  readonly bad: number;
  readonly fix: number;
}

export interface PartGradeCounts {
  /** Grades of lines made from this part alone. */
  readonly good: number;
  readonly bad: number;
  readonly fix: number;
  /** Grades of lines this part shared with other parts. */
  readonly sharedGood: number;
  readonly sharedBad: number;
  readonly sharedFix: number;
  /**
   * Per-axis grades from a multi-axis batch (personality fit, formality, word
   * choice, sentence structure, length). Absent on parts graded on one axis.
   */
  readonly axes?: Readonly<Record<string, AxisGradeCounts>>;
}

export interface PartGradeLedger {
  readonly schema: "english-part-grades/1";
  /** The graded batches folded in, oldest first. */
  readonly batches: readonly string[];
  readonly parts: Readonly<Record<string, PartGradeCounts>>;
  /**
   * The share of `parts` that comes from batches whose grade files are gone
   * (written by `apply-grades.ts`; the engine reads `parts` only). The totals
   * are always the grade files on disk folded fresh plus this share.
   */
  readonly kept?: {
    readonly batches: readonly string[];
    readonly parts: Readonly<Record<string, PartGradeCounts>>;
  };
}

export const PART_GRADES = ledgerFile as PartGradeLedger;

/**
 * Whether the owner failed a part: it is his to delete or change, and a part
 * still in a bank that this names fails the build
 * (`tests/guards/english/line-rules.test.ts`). Nothing filters it in play.
 *
 * With an axis, the part failed on that axis when it was graded BAD or FIX
 * there and never GOOD there; its grades on other axes do not count.
 *
 * Without an axis: a part graded BAD or FIX on a line of its own, and never
 * GOOD, failed. A part that only shared graded lines with other parts failed
 * once two such lines were BAD or FIX and none was GOOD, so one bad neighbor
 * does not sink a part that may be fine. A part graded on axes also failed
 * when every axis it was graded on is BAD or FIX and none is GOOD.
 */
export function gradedBad(
  partKey: string,
  ledger: PartGradeLedger = PART_GRADES,
  axis?: string,
): boolean {
  const counts = ledger.parts[partKey];
  if (!counts) return false;
  if (axis !== undefined) {
    const onAxis = counts.axes?.[axis];
    return (
      onAxis !== undefined && onAxis.good === 0 && onAxis.bad + onAxis.fix > 0
    );
  }
  if (counts.good > 0 || counts.sharedGood > 0) return false;
  if (counts.bad + counts.fix > 0) return true;
  if (counts.sharedBad + counts.sharedFix >= 2) return true;
  const graded = Object.values(counts.axes ?? {});
  return (
    graded.length > 0 &&
    graded.every((row) => row.good === 0 && row.bad + row.fix > 0)
  );
}

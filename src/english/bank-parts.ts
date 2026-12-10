/**
 * The one place a bank file of `data/english/parts/` becomes the parts a
 * module words from. Each module imports its own bank and maps the parts it
 * gets here to its own variants; which parts those are, and how a bank's
 * `{slot}` becomes the renderer's `{{slot}}`, is decided once, here.
 *
 * Every part of a bank plays. Nothing holds a line back at play time (owner,
 * Dec 2: "No, don't block. Remove. Change. This is how we get bloat."): a
 * line he failed, or one that breaks one of his rules, is changed in place or
 * deleted from its bank, and `npm run words:rules` and the English guard fail
 * the build while one is left in. The grade ledger and the rules are read by
 * that tooling, never here.
 */

/**
 * What a use's claim rests on, one vocabulary for every bank (the desk and the conversation
 * engine threads, Nov 16, on the lead's ruling that every piece declares its tie): `stand`, the
 * speaker's recorded stand, said as their view; `place`, a record of the hearer's or speaker's
 * town or household the question reaches; `law`, a law in force or a bill on record; `record`, a
 * figure or condition from a named record that is none of those (a macro month, a budget's
 * books); `frame`, claims nothing (a salutation, a thanks, a close). A use that states a claim
 * carries a tie other than `frame`, and the record behind it goes on the composed line's
 * `sourceRecordIds`.
 */
export type PartTie = "stand" | "place" | "law" | "record" | "frame";

/** One place a part is said: the director's subject and the role it words. */
export interface PartUse {
  subject: string;
  role: string;
  requiresFacts?: string[];
  /** Facts that keep the line true without being named in it (scene talk's `onlyWhen`); they rank as `requiresFacts` do. */
  onlyWhen?: string[];
  /** Facts that rule the piece out where the record holds them, as in scene talk. */
  excludesFacts?: string[];
  /** What the use's claim rests on (`PartTie`); declared on each use, read by the engine's tie rule. */
  tie?: PartTie;
}

/** A part of a bank file: the key a grade reaches it by, its words and where it is said. */
export interface BankPart<Use = PartUse> {
  key: string;
  text: string;
  uses: Use[];
}

/** The parts of a bank, in its order, that `fits` accepts. */
export function admittedParts<P extends { key: string }>(
  parts: readonly P[],
  fits: (part: P) => boolean = () => true,
): P[] {
  return parts.filter(fits);
}

/**
 * `{my_employer}` becomes the renderer's `{{my-employer}}`, and
 * `{last-together}` its `{{last-together}}`. The one converter every bank's
 * slots pass through. `special` words a
 * slot the director names another way ("host" is `{{host}}'s`); it returns
 * nothing for every other slot.
 */
export function directorSlots(
  text: string,
  special?: (slot: string) => string | undefined,
): string {
  return text.replace(
    /\{([\w-]+)\}/g,
    (_all, slot: string) => special?.(slot) ?? `{{${slot.replace(/_/g, "-")}}}`,
  );
}

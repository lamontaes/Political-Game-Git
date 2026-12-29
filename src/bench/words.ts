// The words the bench shows for records, all from the English engine's data.
import { JOURNAL_WORDS } from "../english/journal-words";
import { properName } from "../director/words";
import { schoolNameWords } from "../english/school-names";
import type { CoreState } from "../core2/types";
import { schoolsAttended } from "../core2/past";
import billCatalog from "../core2/data/legislature/bill-catalog.json" with { type: "json" };
import lineNames from "../core2/data/budgets/line-names.json" with { type: "json" };

/** "aunt", "brother": the English engine's relation word for a kin key and the other person's look. */
export function relationWord(
  core: CoreState,
  otherId: string,
  kin: string | null | undefined,
): string | null {
  if (!kin) return null;
  const words = JOURNAL_WORDS.relationWords[kin];
  if (!words) return null;
  const gender = core.people.get(otherId)?.looks?.gender ?? "other";
  return words[gender as keyof typeof words] ?? words.other ?? null;
}

/** The schools a person attended, in order, named from each school's own record (the school engine's run before the start and its record in play). */
export function schoolsOf(core: CoreState, personId: string) {
  return (
    schoolsAttended(core, personId)
      // A school with no record of its own (a place the world does not
      // keep) has no name to show (SG-HIST-school-elsewhere-unnamed).
      .flatMap((row) =>
        row.name
          ? [
              {
                name: schoolNameWords(properName(row.name)),
                date: row.date,
                recordId: row.recordId,
                stage: row.stage,
                grade: row.grade,
              },
            ]
          : [],
      )
      // One school for several stages (a district's elementary, middle and
      // high school) is listed once, from the year the person started there.
      .filter((school, at, all) => school.name !== all[at - 1]?.name)
  );
}

/**
 * A law's measure as a sentence says it, from its catalog label: a label
 * kept as "what: for whom" ("State campaign contribution limit: governor")
 * is said as a phrase ("campaign contribution limit for governor"), and
 * whose law it is ("State") the sentence says, not the label (Fable A,
 * Nov 13, rule 15).
 */
export function measureSaid(label: string): string {
  return label.replace(/^state /i, "").replace(/:\s*/, " for ");
}

/** Each policy question's and law amount's name on OPUS-GOV's bill catalog ("Limit groundwater withdrawal", "Minimum wage"). */
export function policyNames(): Record<string, string> {
  const names: Record<string, string> = {};
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") {
      const row = value as {
        kind?: string;
        name?: string;
        question?: string;
        series?: string;
      };
      if (row.kind === "policy-question" && row.name && row.question)
        names[row.question] = row.name[0]!.toUpperCase() + row.name.slice(1);
      // A law amount (the minimum wage, a tax rate) by its series.
      if (row.kind === "law-amount" && row.name && row.series)
        names[row.series] = row.name;
      Object.values(value).forEach(walk);
    }
  };
  walk(billCatalog);
  return names;
}

/** A budget line a local seat takes a position on ("budget-line:police"), by its name on the budgets screen (the source table's own item label). */
export function budgetLineNames(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(
      (lineNames as { lines: Record<string, { name: string }> }).lines,
    ).map(([line, row]) => [`budget-line:${line}`, row.name]),
  );
}

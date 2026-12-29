/**
 * The filing office as a person names it: the research note's first office,
 * without its asides. The note reads "Town clerk (party endorsements by town
 * committee/caucus; petitions certified by registrars of voters)" or "State
 * party chair (party candidates); Secretary of State (independents)"; a
 * person names the office. Whose county or town it is ("of the candidate's
 * home county", "in the candidate's city or town") is the research note's
 * gloss, never said aloud (P1, Richburg, South Carolina, Nov 13, rule 8).
 */
export function spokenOffice(note: string): string {
  // An aside inside the name ("County (local) board of elections") is
  // dropped, not where the name ends.
  const parts = note
    .replace(/\s*\([^)]*\)(?=\s+(?!and\b|or\b)[a-z])/g, "")
    .split(/\s*[;(]|\s+\/\s+|,\s/);
  const first = parts[0]!
    .replace(/\s+(?:of|in) the candidate's\b.*$/i, "")
    .trim();
  return first || note.trim();
}

/**
 * The filing office as the place says it. A research note that names a choice
 * ("City or town clerk") is settled by the kind of place the races here are
 * for, read from their own names ("Town of Wareham Select Board": the town
 * clerk; Fable A, Nov 13, rule 8). Null when the records do not settle it.
 */
export function saidOffice(
  note: string,
  races: readonly {
    title: string;
    seat?: { bodyName?: string | null } | null;
  }[],
): string | null {
  const office = spokenOffice(note);
  const choice = /^(?<one>\w+) or (?<other>\w+) (?<rest>.+)$/i.exec(
    office,
  )?.groups;
  if (!choice) return / or /i.test(office) ? null : office;
  const kind = races
    .map(
      (race) =>
        /\b(?<kind>Town|City|Village|Borough) of\b/.exec(
          `${race.seat?.bodyName ?? ""} ${race.title}`,
        )?.groups?.kind,
    )
    .find((word) => word !== undefined);
  if (!kind) return null;
  const word = [choice.one!, choice.other!].find(
    (option) => option.toLowerCase() === kind.toLowerCase(),
  );
  return word ? `${kind} ${choice.rest!}` : null;
}

import controls from "./data/controls.json" with { type: "json" };

/** "Ann, Bo and Cy": a list of names the way people say it. */
export function nameList(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Whole dollars, as people write a price. */
export const dollarsOf = (minor: number): string =>
  (minor / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
  });

/**
 * A district as the player reads it: "District 5" for the records' "05",
 * "District 4A" for "04A"; none for a seat elected at large ("00", "0",
 * "At-large"), which is the whole place (controls: politics.district).
 */
export function districtWords(district: string | null | undefined) {
  const code = (district ?? "").trim();
  if (!code || /^0+$/.test(code) || /^at[- ]large$/i.test(code)) return null;
  return controls.politics.district.replace(
    "{n}",
    code.replace(/^0+(?=\w)/, ""),
  );
}

/** A race's title: its office, then its district in words where it has one. */
export function raceTitle(title: string, district: string | null | undefined) {
  const words = districtWords(district);
  return words ? `${title} (${words})` : title;
}

// A government's sums as the budget drawings write them: billions and up as
// "$4.37 billion" at any level, millions as "$438 million" for a state or the
// country, and whole dollars below that and for a town or county.
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compact = (digits) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    compactDisplay: "long",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const billions = compact(2);
const millions = compact(0);
// A payment or a job's pay keeps one decimal of a million: "$15.4 million".
const millionsAndTenth = compact(1);

export function budgetMoney(minor, level, { entry = false, more = 0 } = {}) {
  const dollars = Math.round(Math.abs(minor) / 100);
  const sign = minor < 0 && dollars > 0 ? "−" : "";
  const shown = (format, digits) =>
    (more ? compact(digits + more) : format).format(dollars);
  if (dollars >= 1e9) return `${sign}$${shown(billions, 2)}`;
  if (dollars >= 1e6 && (level === "state" || level === "federal"))
    return `${sign}$${entry ? shown(millionsAndTenth, 1) : shown(millions, 0)}`;
  return `${sign}$${whole.format(dollars)}`;
}

/**
 * An old sum and its new one, told apart: when the two round to the same words,
 * both take another digit until they read differently.
 */
export function budgetMoneyPair(before, after, level) {
  let pair;
  for (let more = 0; more <= 6; more += 1) {
    pair = [before, after].map((sum) => budgetMoney(sum, level, { more }));
    if (before === after || pair[0] !== pair[1]) break;
  }
  return pair;
}

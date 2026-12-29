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

export function budgetMoney(minor, level) {
  const dollars = Math.round(Math.abs(minor) / 100);
  const sign = minor < 0 && dollars > 0 ? "−" : "";
  if (dollars >= 1e9) return `${sign}$${billions.format(dollars)}`;
  if (dollars >= 1e6 && (level === "state" || level === "federal"))
    return `${sign}$${millions.format(dollars)}`;
  return `${sign}$${whole.format(dollars)}`;
}

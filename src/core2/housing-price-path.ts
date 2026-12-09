/**
 * This world's home price level before day one: the housing engine's monthly
 * price step (housing-prices.ts) run from the economy's first month to day
 * one with no buyers or sellers (they are not in the world), from the
 * economy's pay and 30-year rate. The opening's values, the opening's
 * mortgages and the housing history all read this one path.
 */
import { centuryMonths, worldMonth } from "./macro-model";
import { stepLogLevel, supportedLog, type P } from "./housing-prices";
import { stopgap } from "./stopgaps";

const nextMonth = (month: string) => {
  const y = Number(month.slice(0, 4)),
    m = Number(month.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * The economy's month before day one, as the price level reads it: this
 * world's pay and 30-year rate in its own century (macro-model.ts), the same
 * figures the economy's pre-start pass records. A month before the century
 * reads its first month; one after the opening reads the opening. One
 * accessor, read by the path, the mortgages and play's fallback.
 */
export function economyMonthBefore(
  month: string,
  world: PriceWorld,
  p: P,
): { pay: number; ratePct: number } {
  const months = centuryMonths(world.startedAt, world.seed, p);
  const row =
    worldMonth(month, world.startedAt, world.seed, p) ??
    (month < months[0]!.month ? months[0]! : months.at(-1)!);
  return { pay: row.hourlyEarnings, ratePct: row.mortgage30Pct };
}

/** A world's path of the price level before day one, relative: exp(log level) by month. */
export interface PricePath {
  /** The first month the path runs (the economy's first month). */
  readonly from: string;
  /** Day one's month. */
  readonly through: string;
  /** The log level by month, from `from` through `through`. */
  readonly logByMonth: ReadonlyMap<string, number>;
  /** The economy's pay on day one's month (the pay index's base). */
  readonly payAtStart: number;
}

/** The world a path belongs to: its start and seed (its own past economy). */
export interface PriceWorld {
  readonly startedAt: string;
  readonly seed: string;
}

const paths = new Map<string, PricePath>();

/**
 * The level's path from the economy's first month to day one: the same step
 * as play, with no pressure (the buyers and sellers of those years are not in
 * the world). It starts where pay and rates put it. One path per world start,
 * shared by every place (a place's own past differs by its scale; its own
 * pay before day one is not simulated yet).
 */
export function pricePathTo(world: PriceWorld, p: P): PricePath {
  const through = world.startedAt.slice(0, 7);
  const key = `${world.seed}:${through}`;
  const held = paths.get(key);
  if (held) return held;
  // stopgapId: SG-WORLD-housing-price-past-pressure
  stopgap("SG-WORLD-housing-price-past-pressure");
  const payAtStart = economyMonthBefore(through, world, p).pay;
  const logByMonth = new Map<string, number>();
  const recent: number[] = [];
  let level: number | undefined;
  const from = centuryMonths(world.startedAt, world.seed, p)[0]!.month;
  for (let month = from; month <= through; month = nextMonth(month)) {
    const { pay, ratePct } = economyMonthBefore(month, world, p);
    const inputs = { payIndex: pay / payAtStart, ratePct, pressure: 0 };
    level =
      level === undefined
        ? supportedLog(inputs.payIndex, ratePct, p)
        : stepLogLevel(level, recent, inputs, p);
    recent.push(level);
    if (recent.length > p("macroMonthsPerYear") + 1) recent.shift();
    logByMonth.set(month, level);
  }
  const path = { from, through, logByMonth, payAtStart };
  // A few worlds at once (tests build several); the oldest goes first.
  if (paths.size >= 8) paths.delete(paths.keys().next().value!);
  paths.set(key, path);
  return path;
}

/**
 * The relative level on a date before or at day one. Before the economy's
 * first month (January 1925), the first month's level: nothing of the world
 * runs before it.
 */
export function pastLogLevel(path: PricePath, date: string): number {
  const month = date.slice(0, 7);
  const at =
    month > path.through ? path.through : month < path.from ? path.from : month;
  return path.logByMonth.get(at)!;
}

/** The last 13 months of the path through day one, oldest first: play's momentum starts from them. */
export function pastRecent(path: PricePath, p: P): number[] {
  const out: number[] = [];
  for (const [month, level] of path.logByMonth)
    if (month <= path.through) out.push(level);
  return out.slice(-(p("macroMonthsPerYear") + 1));
}

/**
 * How much a typical home's price moved between two dates before or at day
 * one in this world: the path's ratio. Mortgages and the history read it.
 */
export function pastPriceRatio(
  world: PriceWorld,
  from: string,
  to: string,
  p: P,
): number {
  const path = pricePathTo(world, p);
  return Math.exp(pastLogLevel(path, to) - pastLogLevel(path, from));
}

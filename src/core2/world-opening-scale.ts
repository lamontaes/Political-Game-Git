/**
 * What a dollar is worth in a world on its first day: the opening month of its own economy
 * (`historyMonths`, the published series moved by the world's offsets), read before anyone in
 * it exists. A law amount the century set as a share of pay (owner, Dec 7, 2026: "No real
 * figures in my game") is that share of this world's pay, so the minimum wage and pay come from
 * the same economy and neither waits on the other.
 */
import { historyMonths } from "./macro-model";
import { MACRO_PARAMETERS } from "./macro-reads";
import { parameter } from "./parameters";

export interface WorldOpeningScale {
  /** Average hourly earnings in the opening month, dollars. */
  readonly hourlyEarnings: number;
  /** The price index in the opening month. */
  readonly priceIndex: number;
}

const kept = new Map<string, WorldOpeningScale>();

export function worldOpeningScale(
  seed: string,
  startedAt: string,
): WorldOpeningScale {
  const key = `${seed}|${startedAt}`;
  let scale = kept.get(key);
  if (!scale) {
    // The macro tables first, then the core's own (the same lookup a world's parameters make).
    const p = (name: string) =>
      MACRO_PARAMETERS[name]?.value ?? parameter(name);
    const opening = historyMonths(startedAt, seed, p).at(-1);
    if (!opening) throw new Error(`No opening month for ${startedAt}`);
    scale = {
      hourlyEarnings: opening.hourlyEarnings,
      priceIndex: opening.priceIndex,
    };
    kept.set(key, scale);
  }
  return scale;
}

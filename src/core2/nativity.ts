/**
 * Where a person was born, as far as the Constitution cares: a native-born
 * adult (born in the United States or an island area, or abroad to a citizen
 * parent, as the American Community Survey counts it) can be a natural-born
 * citizen, and a foreign-born one cannot (U.S. Const. art. II, sec. 1, cl. 5).
 *
 * Who exists is drawn from the world's seed: an official's nativity is a seeded
 * draw against their state's native-born share, as the century from 1925 left
 * its towns (`town-century.ts`), kept as the past fact
 * `identity:nativity`. The draw is the same every time for the same person. It
 * decides nothing about what anyone does; the succession module reads the fact
 * to pass over someone it disqualifies. The sitting president and vice
 * president were qualified to stand, so they are native by the law.
 */
import { SeededRng } from "./kernel/rng";
import type { IsoDate, PersonInput, Source } from "./types";
import { placeStateKey } from "./place-map";
import { stateTownsSummary, TOWN_CENTURY_SOURCE } from "./town-century";

export const NATIVITY_FACT = "identity:nativity";

/**
 * A state's native-born share in this world: one less the share of its towns'
 * people born abroad. A place with no state reads as all native-born.
 */
export function nativeShareOf(stateKey: string | null, seed: string): number {
  const summary = stateKey ? stateTownsSummary(stateKey, seed) : null;
  return summary ? 1 - summary.foreignBornShare : 1;
}

export interface NativityFact {
  readonly nativity: "native" | "foreign-born";
  /** The date they began living in the United States: their birth, for the native-born. */
  readonly residentSince?: string;
}

/**
 * The past fact for a person's nativity, drawn from the world's seed against
 * their state's share. `qualified` is true for someone the law already
 * required to be natural-born (a president or vice president).
 */
export function nativityFact(input: {
  readonly seed: string;
  readonly personId: string;
  readonly placeId: string;
  readonly birthDate: string;
  readonly date: IsoDate;
  readonly qualified: boolean;
  readonly source: Source;
}): NonNullable<PersonInput["pastFacts"]>[number] {
  const share = nativeShareOf(
    placeStateKey(input.placeId) ?? null,
    input.seed,
  );
  // Seeded generation of who exists, never a choice anyone makes.
  const native =
    input.qualified ||
    new SeededRng(input.seed).fork(`nativity:${input.personId}`).next() < share;
  return {
    id: `${input.personId}:nativity`,
    date: input.date,
    kind: NATIVITY_FACT,
    summary: native
      ? "Born a citizen: native-born."
      : "Born abroad: foreign-born.",
    source: {
      tag: "ESTIMATED",
      citation: `${TOWN_CENTURY_SOURCE.citation} Share used: ${share.toFixed(4)}.`,
      asOf: input.source.asOf,
      estimatedFrom: "the state's native-born share in this world",
    },
    facts: native
      ? { nativity: "native", residentSince: input.birthDate }
      : { nativity: "foreign-born" },
  };
}

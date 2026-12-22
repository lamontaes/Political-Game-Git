/**
 * What each world's century (electorate-century.ts) was told as the world opened: the day it runs
 * up to and the played town, its state and its last sitting. A file of its own so the law readers
 * can key what they keep by it without loading the century.
 */
import { gameStartDate } from "./game-start";

/** A state legislature's regular sitting. */
interface Sitting {
  readonly year: number;
  readonly conveneAt: string;
  readonly adjournAt: string;
}

const openings = new Map<string, string>();
const townStates = new Map<string, string>();
/** The played state's last regular sitting before day one, named by the build (`tooling/past-sessions.ts`). */
const townSittings = new Map<string, Sitting>();
/** The played town's place key: its own and its county's offices are counted seat by seat. */
const townPlaces = new Map<string, { key: string; geoid: string }>();

/**
 * Records what a world's century runs up to, by its seed: the day the world opens on and the
 * played town's state, sitting and place, before anything reads the offices.
 */
export function setCenturyOpening(
  seed: string,
  startDate?: string,
  /** The played town's state (`US-XX`): its legislature is counted seat by seat. */
  townState?: string,
  /** The played state's last regular sitting before day one, which the real bill engine runs. */
  sitting?: Sitting,
  /** The played town's place key and geoid: its mayor, council and county offices are run from 1925. */
  townPlace?: { key: string; geoid: string },
): void {
  if (startDate) openings.set(seed, startDate);
  if (townState) townStates.set(seed, townState);
  if (townPlace) townPlaces.set(seed, townPlace);
  if (sitting) townSittings.set(seed, sitting);
  else townSittings.delete(seed);
}

/** The day a world's century runs up to: the one its build recorded, else the game's start. */
export function openingOf(seed: string): string {
  return openings.get(seed) ?? gameStartDate();
}

/** The played town's state in the world last opened on a seed. */
export const townStateOf = (seed: string) => townStates.get(seed);

/** The played state's last regular sitting before day one in the world last opened on a seed. */
export const townSittingOf = (seed: string) => townSittings.get(seed);

/** The played town's place in the world last opened on a seed. */
export const townPlaceOf = (seed: string) => townPlaces.get(seed);

/**
 * What a world's legislature pass reads beyond the seed: the day it runs up to, the played town,
 * its state and its last sitting. Two worlds on one seed in different towns are two passes, so
 * anything kept from the pass is kept under this and never under the seed alone.
 */
export function centuryWorldKey(
  seed: string,
  startDate: string = openingOf(seed),
): string {
  const sitting = townSittings.get(seed);
  return [
    seed,
    startDate,
    townStates.get(seed) ?? "",
    townPlaces.get(seed)?.key ?? "",
    sitting ? `${sitting.year}:${sitting.conveneAt}:${sitting.adjournAt}` : "",
  ].join("|");
}

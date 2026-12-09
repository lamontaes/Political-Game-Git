/**
 * The firearm reads a law's reach selects by (`householdOwnsFirearm`,
 * `countedFirearmShare`), which firearm-ownership.ts registers when it
 * loads (the world's module list loads it). A file of its own so the law
 * reach can read them without importing the firearm engine, which reads the
 * crime engine and household incomes.
 */
import type { CoreAPI } from "./types";

interface FirearmReads {
  householdOwnsFirearm(api: CoreAPI, householdId: string): boolean;
  countedFirearmShare(api: CoreAPI, placeId: string): number;
}

let reads: FirearmReads | undefined;

/** The firearm engine registers its reads. */
export function registerFirearmReads(engine: FirearmReads): void {
  reads = engine;
}

function engine(): FirearmReads {
  if (!reads)
    throw new Error("The firearm engine (firearm-ownership.ts) is not loaded.");
  return reads;
}

/** Whether a named household keeps a firearm (firearm-ownership.ts). */
export function householdOwnsFirearm(
  api: CoreAPI,
  householdId: string,
): boolean {
  return engine().householdOwnsFirearm(api, householdId);
}

/** The share of a place's counted households that keep a gun (firearm-ownership.ts). */
export function countedFirearmShare(api: CoreAPI, placeId: string): number {
  return engine().countedFirearmShare(api, placeId);
}

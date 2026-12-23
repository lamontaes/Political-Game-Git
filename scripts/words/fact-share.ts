/**
 * How common each fact is, counted by playing drawn towns: of the talks that
 * came up, in how many was the fact there? A fact that nearly every talk has
 * (a name, a place, being an adult) says nothing about the person in front of
 * the player, so a line can't rest on it alone.
 *
 *   node --import tsx scripts/words/fact-share.ts --seeds a,b,c --days 60
 *
 * Counts one seed's town twice, as a resident and as a local officeholder, and
 * adds them to data/english/fact-share.json under that seed, so a rerun of a
 * seed replaces its own counts and nothing else's.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { ageOn } from "../../src/core2/counted-groups";
import { drawPlace } from "../core2-year/place";
import { playedTalks } from "./talk-claims";

const FILE = new URL("../../data/english/fact-share.json", import.meta.url);

interface TownCount {
  readonly place: string;
  readonly days: number;
  readonly talks: number;
  /** How many of those talks each fact was in. */
  readonly facts: Readonly<Record<string, number>>;
}
export interface FactShareFile {
  readonly about: string;
  readonly towns: Readonly<Record<string, TownCount>>;
}

/** The share of all counted talks each fact was in; a fact never met is absent. */
export function factShares(
  file: FactShareFile = JSON.parse(readFileSync(FILE, "utf8")),
): ReadonlyMap<string, number> {
  const towns = Object.values(file.towns);
  const talks = towns.reduce((sum, town) => sum + town.talks, 0);
  const counts = new Map<string, number>();
  for (const town of towns)
    for (const [key, n] of Object.entries(town.facts))
      counts.set(key, (counts.get(key) ?? 0) + n);
  return new Map([...counts].map(([key, n]) => [key, n / talks]));
}

const ADULT_AGE = 18;

function countTown(seed: string, days: number): TownCount {
  const place = drawPlace(seed, "fact-share");
  const facts: Record<string, number> = {};
  let talks = 0;
  for (const official of [false, true])
    for (const { core, scene } of playedTalks({
      placeSeed: place.seed,
      placeKey: place.key,
      days,
      official,
    })) {
      talks += 1;
      const keys = new Set(scene.facts.map((fact) => fact.key));
      // Counted beside the scene's own facts, as the plainest thing true of nearly everybody.
      const born = core.people.get(scene.askerId)?.birthDate;
      if (born && ageOn(born, core.date) >= ADULT_AGE) keys.add("adult");
      for (const key of keys) facts[key] = (facts[key] ?? 0) + 1;
    }
  return {
    place: `${place.name} (${place.key})`,
    days,
    talks,
    facts: Object.fromEntries(
      Object.entries(facts).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}

function main(): void {
  const arg = (name: string) => {
    const at = process.argv.indexOf(name);
    return at < 0 ? undefined : process.argv[at + 1];
  };
  const seeds = arg("--seeds")?.split(",");
  if (!seeds) throw new Error("--seeds a,b,c");
  const days = Number(arg("--days") ?? "60");
  for (const seed of seeds) {
    const town = countTown(seed, days);
    const file = JSON.parse(readFileSync(FILE, "utf8")) as FactShareFile;
    writeFileSync(
      FILE,
      `${JSON.stringify({ ...file, towns: { ...file.towns, [seed]: town } }, null, 2)}\n`,
    );
    process.stdout.write(`${seed} ${town.place}: ${town.talks} talks\n`);
  }
}

if (process.argv[1]?.endsWith("fact-share.ts")) main();

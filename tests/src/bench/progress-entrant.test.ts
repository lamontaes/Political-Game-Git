import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { benchProgress } from "../../../src/bench/progress";
import { buildBenchWorld } from "../../../src/bench/world";

// The progress panel's first two steps need a life at the entry age. A new game
// starts a player as an adult, 18 or the age they pick (owner, Nov 16), so a
// town whose opening holds nobody aged 17 or 18 still has the life: the
// youngest adults stand in. At Clam Lake, Wisconsin (place 5514850) nobody
// there was under 19 and steps 1 and 2 read "not in the new core yet"
// (#10406). The place is drawn; the case is made in it by taking the town's
// 17- and 18-year-olds out of the count, so every drawn place holds it.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it("a town with nobody aged 17 or 18 still has a first step, with no player given", () => {
  const place = drawPlace(seed, "progress-entrant");
  const where = `${place.name}, seed ${seed}`;
  setBookkeeping(false);
  const { core, placeId } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const ageOf = (id: string) =>
    ageOnDate(
      makeIsoDate(core.people.get(id)!.birthDate),
      makeIsoDate(core.date),
    );
  const ids = [...(core.peopleByPlace.get(placeId) ?? [])];
  const atEntry = ids.filter(
    (id) => core.people.get(id)!.alive && [17, 18].includes(ageOf(id)),
  );
  const adults = ids.filter(
    (id) => core.people.get(id)!.alive && ageOf(id) >= 19,
  );
  expect(adults.length, `${where}: no adults to stand in`).toBeGreaterThan(0);

  // As the town opens.
  const asOpened = benchProgress(core, placeId).steps.slice(0, 2);
  // With the 17- and 18-year-olds gone.
  for (const id of atEntry) core.people.get(id)!.alive = false;
  const without = benchProgress(core, placeId).steps.slice(0, 2);
  process.stdout.write(
    `${where}: ${atEntry.length} aged 17 or 18, ${adults.length} adults; as opened: ${asOpened
      .map((row) => row.status)
      .join(
        " / ",
      )}; without them: ${without.map((row) => row.status).join(" / ")}\n`,
  );
  expect(
    without.map((row) => row.status),
    `${where}: steps 1 and 2 with nobody aged 17 or 18`,
  ).toEqual(["reachable now", "reachable now"]);
  const evidence = without[0]!.evidence as { personId: string } | undefined;
  expect(
    evidence && ageOf(evidence.personId),
    `${where}: the stand-in's age`,
  ).toBeGreaterThanOrEqual(19);
}, 600_000);

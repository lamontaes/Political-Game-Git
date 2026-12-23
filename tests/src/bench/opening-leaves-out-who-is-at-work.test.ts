import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { openingArrivalMinute } from "../../../src/director/opening-evening";
import { isOnShift } from "../../../src/director/shift";

// Somebody at work when the game opens at home didn't watch the address there:
// they aren't on its record, in the first talk's room or in the corner (the
// CTO, Dec 22). Towns are drawn until one has a home with a night worker.
const DRAWS = 24;
const ask = async (method: string, path: string, query = {}) => {
  const reply = await benchRequest(
    method,
    new URL(`${path}?${new URLSearchParams(query)}`, "http://bench"),
    { developer: false },
  );
  const body = JSON.parse(String(reply.body));
  if (reply.status !== 200) throw new Error(`${path}: ${body.error}`);
  return body;
};

it("leaves whoever is at work out of the evening at home", async () => {
  const pinned = process.env.GOLDEN_PATH_SEED;
  let found: { me: string; away: string; home: string[] } | undefined;
  let where = "";
  for (let draw = 0; draw < (pinned ? 1 : DRAWS) && !found; draw++) {
    const seed = pinned ?? randomUUID();
    const world = await ask("POST", "/api/newlife", { seed, pick: "1" });
    where = `${world.placeName}, seed ${seed}`;
    const core = benchWorld().core!;
    for (const household of core.households.values()) {
      const home = household.memberIds.filter(
        (id) => core.people.get(id)?.alive,
      );
      if (home.length < 2) continue;
      const working = (id: string, me: string) =>
        isOnShift(core, id, openingArrivalMinute(core, me));
      const me = home.find(
        (id) =>
          core.people.get(id)!.birthDate < "2005" &&
          !working(id, id) &&
          home.some((other) => other !== id && working(other, id)),
      );
      if (!me) continue;
      const away = home.find((id) => id !== me && working(id, me))!;
      found = { me, away, home };
      break;
    }
    console.log(`${where}: ${found ? "a night worker" : "no night worker"}`);
  }
  if (!found) throw new Error(`${where}: no home with somebody at work`);
  const { me, away, home } = found;

  await ask("POST", "/api/play", { id: me, opens: "1" });
  const { core, director } = benchWorld();
  const minute = openingArrivalMinute(core!, me);
  const there = home.filter((id) => !isOnShift(core!, id, minute));
  const story = director!.ledger.opening!;
  expect(there, where).not.toContain(away);
  expect([...story.home.memberIds], `${where}: the evening`).toEqual(there);
  const witnesses = core!.durableLog.get(story.id as never) as unknown as {
    witnessIds: string[];
  };
  expect([...witnesses.witnessIds].sort(), `${where}: the record`).toEqual(
    [...there].sort(),
  );
  const scene = await ask("GET", "/api/scene", { id: me });
  expect(
    scene.people.map((row: { id: string }) => row.id),
    `${where}: the corner`,
  ).not.toContain(away);
}, 600_000);

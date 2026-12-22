import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import {
  benchRequest,
  benchWorld,
  replayLife,
  saveLifeNow,
} from "../../../src/bench/handler";
import { subjectsBetween } from "../../../src/director/conversation";

// Whoever is picked in Play as opens on the President's address, at home with
// their own household, once and on the first day only (the CTO, Dec 22). Towns
// are drawn until one has a mayor; every draw is printed.
const DRAWS = 12;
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

it("opens on the address for the person picked, once", async () => {
  let seed = "";
  let place = "";
  let holders: { personId: string; title: string }[] = [];
  const titled = (title: string) => holders.find((row) => row.title === title);
  // A pinned town is that town: only a drawn one is drawn again.
  const pinned = process.env.GOLDEN_PATH_SEED;
  for (let draw = 0; draw < (pinned ? 1 : DRAWS) && !titled("Mayor"); draw++) {
    seed = pinned ?? randomUUID();
    const world = await ask("POST", "/api/newlife", { seed, pick: "1" });
    place = world.placeName;
    expect(world.sceneMomentId, "nobody is picked yet").toBeUndefined();
    holders = await ask("GET", "/api/advanced/officeholders");
    console.log(`${place}, seed ${seed}: mayor ${titled("Mayor")?.personId}`);
  }
  const where = `${place}, seed ${seed}`;
  if (!titled("Mayor")) throw new Error(`${where} has no mayor`);
  const mayor = titled("Mayor")!.personId;
  const opened = await ask("POST", "/api/play", { id: mayor, opens: "1" });
  expect(opened.personId, where).toBe(mayor);
  expect(opened.sceneMomentId, where).toMatch(/president\.address/);

  const schedule = () => {
    const { core, director } = benchWorld();
    const book = director!.ledger.people.get(mayor as never)!;
    return {
      date: core!.date,
      scenes: book.schedule.map((row) => [row.momentId, row.outcome]),
    };
  };
  const { core, director } = benchWorld();
  const home = core!.households
    .get(core!.people.get(mayor as never)!.householdId)!
    .memberIds.filter((id) => core!.people.get(id)?.alive);
  const opening = await ask("GET", "/api/opening", { id: mayor });
  expect(opening.home.memberIds, `${where}: another household`).toEqual(home);
  const other = home.find((id) => id !== mayor);
  if (other)
    expect(
      subjectsBetween(core!, mayor as never, other).some(
        (row) => row.aboutId === director!.ledger.opening!.id,
      ),
      `${where}: nobody at home can bring it up`,
    ).toBe(true);

  // It opens once: not again that day, and not for a change of person later.
  const next = holders.find((row) => row.personId !== mayor)!.personId;
  await expect(
    ask("POST", "/api/play", { id: next, opens: "1" }),
    where,
  ).rejects.toThrow("already opened");
  await ask("POST", "/api/advance", { mode: "day" });
  const lived = schedule();
  const save = structuredClone(saveLifeNow()!);
  await ask("POST", "/api/play", { id: next });
  expect(
    director!.ledger.people
      .get(next as never)!
      .schedule.filter((row) => row.opensTheGame),
    `${where}: replayed for someone picked later`,
  ).toEqual([]);

  // A saved life opens again on the same scene.
  await replayLife(save, { developer: false });
  expect(schedule(), `${where}: loaded another opening`).toEqual(lived);
}, 900_000);

it("never has the President hear their own speech", async () => {
  const seed = process.env.GOLDEN_PATH_SEED ?? randomUUID();
  const world = await ask("POST", "/api/newlife", { seed, pick: "1" });
  const where = `${world.placeName}, seed ${seed}`;
  const holders: { personId: string; title: string }[] = await ask(
    "GET",
    "/api/advanced/officeholders",
  );
  const president = holders.find((row) => row.title === "President")!.personId;
  const opened = await ask("POST", "/api/play", { id: president, opens: "1" });
  expect(opened.sceneMomentId, where).toBeNull();
  const chapters: { key: string }[] = await ask("GET", "/api/journal", {
    id: president,
  });
  console.log(`${where}: ${chapters.length} chapters in the Journal`);
  expect(
    chapters.filter((row) => row.key.startsWith("evening:")),
    `${where}: the Journal says they watched it`,
  ).toEqual([]);
}, 900_000);

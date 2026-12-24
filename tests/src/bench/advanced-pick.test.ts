/**
 * Advanced, Play as: the world learns who the player is at the moment they are
 * picked, and the list runs from the town outward. The place is drawn from the
 * places with a town or township government (GOLDEN_PATH_SEED pins it) and
 * driven through the same requests the page sends.
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { placeLocalGovernmentUnits } from "../../../src/core2/gov-rules/local-governments";
import { corePlaceByKey } from "../../../src/core2/place-lookup";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const hasTownship = (key: string) =>
  placeLocalGovernmentUnits(corePlaceByKey(key)).townships.length > 0;
const place = drawPlace(seed, "advanced-pick", hasTownship);
const where = `${place.name} (${place.key}), seed ${place.seed}`;

const saves = mkdtempSync(join(tmpdir(), "advanced-pick-"));
beforeAll(() => {
  process.env.OCD_SAVE_DIR = saves;
});
afterAll(() => {
  delete process.env.OCD_SAVE_DIR;
  rmSync(saves, { recursive: true, force: true });
});

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: true,
  });
  expect(reply.status, `${path} at ${where}: ${String(reply.body)}`).toBe(200);
  return JSON.parse(String(reply.body));
};

it(`a pick under Advanced becomes the world's player (seed ${seed})`, async () => {
  process.stdout.write(`ADVANCED PICK ${where}\n`);
  await ask(
    "POST",
    `/api/newlife?seed=${place.seed}&placeKey=${place.key}&pick=1`,
  );
  const holders: { personId: string; level: string }[] = await ask(
    "GET",
    "/api/advanced/officeholders",
  );
  const rank = (level: string) =>
    ["city township", "county", "state", "federal"].findIndex((row) =>
      row.split(" ").includes(level),
    );
  const ranks = holders.map((row) => rank(row.level));
  expect(ranks, where).toEqual([...ranks].sort((a, b) => a - b));
  const core = benchWorld().core!;
  const picked = holders.find((row) => row.personId !== core.playerId)!;

  await ask("POST", `/api/play?id=${picked.personId}&opens=1`);

  expect(core.playerId, where).toBe(picked.personId);
  const person = core.people.get(picked.personId as never)!;
  const home = core.households.get(person.householdId)!;
  for (const id of home.memberIds)
    expect(core.focusPersonIds.has(id as never), `${where}: ${id}`).toBe(true);
}, 600_000);

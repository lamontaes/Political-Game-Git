/**
 * A press the game refuses is not part of the life. A reply the scene doesn't
 * offer, sent three times, a campaign act on a race the player isn't in and
 * talk to nobody each answer 400, change nothing, and are not in the save;
 * what the player really did still is, and the save rebuilds the same world
 * with no request skipped. In a place drawn from all 56.
 */
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { snapshotWorld } from "../../../src/core2/snapshot";
import {
  benchRequest,
  benchWorld,
  replayLife,
  saveLifeNow,
} from "../../../src/bench/handler";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`refused:${Date.now()}`).digest("hex");

const send = (method: string, path: string) =>
  benchRequest(method, new URL(path, "http://bench"), { developer: false });

/** Each part of the world hashed, but the list of stopgaps met, which a read can add to. */
function world(): Map<string, string> {
  const snap = snapshotWorld(benchWorld().core!) as unknown as {
    world: {
      core: Record<string, unknown>;
      modules: [string, unknown][];
      parts: unknown;
    };
  };
  const hash = (value: unknown) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const out = new Map([["parts", hash(snap.world.parts)]]);
  for (const [key, value] of Object.entries(snap.world.core))
    if (key !== "stopgapHits") out.set(`core.${key}`, hash(value));
  for (const [id, store] of snap.world.modules)
    out.set(`module.${id}`, hash(store));
  return out;
}
const differs = (a: Map<string, string>, b: Map<string, string>) =>
  [...a.keys()].filter((key) => a.get(key) !== b.get(key));

it("a refused press changes nothing and is not in the save", async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "refused-"));
  const place = drawPlace(runSeed, "refused");
  const where = `${place.name}, ${place.state} (${place.key}), seed ${place.seed}, run seed ${runSeed}`;
  process.stdout.write(`refused presses: ${where}\n`);
  const begun = await send(
    "POST",
    `/api/newlife?${new URLSearchParams({ seed: place.seed, placeKey: place.key })}`,
  );
  expect(begun.status, `${where}: ${String(begun.body).slice(0, 200)}`).toBe(
    200,
  );
  expect((await send("POST", "/api/advance?mode=day")).status, where).toBe(200);

  const { director, player } = benchWorld();
  const moment = director!.ledger.people
    .get(player!.personId! as never)
    ?.schedule.at(-1);
  expect(moment, `a scene to answer wrongly: ${where}`).toBeTruthy();
  const reply = `/api/story/reply?${new URLSearchParams({ momentId: moment!.momentId, path: "999" })}`;
  const kept = saveLifeNow()!.commands.length;
  const before = world();
  for (const wrong of [
    reply,
    reply,
    reply,
    "/api/campaign/act?filingId=filing:none&kind=ad",
    "/api/talk/open?otherId=person_none",
  ]) {
    const answer = await send("POST", wrong);
    expect(answer.status, `${wrong}: ${where}`).toBe(400);
  }
  expect(differs(before, world()), `changed by a refusal: ${where}`).toEqual(
    [],
  );
  expect(saveLifeNow()!.commands.length, `saved: ${where}`).toBe(kept);

  expect((await send("POST", "/api/advance?mode=day")).status, where).toBe(200);
  const save = saveLifeNow()!;
  expect(save.commands.length, `the real press is saved: ${where}`).toBe(
    kept + 1,
  );
  const played = world();
  const { skipped } = await replayLife(save, { developer: false });
  expect(skipped, `skipped on loading: ${where}`).toEqual([]);
  expect(differs(played, world()), `after loading: ${where}`).toEqual([]);
}, 400_000);

// @vitest-environment node
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  benchRequest,
  benchWorld,
  savedLives,
} from "../../../src/bench/handler";
import { unopenedScenes } from "../../../src/bench/unopened-scenes";

// A scene that fails to load twice is gone past so the day can go on (#11829).
// Nobody saw it, so the game counts it with its reason, keeps no answer for it,
// and the save holds it, so a loaded life still knows.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const WEEKS = 12;
const WHY = "Not now.";

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: true,
  });
  const body = JSON.parse(String(reply.body));
  expect(reply.status, `${method} ${path}: ${body.error}`).toBeLessThan(400);
  return body;
};
interface Stop {
  kind: string;
  pauseId: string;
  stop?: { modules: { moduleId: string; recordId: string }[] };
}

it(`a scene that never opened is counted as unseen, never as left (draw ${seed})`, async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "never-opened-"));
  await ask("POST", `/api/newlife?seed=${seed}`);
  const where = `${benchWorld().placeId}, seed ${seed}`;
  let packet: Stop = (await ask("POST", "/api/advance?mode=week")).packet;
  let momentId: string | undefined;
  for (let press = 0; press < WEEKS * 7 && !momentId; press += 1) {
    if (packet.kind === "stop") {
      momentId = packet.stop!.modules.find((row) =>
        benchWorld()
          .director!.ledger.people.get(benchWorld().player!.personId as never)
          ?.momentsById.has(row.recordId),
      )?.recordId;
      if (momentId) break;
      packet = (
        await ask("POST", `/api/resume?kind=stop&pauseId=${packet.pauseId}`)
      ).packet;
    } else packet = (await ask("POST", "/api/advance?mode=week")).packet;
  }
  expect(momentId, `${where}: no scene stopped the clock`).toBeDefined();
  const { personId } = benchWorld().player!;
  const { date } = benchWorld()
    .director!.ledger.people.get(personId as never)!
    .schedule.find((row) => row.momentId === momentId)!;
  const unseen = async () => {
    const day = await ask(
      "GET",
      `/api/dev/director/day?person=${personId}&date=${date}`,
    );
    return {
      counted: day.byReason.unopened,
      why: day.moments.find(
        (row: { momentId: string }) => row.momentId === momentId,
      )?.unopened,
    };
  };
  expect((await unseen()).counted, where).toBeUndefined();
  await ask(
    "POST",
    `/api/story/unopened?${new URLSearchParams({ momentId: momentId!, reason: WHY })}`,
  );
  await ask("POST", `/api/resume?kind=stop&pauseId=${packet.pauseId}`);
  expect(await unseen(), where).toEqual({ counted: 1, why: WHY });
  const replies = [...benchWorld().core!.durableLog.values()].filter(
    (row) =>
      row.kind === "scene.reply" && JSON.stringify(row).includes(momentId!),
  );
  expect(replies, `${where}: an answer kept for a scene nobody saw`).toEqual(
    [],
  );
  // A load runs the saved requests again (save-life.test.ts loads a whole life); this one is in the save, and counts it again.
  await ask("POST", "/api/advance?mode=day");
  const saved = savedLives()[0]!
    .save.commands.map((row) => row.payload as { method: string; url: string })
    .filter((row) => row.url.startsWith("/api/story/unopened"));
  expect(saved.length, `${where}: kept in the save`).toBe(1);
  unopenedScenes(benchWorld().core!).clear();
  expect((await unseen()).counted, where).toBeUndefined();
  await ask(saved[0]!.method, saved[0]!.url);
  expect(await unseen(), `${where}, from the save`).toEqual({
    counted: 1,
    why: WHY,
  });
  process.stdout.write(`${where}: ${momentId} on ${date} counted once\n`);
}, 240_000);

import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";

// Say nothing and Leave conversation are offered in every scene that asks the
// player for a reply, and they are two different things. Neither is a reply: the scene is over for its
// moment, no reply is on record, which of the two it was is kept, and the same scene is not put to the player
// again. A place drawn from all 56; days are played until a scene asks for a
// reply.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const MAX_DRAWS = 4;
const DAYS = 40;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

async function ask(method: string, route: string): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: true },
    "",
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, ...(text ? JSON.parse(text) : {}) };
}

/** Days go by until a stop plays a scene with a reply to pick; that scene, or none in `DAYS`. */
async function sceneThatAsks(): Promise<
  { momentId: string; typeKey: string } | undefined
> {
  for (let day = 0; day < DAYS; day += 1) {
    let body = await ask("POST", "/api/advance?mode=day");
    for (let stops = 0; stops < 50; stops += 1) {
      if (body.pollingPlace || body.candidateMorning) {
        await ask("POST", "/api/polling-place/leave");
        break;
      }
      if (body.packet?.kind !== "stop") break;
      for (const row of (body.packet.stop?.modules ?? []) as Json[]) {
        if (row.kind !== "interrupt" || !row.recordId) continue;
        const momentId = String(row.recordId);
        const story = await ask("GET", `/api/story?${q({ momentId })}`);
        if (story.talk?.tree?.replies?.length)
          return { momentId, typeKey: String(story.talk.typeKey) };
      }
      body = await ask(
        "POST",
        `/api/resume?${q({ kind: "stop", pauseId: String(body.packet.pauseId ?? "") })}`,
      );
    }
  }
  return undefined;
}

it("a scene met with silence, or walked out of, is over with no reply on record", async () => {
  const passedOver: string[] = [];
  for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
    const place = drawPlace(`${seed}-${draw}`, "scene-passed-over");
    const where = `${place.name}, ${place.state} (${place.key}), seed ${place.seed}`;
    const life = await ask(
      "POST",
      `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
    );
    const scene = life.status === 200 ? await sceneThatAsks() : undefined;
    if (!scene) {
      passedOver.push(where);
      continue;
    }
    process.stdout.write(`${where}: ${scene.typeKey}\n`);
    const core = benchWorld()!.core!;
    const replies = () =>
      [...core.eventIds].filter((id) =>
        id.startsWith(`scene-reply:${scene.momentId}:`),
      );
    const passed = await ask(
      "POST",
      `/api/story/pass?${q({ ...scene, by: "leaving" })}`,
    );
    expect(passed.status, `${where}: ${JSON.stringify(passed)}`).toBe(200);
    expect(replies(), where).toEqual([]);
    const unsaid = await ask("POST", `/api/story/pass?${q(scene)}`);
    expect(unsaid.status, `${where}: passed over with no way named`).not.toBe(
      200,
    );
    const after = await ask(
      "GET",
      `/api/story?${q({ momentId: scene.momentId })}`,
    );
    expect(after.talk?.typeKey, `${where}: put to the player again`).not.toBe(
      scene.typeKey,
    );
    return;
  }
  throw new Error(`No scene asked for a reply in: ${passedOver.join("; ")}`);
}, 900000);

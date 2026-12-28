/**
 * Leaving a talk that's still going on is walking away from somebody, and it isn't
 * the same as saying nothing. They know it afterward, with where,
 * the day and which talk. Saying nothing isn't leaving, and neither is closing
 * a talk that's over. Played through the bench's routes, in a place drawn from
 * all 56; the place and seed are in every failure message.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { TALK_LEFT } from "../../../src/director/leave-talk";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`talk-left:${Date.now()}`).digest("hex");
const place = drawPlace(runSeed, "talk-left");
const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}`;

interface Talk {
  lines: { speakerId: string; text: string }[];
  choices: { key: string }[];
}

const call = async <T>(method: string, path: string): Promise<T> => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: false,
  });
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body).toString("utf8");
  expect(reply.status, `${where} ${path}: ${text.slice(0, 200)}`).toBe(200);
  return JSON.parse(text) as T;
};

it("keeps who was walked away from, and nothing for a silence or a talk that's over", async () => {
  const { personId: me } = await call<{ personId: string }>(
    "POST",
    `/api/newlife?seed=${place.seed.slice(0, 8)}&placeKey=${place.key}`,
  );
  const core = benchWorld().core!;
  const known = (id: string) =>
    [...(core.knowledgeByPerson.get(id as never)?.values() ?? [])].filter(
      (row) => row.key.startsWith(`event:${TALK_LEFT}:${me}:${id}:`),
    );
  const open = (id: string) =>
    call<Talk | null>(
      "POST",
      `/api/talk/open?otherId=${encodeURIComponent(id)}`,
    );
  let left = 0;
  let over = 0;
  for (const other of [...core.people.keys()].slice(0, 400)) {
    if (left && over) break;
    if (other === me) continue;
    let talk = await open(other);
    if (!talk?.choices.length) continue;
    if (!over) {
      // Silence until they've nothing more to say, and then the talk is closed.
      for (let turn = 0; turn < 12 && talk.choices.length; turn++)
        talk = await call<Talk>("POST", "/api/talk/silent");
      expect(known(other), `silence isn't leaving: ${where}`).toEqual([]);
      if (talk.choices.length) continue;
      await call("POST", "/api/talk/leave");
      expect(known(other), `the talk was over: ${where}`).toEqual([]);
      over += 1;
      continue;
    }
    const last = talk.lines.findLast((row) => row.speakerId === other)?.text;
    await call("POST", "/api/talk/leave");
    expect(known(other), where).toHaveLength(1);
    const event = [...core.durableLog.values()].find(
      (row) => row.id === known(other)[0]!.value,
    )!;
    expect(event.personIds, where).toEqual([me, other]);
    expect(event.date, where).toBe(core.date);
    expect(event.facts, where).toMatchObject({
      leftBy: me,
      ...(last ? { last } : {}),
    });
    expect(event.facts!.venue, where).toBeTruthy();
    expect(event.facts!.talk, where).toBeTruthy();
    left += 1;
  }
  expect({ left, over }, `talks tried: ${where}`).toEqual({ left: 1, over: 1 });
}, 180_000);

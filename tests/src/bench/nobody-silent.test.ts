// @vitest-environment node
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";

// Nobody who has nothing to say can be tapped, and no scene opens with nothing in it (owner, Dec 28).
// A new life in a drawn place, played by the presses the screen makes: every day, everyone the room
// says can be talked to is tapped, a few of the town's places are gone to, and every scene that stops
// the day is opened.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAYS = 28;

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {});
  const body = JSON.parse(String(reply.body));
  expect(reply.status, `${method} ${path}: ${body?.error}`).toBeLessThan(400);
  return body;
};

it(`everyone who can be tapped has something to say, and every scene that opens does (draw ${seed})`, async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "nobody-silent-"));
  const life = await ask("POST", `/api/newlife?seed=${seed}`);
  const me = benchWorld().player!.personId!;
  const where = `${life.placeName}, seed ${seed}`;
  let seen = 0;
  let taps = 0;
  let scenes = 0;
  const open = async (momentId: string) => {
    const story = await ask("GET", `/api/story?momentId=${momentId}`);
    const said = [
      ...story.lines.map((line: { text: string }) => line.text),
      ...(story.speech?.parts ?? []),
    ];
    expect(said.join("").trim(), `${where}: ${momentId} says nothing`).not.toBe(
      "",
    );
    scenes += 1;
  };
  const tapEveryone = async (scene: {
    people: { personId: string; talkable?: boolean }[];
  }) => {
    for (const person of scene.people) {
      if (person.personId === me) continue;
      seen += 1;
      if (!person.talkable) continue;
      const talk = await ask(
        "POST",
        `/api/talk/open?otherId=${person.personId}`,
      );
      const who = `${where}, ${benchWorld().core!.date}: ${person.personId}`;
      expect(talk, `${who} can be tapped and says nothing`).not.toBeNull();
      taps += 1;
      if (talk.sceneMomentId) await open(talk.sceneMomentId);
      else {
        expect(talk.lines.length, who).toBeGreaterThan(0);
        await ask("POST", "/api/talk/leave");
      }
    }
  };
  if (life.sceneMomentId) await open(life.sceneMomentId);
  await tapEveryone(await ask("GET", `/api/scene?id=${me}`));
  let { packet } = await ask("POST", "/api/advance?mode=day");
  const last = benchWorld().core!.date;
  const days = new Set([last]);
  for (let press = 0; days.size < DAYS && press < DAYS * 12; press += 1) {
    if (packet?.kind === "stop") {
      for (const row of packet.stop.modules)
        if (
          benchWorld()
            .director!.ledger.people.get(me as never)
            ?.momentsById.has(row.recordId)
        )
          await open(row.recordId);
      ({ packet } = await ask(
        "POST",
        `/api/resume?kind=stop&pauseId=${packet.pauseId}`,
      ));
      continue;
    }
    await tapEveryone(await ask("GET", `/api/scene?id=${me}`));
    const places = await ask("GET", "/api/goto");
    const place = places[days.size % places.length];
    if (place?.organizationId) {
      const went = await ask(
        "POST",
        `/api/goto/visit?org=${place.organizationId}`,
      );
      if (went.sceneMomentId) await open(went.sceneMomentId);
      await tapEveryone(went);
    }
    ({ packet } = await ask("POST", "/api/advance?mode=day"));
    days.add(benchWorld().core!.date);
  }
  expect(seen, `${where}: people in the room`).toBeGreaterThan(0);
  process.stdout.write(
    `${where}: ${days.size} days, ${seen} people seen, ${taps} talks and ${scenes} scenes opened\n`,
  );
}, 600_000);

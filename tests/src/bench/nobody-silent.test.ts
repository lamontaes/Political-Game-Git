// @vitest-environment node
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { benchRequest, benchWorld } from "../../../src/bench/handler";

// Nobody who has nothing to say can be tapped, and no scene opens with nothing in it (owner, Dec 28).
// A new life in a drawn place, played by the presses the screen makes: every day, everyone the room
// says can be talked to is tapped, a few of the town's places are gone to, and every scene that stops
// the day is opened.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAYS = 28;
/** The most places a speech is tried in. */
const DRAWS = 8;

const ask = async (method: string, path: string, sent = "") => {
  const reply = await benchRequest(
    method,
    new URL(path, "http://bench"),
    { developer: true },
    sent,
  );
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

// The player files, says where they stand and gives a speech; nobody in the crowd can be tapped for nothing.
it(`a crowd the player spoke to has nobody to tap for nothing (draw ${seed})`, async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "crowd-silent-"));
  const person = encodeURIComponent(
    JSON.stringify({
      givenName: "Pat",
      familyName: "Candidate",
      gender: "female",
      birthYear: 1985,
      birthMonth: 6,
      birthDay: 1,
    }),
  );
  const passedOver: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const life = await ask(
      "POST",
      `/api/newlife?seed=${seed}-crowd-${draw}&person=${person}`,
    );
    const where = `${life.placeName}, seed ${seed}-crowd-${draw}`;
    await ask(
      "POST",
      "/api/dev/run-until",
      JSON.stringify({ event: "may-file" }),
    );
    const { contests } = await ask("GET", "/api/government");
    let filingId: string | undefined;
    for (const { contest } of contests) {
      const reply = await benchRequest(
        "POST",
        new URL(`/api/file?contestId=${contest.id}`, "http://bench"),
        { developer: true },
      );
      filingId =
        reply.status < 400
          ? JSON.parse(String(reply.body)).filing?.id
          : undefined;
      if (filingId) break;
    }
    if (!filingId) {
      passedOver.push(`${where}: no race took the player's filing`);
      continue;
    }
    const me = benchWorld().player!.personId!;
    // Who comes to a speech is whoever the doors warmed and whoever volunteered.
    const outing = new URLSearchParams({ filingId, kind: "canvass" });
    await ask("POST", `/api/campaign/day?${outing}`);
    const volunteers = new URLSearchParams({ filingId, kind: "volunteer" });
    await ask("POST", `/api/campaign/act?${volunteers}`);
    await ask("POST", "/api/advance?mode=day");
    const { venues } = await ask("GET", `/api/campaign?id=${me}`);
    const question = PLATFORM_QUESTIONS[0]!;
    await ask(
      "POST",
      `/api/campaign/platform?${new URLSearchParams({ filingId, question, position: "1" })}`,
    );
    const { scene } = await ask(
      "POST",
      `/api/campaign/speech?${new URLSearchParams({ filingId, question, venue: venues[0] })}`,
    );
    const crowd = scene.people.filter(
      (row: { personId: string }) => row.personId !== me,
    );
    if (!crowd.length) {
      passedOver.push(`${where}: nobody came`);
      continue;
    }
    for (const row of crowd) {
      expect(typeof row.talkable, `${where}: ${row.personId}`).toBe("boolean");
      if (row.talkable)
        expect(
          await ask("POST", `/api/talk/open?otherId=${row.personId}`),
          `${where}: ${row.personId} can be tapped and says nothing`,
        ).not.toBeNull();
    }
    process.stdout.write(
      `${where}: ${crowd.length} in the crowd; passed over: ${passedOver.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(`No speech drew a crowd: ${passedOver.join("; ")}`);
}, 600_000);

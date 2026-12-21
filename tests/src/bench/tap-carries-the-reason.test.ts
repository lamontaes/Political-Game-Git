import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import type { CoreState } from "../../../src/core2/types";

// A tap on someone opens the scene that is the reason you are there (Dec 21): after a morning at the
// doors every resident who opened has their own door scene that same day, never small talk, and the
// player stays on the street until they have talked to them or gone on with the day. Before, the tap
// opened a talk about nothing ("Working these days?") and the door scene came by itself a day later.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const MAX_DRAWS = 6;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  query: Record<string, string> = {},
): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(`${route}?${new URLSearchParams(query)}`, "http://bench"),
    { developer: true },
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, body: text ? JSON.parse(text) : null };
}

it(`every door that opened has its own scene the day it was knocked (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `tap-door:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const made = await ask("POST", "/api/newlife", {
        seed: place.seed,
        placeKey: place.key,
      });
      if (made.status !== 200) {
        passed.push(`${where}: ${JSON.stringify(made.body)}`);
        continue;
      }
      const core = benchWorld().core! as CoreState;
      const me = core.playerId!;
      const races = (await ask("GET", "/api/government/local-races")).body
        ?.races;
      const race = (races as Json[] | undefined)?.find(
        (row) => row.mayAnnounce,
      );
      if (!race) {
        passed.push(`${where}: no race to announce for`);
        continue;
      }
      const announced = await ask("POST", "/api/announce", {
        contestId: race.contestId,
      });
      const filingId = announced.body.filing.id as string;
      const day = (
        await ask("POST", "/api/campaign/day", { filingId, kind: "canvass" })
      ).body;
      // The door with the most at stake stops the clock; the others are the player's to walk up to.
      const others = ((day.scene?.people ?? []) as Json[]).filter(
        (person) => person.talkable !== false,
      );
      if (others.length < 2) {
        passed.push(`${where}: ${others.length} other doors with a scene`);
        continue;
      }
      expect(day.packet.kind, where).toBe("stop");
      await ask("POST", "/api/resume", {
        kind: "stop",
        pauseId: day.packet.pauseId,
      });
      const said: string[] = [];
      for (const person of others) {
        const now = (await ask("GET", "/api/scene", { id: me })).body;
        expect(now.place, `${where}: still on the street`).toBe(
          day.scene.place,
        );
        expect(
          now.people.find((row: Json) => row.personId === person.personId)
            ?.talkable,
          `${where}: ${person.name} can be talked to`,
        ).toBe(true);
        const opened = (
          await ask("POST", "/api/talk/open", { otherId: person.personId })
        ).body;
        expect(opened?.sceneMomentId, `${where}: ${person.name}`).toBeTruthy();
        const story = (
          await ask("GET", "/api/story", { momentId: opened.sceneMomentId })
        ).body;
        expect(story.talk.askerId, where).toBe(person.personId);
        expect(["door-ask", "door-signature"], where).toContain(
          String(story.talk.typeKey).split("|")[0],
        );
        said.push(
          `${person.name}: ${story.narration.map((l: Json) => l.text).join(" ")} / ${story.talk.opening.map((l: Json) => l.text).join(" / ")} / ${story.talk.tree.lines.map((l: Json) => l.text).join(" ")}`,
        );
      }
      // Once each: nobody is left with a reason, so the day out is over.
      const after = (await ask("GET", "/api/scene", { id: me })).body;
      expect(after.place, where).not.toBe(day.scene.place);
      process.stdout.write(
        `TAP-DOOR (GOLDEN_PATH_SEED=${seed}) ${where}\n${said.join("\n")}\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had two more doors: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

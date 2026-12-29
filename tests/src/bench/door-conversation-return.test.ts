import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  benchRequest,
  benchWorld,
  emptyBench,
  savedLives,
} from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { pledgeOf } from "../../../src/core2/modules/campaigns";
import { petitionSigners } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { speakerVoice } from "../../../src/director/speaker-voice";
import { talksWith } from "../../../src/director/talks";
import type { PersonId } from "../../../src/core2/types";

// Regression from an ordinary drawn life, with no inserted contacts, votes,
// speakers or traits. The place and all actual commands are printed below.
type Packet = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function ask(
  method: string,
  path: string,
  query: Record<string, string> = {},
): Promise<Packet> {
  const reply = await benchRequest(
    method,
    new URL(path + "?" + new URLSearchParams(query), "http://bench"),
    { developer: false },
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  expect(reply.status, `${method} ${path}: ${text}`).toBe(200);
  return text ? JSON.parse(text) : null;
}

it("a real knock opens the marked resident's conversation without turning it into a vote; the same resident remembers a return", async () => {
  setBookkeeping(false);
  const place = drawPlace(
    process.env.GOLDEN_PATH_SEED ?? "elian-door-baseline-1",
    "door-integration",
  );
  console.log("DOOR PLACE", place);
  await ask("POST", "/api/newlife", { seed: place.seed, placeKey: place.key });
  const races = await ask("GET", "/api/government/local-races");
  const race = races.races.find((r: Packet) => r.mayAnnounce);
  expect(race, `No eligible announcement in ${place.name}`).toBeTruthy();
  const announced = await ask("POST", "/api/announce", {
    contestId: race.contestId,
  });
  let firstResident: PersonId | undefined;
  let returned = false;
  let quiet = false;
  const paths: Packet[] = [];
  for (let day = 0; day < 20 && !returned; day++) {
    const out = await ask("POST", "/api/campaign/day", {
      filingId: announced.filing.id,
      kind: "canvass",
    });
    const core = benchWorld().core!,
      me = core.playerId!;
    const residents = out.scene.people.filter((p: Packet) => p.personId !== me);
    for (const person of residents) {
      const voice = speakerVoice(core, person.personId);
      if (![4, 6, 7].includes(voice)) {
        expect(person.door).toBeUndefined();
        quiet = true;
      }
    }
    const person = residents.find(
      (p: Packet) => p.door && (!firstResident || p.personId === firstResident),
    );
    if (person) {
      const other = person.personId as PersonId;
      firstResident ??= other;
      const before = talksWith(core, me, other)?.times ?? 0;
      const api = coreAPI(core);
      const pledge = pledgeOf(api, other, me, race.contestId);
      const signatures = petitionSigners(api, announced.filing.id);
      let turn = await ask("POST", "/api/story/door", {
        id: person.door,
        other,
        action: "open",
      });
      expect(talksWith(core, me, other)?.times ?? 0).toBe(before);
      const path: Packet = {
        date: core.date,
        resident: other,
        cause: person.door,
        voice: speakerVoice(core, other),
        opening: turn.lines,
        steps: [],
      };
      if (before)
        expect(turn.lines.map((l: Packet) => l.text).join(" ")).toContain(
          "You came by before.",
        );
      let presses = 0;
      while (!turn.done && presses++ < 6) {
        const choice = turn.view.picks[0];
        expect(choice).toBeTruthy();
        const prior = path.steps.at(-1)?.selected;
        if (prior?.at === 219)
          expect(
            turn.view.picks.map((pick: Packet) => pick.text),
          ).not.toContain(prior.text);
        const press = {
          id: person.door,
          other,
          step: String(turn.step),
          action: String(choice.at),
        };
        path.steps.push({ offered: turn.view.picks, selected: choice });
        turn = await ask("POST", "/api/story/door", press);
        path.steps.at(-1).answer = turn.lines;
        expect(talksWith(core, me, other)?.times).toBe(before + 1);
        const repeated = await benchRequest(
          "POST",
          new URL(
            "/api/story/door?" + new URLSearchParams(press),
            "http://bench",
          ),
          { developer: false },
        );
        expect(repeated.status).toBe(409);
        expect(talksWith(core, me, other)?.times).toBe(before + 1);
      }
      expect(turn.done).toBe(true);
      expect(pledgeOf(api, other, me, race.contestId)).toEqual(pledge);
      expect(petitionSigners(api, announced.filing.id)).toEqual(signatures);
      if (before) {
        const saved = savedLives().find(
          ({ save }) => save.cover?.personId === me,
        );
        expect(saved).toBeDefined();
        const recorded = talksWith(core, me, other);
        emptyBench();
        await ask("POST", "/api/load", { save: saved!.id });
        const reopened = benchWorld().core!;
        expect(reopened).not.toBe(core);
        expect(reopened.date).toBe(core.date);
        expect(talksWith(reopened, me, other)).toEqual(recorded);
        const resumed = await ask("GET", "/api/story/door");
        expect(resumed).toMatchObject({
          other,
          id: person.door,
          step: turn.step,
          done: true,
          lines: turn.lines,
        });
      }
      await ask("POST", "/api/story/door", {
        id: person.door,
        other,
        step: String(turn.step),
        action: "continue",
      });
      paths.push(path);
      returned = before > 0;
    }
    let packet = out.packet;
    while (packet?.kind === "stop")
      packet = (await ask("POST", "/api/resume", { pauseId: packet.pauseId }))
        .packet;
    if (!returned) {
      packet = (await ask("POST", "/api/advance", { mode: "day" })).packet;
      while (packet?.kind === "stop")
        packet = (await ask("POST", "/api/resume", { pauseId: packet.pauseId }))
          .packet;
    }
  }
  console.log("DOOR PATHS", JSON.stringify(paths));
  expect(
    quiet,
    "A reached resident with an unsupported voice stayed quiet",
  ).toBe(true);
  expect(returned, "The same resident must actually be met again").toBe(true);
}, 360_000);

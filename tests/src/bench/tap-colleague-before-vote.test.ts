import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { openReason, tapOpens } from "../../../src/bench/meeting-reason";
import { storyScene } from "../../../src/bench/story";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  memberKey,
  members,
  voteBetween,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

// A colleague met before the vote on your own bill is there about the vote (Dec 21): at the office the
// tap opens the ask for their vote, even where the count already carries the bill and nobody was asked;
// at home, where the ask has no lines that fit, it opens nothing. Before, both opened talk about a job.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
const MOST_DAYS = 90;

it(`a tap on a colleague before the vote opens the vote (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `tap-colleague:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      let world;
      try {
        world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        passed.push(`${where}: no player can live here`);
        continue;
      }
      const { core, director } = world;
      const api = coreAPI(core);
      const full = (officeId: string) =>
        members(api, officeId)
          .map(memberKey)
          .filter((id) => core.people.get(id)?.alive)
          .sort() as PersonId[];
      const body = townSeats(api)
        .map((row) => row.office)
        .filter(
          (office) =>
            ["city", "county", "township"].includes(office.level) &&
            full(office.id).length > 2,
        )
        .sort((a, b) => full(b.id).length - full(a.id).length)[0];
      if (!body) {
        passed.push(`${where}: no body with three members`);
        continue;
      }
      const player = full(body.id)[0]!;
      core.playerId = player;
      core.focusPersonIds.add(player);
      director.watch(core, player);
      for (const question of seatView(core, player).questions.slice(0, 6))
        try {
          seatAct(core, player, {
            kind: "draft",
            officeId: body.id,
            question,
            value: 1,
          });
        } catch {
          /* a question the body cannot take */
        }
      const household = core.people.get(player)!.householdId;
      // A colleague whose answer has no line yet is offered nothing, and is named below.
      const opensAtOffice = (id: PersonId) => {
        const opens = tapOpens(core, director, player, id, {
          date: core.date,
          minuteOfDay: 10 * 60,
          where: "place",
        });
        expect(opens, `${where}: never small talk`).not.toBe("talk");
        if (opens === "none")
          passed.push(`${where}, ${core.date}: ${id} has no line for a yes`);
        return opens === "scene";
      };
      let colleague: PersonId | undefined;
      for (let day = 1; day <= MOST_DAYS && !colleague; day += 1) {
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        colleague = full(body.id).find((id) => {
          const vote = id !== player && voteBetween(api, player, id);
          return (
            vote &&
            !vote.asked &&
            vote.bill.sponsorId === player &&
            core.people.get(id)!.householdId !== household &&
            opensAtOffice(id)
          );
        });
      }
      if (!colleague) {
        passed.push(`${where}: no vote on a bill of the player's in reach`);
        continue;
      }
      const at = { date: core.date, minuteOfDay: 10 * 60 };
      const vote = voteBetween(api, player, colleague)!;
      expect(
        tapOpens(core, director, player, colleague, { ...at, where: "home" }),
        where,
      ).toBe("none");
      const office = { ...at, where: "place" as const };
      expect(tapOpens(core, director, player, colleague, office), where).toBe(
        "scene",
      );
      const momentId = openReason(core, director, player, colleague, office);
      expect(momentId, where).toBeTruthy();
      const story = storyScene(core, director, player, momentId!, 10 * 60);
      expect(story.talk?.askerId, where).toBe(colleague);
      expect(story.talk?.typeKey, where).toContain("vote-sought");
      const words = [
        ...story.narration.map((line) => line.text),
        ...story.talk!.opening.map((line) => line.text),
        ...story.talk!.tree!.lines.map((line) => line.text),
      ];
      expect(words.join(" "), where).toContain(vote.bill.number);
      // Nobody counted the votes, so nobody may say it is close.
      expect(words.join(" "), where).not.toContain("a vote or two");
      // It is ten in the morning, not the evening before.
      expect(words.join(" "), where).not.toContain("evening");
      // Asked, and not answered yet: another tap still opens nothing but this.
      expect(
        tapOpens(core, director, player, colleague, office),
        where,
      ).not.toBe("talk");
      process.stdout.write(
        `TAP-COLLEAGUE (GOLDEN_PATH_SEED=${seed}) ${where}, ${core.date}, vote ${vote.floorDate}\n${words.join("\n")}\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(`No drawn place had such a vote: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

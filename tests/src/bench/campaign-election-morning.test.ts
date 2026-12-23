/**
 * While election morning waits for the player to vote or stay home, the
 * campaign page offers no outing. After a reload the page could be opened on
 * that morning with its buttons lit, and a press was refused where nobody
 * could see it. Reached through the bench's own routes in places drawn from
 * all 56; set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { onBallotOn } from "../../../src/bench/election-night";
import { fileForOffice } from "../../../src/bench/government";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { openContests } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { gatherSignatures } from "../../support/campaign-petition-kit";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: true,
  });
  return { status: reply.status, body: String(reply.body) };
};

interface Outing {
  outing: string;
  available: boolean;
}

/**
 * The two ways to come to election morning: a jump on the calendar, or using
 * up the day before by the hour until the clock stands exactly at midnight.
 */
const WAYS = ["a calendar jump", "hours that end at midnight"] as const;

it.each(WAYS)(
  "no outing is offered until election morning is answered: %s",
  async (way) => {
    const passed: string[] = [];
    setBookkeeping(false);
    try {
      for (let draw = 0; draw < DRAWS; draw += 1) {
        const place = drawPlace(`${seed}:${draw}`, "campaign-election-morning");
        const where = `${place.name} (${place.key}), GOLDEN_PATH_SEED=${seed}, place seed ${place.seed}`;
        const built = await ask(
          "POST",
          `/api/build?seed=${encodeURIComponent(place.seed)}`,
        );
        expect(built.status, where).toBe(200);
        const world = benchWorld();
        const core = world.core!;
        const player = world.player!;
        const me = core.playerId!;
        player.select(me);
        const races = () =>
          [...openContests(coreAPI(core))].filter(
            (c) => c.electionDate >= addDays(makeIsoDate(core.date), 60),
          );
        for (let waited = 0; waited < 500 && !races().length; waited += 1)
          advanceCore(core, addDays(makeIsoDate(core.date), 1));
        const race = races()
          .sort(
            (a, b) =>
              a.electionDate.localeCompare(b.electionDate) ||
              a.id.localeCompare(b.id),
          )
          .find((contest) => {
            try {
              if (fileForOffice(core, me, contest.id).status === "refused")
                return false;
            } catch {
              // An office the player can't run for: the next one.
              return false;
            }
            gatherSignatures(core, `filing:${contest.id}:${me}`);
            return onBallotOn(core, me, contest.electionDate);
          });
        if (!race) {
          passed.push(`${where}: no race the player could stand in`);
          continue;
        }
        const filingId = `filing:${race.id}:${me}`;
        const mine = () =>
          player.pollingPlace?.record.electionDate === race.electionDate;
        for (
          let step = 0;
          step < 400 && !mine() && core.date < race.electionDate;
          step += 1
        ) {
          if (player.packet?.kind === "stop")
            player.resume({ kind: "stop", pauseId: player.packet.pauseId });
          else if (player.pollingPlace) player.leavePolls();
          else if (way === "a calendar jump")
            player.advance("calendar", race.electionDate);
          else {
            const eve = addDays(makeIsoDate(race.electionDate), -1);
            const at = player.packet?.at;
            if (!at || at.date < eve) player.advance("calendar", eve);
            else {
              const left = 24 - at.minuteOfDay / 60;
              const waited = await ask("POST", `/api/wait?hours=${left}`);
              expect(waited.status, where).toBe(200);
              // The clock stops at midnight with the day not begun; the reply
              // carries the polls, so the page opens them.
              if (player.packet?.kind === "complete") {
                expect(player.packet.at, where).toEqual({
                  date: race.electionDate,
                  minuteOfDay: 0,
                });
                expect(core.date, where).toBe(eve);
                if (player.pollingPlace)
                  expect(
                    JSON.parse(waited.body).pollingPlace,
                    `${where}: Hour opens the polls`,
                  ).toBeTruthy();
                else {
                  const lit = (
                    JSON.parse(
                      (await ask("GET", `/api/campaign?id=${me}`)).body,
                    ) as { campaigns: { outings: Outing[] }[] }
                  ).campaigns.flatMap((row) =>
                    row.outings.filter((outing) => outing.available),
                  );
                  expect(lit, `${where}: offered at midnight`).toEqual([]);
                  break;
                }
              }
            }
          }
        }
        if (!mine()) {
          passed.push(`${where}: no polls to go to on ${race.electionDate}`);
          continue;
        }

        const outings = async () => {
          const page = await ask("GET", `/api/campaign?id=${me}`);
          expect(page.status, `${where}: ${page.body.slice(0, 300)}`).toBe(200);
          return (
            JSON.parse(page.body) as {
              campaigns: { filing: { id: string }; outings: Outing[] }[];
            }
          ).campaigns.find((row) => row.filing.id === filingId)!.outings;
        };
        const press = () =>
          ask(
            "POST",
            `/api/campaign/day?${new URLSearchParams({ filingId, kind: "canvass" })}`,
          );
        const held = await outings();
        expect(held.length, where).toBeGreaterThan(0);
        expect(
          held.filter((row) => row.available),
          `${where}: offered while the polls wait`,
        ).toEqual([]);
        const before = JSON.stringify([core.date, player.packet?.at]);
        const refused = await press();
        expect(refused.status, where).toBe(400);
        expect(
          JSON.stringify([core.date, player.packet?.at]),
          `${where}: a refused press leaves the clock alone`,
        ).toBe(before);

        // Answered, the page opens up again and says the day it is.
        expect((await ask("POST", "/api/polling-place/leave")).status).toBe(
          200,
        );
        // A scene can be waiting that morning: Hour shows it, never midnight.
        if (player.packet?.kind === "stop") {
          const waited = await ask("POST", "/api/wait?hours=1");
          expect(JSON.parse(waited.body).packet?.pauseId, where).toBe(
            player.packet.pauseId,
          );
        }
        for (let i = 0; i < 20 && player.packet?.kind === "stop"; i += 1)
          player.resume({ kind: "stop", pauseId: player.packet.pauseId });
        const after = await outings();
        const doors = after.find((row) => row.outing === "doors")!;
        if (doors.available) {
          const out = await press();
          expect(out.status, `${where}: ${out.body.slice(0, 300)}`).toBe(200);
          expect(core.date, where).toBe(race.electionDate);
        }
        process.stdout.write(
          `${where}: election ${race.electionDate}, ${held.length} outings held back, doors after: ${doors.available}; passed over: ${passed.join(" | ") || "none"}\n`,
        );
        return;
      }
      throw new Error(`No drawn place had the case:\n${passed.join("\n")}`);
    } finally {
      setBookkeeping(true);
    }
  },
  1_800_000,
);

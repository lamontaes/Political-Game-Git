/**
 * What a candidate does on the first morning is kept under that morning's
 * date. The doors were knocked before the clock left the opening evening, so
 * the campaign's log dated them a day early. Pressed through the bench's own
 * route in places drawn from all 56; set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  CAMPAIGNS_MODULE_ID,
  type CauseRow,
} from "../../../src/core2/modules/campaigns";
import type { FilingRow } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

const ask = async (path: string) => {
  const reply = await benchRequest("POST", new URL(path, "http://bench"), {
    developer: true,
  });
  return {
    status: reply.status,
    body: String(reply.body),
  };
};

it("doors knocked on the first morning are dated that morning", async () => {
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "campaign-outing-own-day");
    const where = `${place.name} (${place.key}), GOLDEN_PATH_SEED=${seed}, place seed ${place.seed}`;
    const built = await ask(
      `/api/build?seed=${encodeURIComponent(place.seed)}`,
    );
    expect(built.status, where).toBe(200);
    const world = benchWorld();
    const core = world.core!;
    const me = core.playerId!;
    world.player!.select(me);
    const race = (
      localRaces(core) as unknown as {
        races: { contestId: string; mayAnnounce: boolean }[];
      }
    ).races.find((r) => r.mayAnnounce);
    if (!race) {
      passed.push(`${where}: no race to announce for`);
      continue;
    }
    const made = announceForOffice(core, me, race.contestId);
    expect(made.status, where).toBe("announced");
    const filingId = (made as { filing: FilingRow }).filing.id;
    const evening = core.date;
    const morning = addDays(makeIsoDate(evening), 1);
    expect(world.player!.packet, `${where}: a clock not started`).toBe(
      undefined,
    );

    const out = await ask(
      `/api/campaign/day?${new URLSearchParams({ filingId, kind: "canvass" })}`,
    );
    expect(out.status, `${where}: ${out.body.slice(0, 300)}`).toBe(200);
    const at = world.player!.packet!.at;
    expect(at.date, `${where}: the clock after the doors`).toBe(morning);
    const causes = coreAPI(core)
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("causes")
      .query("byCandidate", [me]) as unknown as CauseRow[];
    const doors = causes.filter((row) => row.act === "door");
    if (!doors.length) {
      passed.push(`${where}: nobody the game names was home`);
      continue;
    }
    expect([...new Set(doors.map((row) => row.date))], where).toEqual([
      morning,
    ]);
    // The outing's hours are spent once, from the morning, through any scene
    // that came up on the way.
    const player = world.player!;
    const hours = (JSON.parse(out.body) as { hours: number }).hours;
    const met: number[] = [];
    while (player.packet!.kind === "stop" && met.length < 10) {
      met.push(player.packet!.at.minuteOfDay);
      player.resume({ kind: "stop", pauseId: player.packet!.pauseId });
    }
    expect(player.packet!.at, `${where}: the hours spent`).toEqual({
      date: morning,
      minuteOfDay: player.dayStartMinute() + hours * 60,
    });
    process.stdout.write(
      `${where}: ${doors.length} doors dated ${morning}, ${met.length} scenes on the way, done at ${JSON.stringify(player.packet!.at)}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    return;
  }
  throw new Error(`No drawn place had the case:\n${passed.join("\n")}`);
}, 900_000);

it("a candidate who dies in the night knocks on no doors", async () => {
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:death:${draw}`, "campaign-outing-own-day");
    const where = `${place.name} (${place.key}), GOLDEN_PATH_SEED=${seed}, place seed ${place.seed}`;
    const built = await ask(
      `/api/build?seed=${encodeURIComponent(place.seed)}`,
    );
    expect(built.status, where).toBe(200);
    const world = benchWorld();
    const core = world.core!;
    const me = core.playerId!;
    const player = world.player!;
    player.select(me);
    const race = (
      localRaces(core) as unknown as {
        races: { contestId: string; mayAnnounce: boolean }[];
      }
    ).races.find((r) => r.mayAnnounce);
    if (!race) {
      passed.push(`${where}: no race to announce for`);
      continue;
    }
    const made = announceForOffice(core, me, race.contestId);
    const filingId = (made as { filing: FilingRow }).filing.id;
    // The death itself is forced: it lands as the night is lived.
    const live = player.beginDay.bind(player);
    player.beginDay = (hours: number) => {
      const lived = live(hours);
      coreAPI(core).updatePerson(me, { alive: false });
      return lived;
    };
    const out = await ask(
      `/api/campaign/day?${new URLSearchParams({ filingId, kind: "canvass" })}`,
    );
    expect(out.status, `${where}: ${out.body.slice(0, 300)}`).toBe(200);
    const reply = JSON.parse(out.body) as { kind?: string; packet?: unknown };
    expect(reply.kind, `${where}: an outing by the dead`).toBeUndefined();
    expect(reply.packet, where).toBeTruthy();
    const doors = (
      coreAPI(core)
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .query("byCandidate", [me]) as unknown as CauseRow[]
    ).filter((row) => row.act === "door");
    expect(doors, where).toEqual([]);
    process.stdout.write(`${where}: died in the night, no doors\n`);
    return;
  }
  throw new Error(`No drawn place had the case:\n${passed.join("\n")}`);
}, 900_000);

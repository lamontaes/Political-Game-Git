// @vitest-environment node
/**
 * What the player does in their own campaign is written down as they do it:
 * one entry for each outing and one for each person's answer, private, on the
 * day it happened, and the campaign's log reads those entries, each once.
 * Pressed as the campaign page presses them, in places drawn from all 56; set
 * GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  campaignAct,
  campaignDay,
  campaignView,
} from "../../../src/bench/campaign";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import type { FilingRow } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const KINDS = ["day.outing", "day.answer"];

type LogRow = {
  id: string;
  date: string;
  act: string;
  facts: Record<string, string>;
};

/** Two evenings of calls, doors, volunteer asks, own money and an ad; undefined where the town can't show the case. */
function campaignIn(draw: number): { where: string; why: string } | true {
  const place = drawPlace(`${seed}:${draw}`, "campaign-written-down");
  const where = `${place.name} (${place.key}), GOLDEN_PATH_SEED=${seed}, place seed ${place.seed}`;
  let core: CoreState;
  try {
    ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    }));
  } catch (error) {
    if (!(error instanceof NoPlayerHereError)) throw error;
    return { where, why: "no player can live here" };
  }
  const api = coreAPI(core);
  const me = core.playerId!;
  const race = (
    localRaces(core) as unknown as {
      races: { contestId: string; mayAnnounce: boolean }[];
    }
  ).races.find((row) => row.mayAnnounce);
  if (!race) return { where, why: "no race to announce for" };
  const made = announceForOffice(core, me, race.contestId);
  const filingId = (made as { filing: FilingRow }).filing.id;
  const log = () =>
    (
      campaignView(core, me).campaigns.find(
        (row) => row.filing.id === filingId,
      ) as unknown as { log: LogRow[] }
    ).log;
  const kept = () =>
    [...core.durableLog.values()].filter((row) => KINDS.includes(row.kind));
  expect(log(), where).toEqual([]);

  const day = core.date;
  const calls = campaignDay(core, me, { filingId, kind: "raise-money" });
  const noes = calls.calls.filter((call) => call.givenMinor === 0);
  if (calls.calls.length < 2 || noes.length < 1)
    return { where, why: `${calls.calls.length} calls, ${noes.length} noes` };
  // Each call, in the order it was made, with what they said.
  const written = log();
  expect(
    written.map((row) => row.act),
    where,
  ).toEqual(["calls", ...calls.calls.map(() => "answer")]);
  expect(
    written
      .slice(1)
      .map(({ facts }) => [
        facts.personId,
        facts.answer,
        Number(facts.givenMinor ?? 0),
        facts.why,
      ]),
    where,
  ).toEqual(
    calls.calls.map((call) => [
      call.personId,
      call.givenMinor > 0 ? "yes" : "no",
      call.givenMinor,
      call.why,
    ]),
  );
  // Each answer names only the two of them, and nobody else is told.
  for (const row of kept()) {
    expect(row.publicRecord ?? false, `${where}: ${row.id}`).toBe(false);
    expect(row.news ?? false, `${where}: ${row.id}`).toBe(false);
    expect(row.personIds, `${where}: ${row.id}`).toEqual(
      row.kind === "day.answer" ? [me, row.facts!.personId] : [me],
    );
  }

  const doors = campaignDay(core, me, { filingId, kind: "canvass" });
  const asked = campaignAct(core, me, { filingId, kind: "volunteer" }) as {
    answers: { personId: string; yes: boolean }[];
  };
  campaignAct(core, me, { filingId, kind: "contribute", amountMinor: 50_000 });
  const ad = campaignAct(core, me, {
    filingId,
    kind: "ad",
    amountMinor: 40_000,
  }) as { spentMinor: number; reached: number };
  const first = log();
  const outing = (act: string) => first.filter((row) => row.act === act);
  expect(
    outing("doors").map((row) => Number(row.facts.doors)),
    where,
  ).toEqual([doors.doorsKnocked]);
  expect(
    outing("answer")
      .filter((row) => row.facts.ask === "volunteer")
      .map((row) => [row.facts.personId, row.facts.answer === "yes"]),
    where,
  ).toEqual(asked.answers.map((row) => [row.personId, row.yes]));
  expect(
    outing("ad").map((row) => [
      Number(row.facts.spentMinor),
      Number(row.facts.reached),
    ]),
    where,
  ).toEqual(ad.spentMinor > 0 ? [[ad.spentMinor, ad.reached]] : []);
  // No second line for the same doors, calls or ad from what voters thought of them.
  expect(
    first.filter((row) =>
      ["door", "donation-ask", "event", "town-hall"].includes(row.act),
    ),
    where,
  ).toEqual([]);
  expect(new Set(first.map((row) => row.date)), where).toEqual(new Set([day]));

  // Somebody who already said yes isn't asked again, so isn't written again.
  const yes = asked.answers.filter((row) => row.yes).map((row) => row.personId);
  campaignAct(core, me, { filingId, kind: "volunteer" });
  const again = log().slice(first.length);
  expect(
    again.filter((row) => yes.includes(row.facts.personId ?? "")),
    where,
  ).toEqual([]);

  // Two weeks on, other candidates have had their days: every entry is still
  // the player's own, and today's come first.
  const before = kept().length;
  advanceCore(core, addDays(makeIsoDate(day), 14));
  expect(kept().length, `${where}: written by someone else's days`).toBe(
    before,
  );
  campaignDay(core, me, { filingId, kind: "canvass" });
  expect(log()[0], where).toMatchObject({ act: "doors", date: core.date });

  // Carrying on as somebody else, with years gone by, loses none of them.
  const all = kept().map((row) => row.id);
  core.playerId = [...core.people.values()].find(
    (row) => row.alive && row.id !== me,
  )!.id;
  core.focusPersonIds.clear();
  advanceCore(core, addDays(makeIsoDate(core.date), 400));
  expect(
    kept().map((row) => row.id),
    `${where}: cleared`,
  ).toEqual(all);
  process.stdout.write(
    `${where}: ${calls.calls.length} calls, ${noes.length} noes, ${doors.doorsKnocked} doors, ${asked.answers.length} asked to volunteer (${yes.length} yes), ad $${ad.spentMinor / 100}; ${all.length} entries kept\n`,
  );
  return true;
}

it("each thing the player does in their campaign is written down once, and the log reads it", () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const told = campaignIn(draw);
      if (told === true) {
        process.stdout.write(`passed over: ${passed.join(" | ") || "none"}\n`);
        return;
      }
      passed.push(`${told.where}: ${told.why}`);
    }
    throw new Error(`No drawn place had the case:\n${passed.join("\n")}`);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

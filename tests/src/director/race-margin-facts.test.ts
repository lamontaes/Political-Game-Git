import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { resultOf } from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const ATTEMPTS = 12;

function playPlace(attempt: number) {
  const place = drawPlace(seed, `race-margin-facts:${attempt}`);
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const elections = api.moduleState(ELECTIONS_MODULE_ID);
  const contests = () =>
    elections.table("contests").rows() as unknown as ContestRow[];
  const nextDay = () =>
    contests()
      .map((row) => row.electionDate)
      .filter((date) => date > core.date)
      .sort()[0];
  let day: string | undefined;
  let filings: FilingRow[] = [];
  for (let guard = 0; guard < 8; guard += 1) {
    day = nextDay();
    if (!day) break;
    advanceCore(core, addDays(makeIsoDate(day), -1));
    const ids = new Set(
      contests()
        .filter((row) => row.electionDate === day)
        .map((row) => row.id),
    );
    filings = (
      elections.table("filings").rows() as unknown as FilingRow[]
    ).filter((row) => ids.has(row.contestId) && core.people.has(row.personId));
    if (filings.length) break;
    advanceCore(core, day);
  }
  if (!day || !filings.length)
    return { where, rows: [], note: "no candidates" };
  for (const filing of filings) director.watch(core, filing.personId);
  advanceCore(core, addDays(makeIsoDate(day), 3));

  const rows: {
    text: string;
    wins: boolean;
    counted: boolean;
  }[] = [];
  for (const filing of filings) {
    const result = resultOf(api, filing.contestId);
    if (!result?.winnerId) continue;
    const book = director.ledger.people.get(filing.personId)!;
    const entry = book.schedule.find((row) =>
      row.momentId.includes(`election-result:${filing.contestId}`),
    );
    const wins = result.winnerId === filing.personId;
    const typeKey = wins ? "race-won" : "race-lost";
    if (!entry?.bindings.some((row) => row.typeKey === typeKey)) continue;
    const resultId = `election-result:${filing.contestId}`;
    expect(book.momentsById.get(entry.momentId)?.causeId).toBe(resultId);
    // The count by which it was decided, from the record's own totals. A
    // winner's lead is over the first who missed the cut (the record's
    // `outIds`: in a race for several seats, the other winners were seated
    // too); a loser's gap is behind the first finisher.
    const record = core.durableLog.get(resultId)?.facts;
    const totals = JSON.parse(String(record?.totals ?? "{}")) as Record<
      string,
      number
    >;
    const out = JSON.parse(String(record?.outIds ?? "[]")) as string[];
    const own = totals[filing.personId] ?? 0;
    const gap = wins
      ? out.length
        ? own - Math.max(...out.map((id) => totals[id] ?? 0))
        : 0
      : Math.max(0, ...Object.values(totals)) - own;
    const counted = gap > 0 && Object.keys(totals).length > 1;
    rows.push({
      wins,
      counted,
      text: `${wins ? "won" : "lost"} ${resultId} by ${gap}`,
    });
  }
  return { where, rows, note: "" };
}

it(`the won and lost scenes are linked to their counted result, seed ${seed}`, () => {
  setBookkeeping(false);
  const seen: string[] = [];
  const passedOver: string[] = [];
  let won = 0;
  let lost = 0;
  for (let attempt = 0; attempt < ATTEMPTS && (!won || !lost); attempt += 1) {
    const played = playPlace(attempt);
    const counted = played.rows.filter((row) => row.counted);
    if (!counted.length) {
      passedOver.push(
        `${played.where} (${played.note || "no race with a count"})`,
      );
      continue;
    }
    won += counted.filter((row) => row.wins).length;
    lost += counted.filter((row) => !row.wins).length;
    seen.push(
      `${played.where}: ${played.rows.map((row) => row.text).join("; ")}`,
    );
  }
  console.log(
    `MARGIN passed over: ${passedOver.join("; ") || "none"}\n${seen.join("\n")}`,
  );
  expect(won, "a win with a count").toBeGreaterThan(0);
  expect(lost, "a loss with a count").toBeGreaterThan(0);
}, 2_400_000);

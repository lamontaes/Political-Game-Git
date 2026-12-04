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
import { votesSaid } from "../../../src/english/count-words";
import { DEFAULT_DIRECTOR_DATA } from "../../../src/director/ledger";
import { purposeScene } from "../../../src/director/purpose-scene";
import type { SceneTalkLine, TreeNode } from "../../../src/director/scene-talk";
import sceneBank from "../../../data/english/parts/scene-talk.json" with { type: "json" };
import type { BankPart } from "../../../src/english/scene-talk-words";

// The pieces that need the count to be said, and every closing line a scene
// can reach through its branches.
const NEEDS_MARGIN = new Set(
  (sceneBank as unknown as { parts: BankPart[] }).parts
    .filter((part) =>
      part.uses.some((use) => use.requiresFacts?.includes("margin")),
    )
    .map((part) => part.key),
);
function closingLines(node: TreeNode, into: SceneTalkLine[] = []) {
  for (const line of node.lines) if (line.step === "close") into.push(line);
  for (const reply of node.replies) {
    if (reply.line.step === "close") into.push(reply.line);
    if (reply.next) closingLines(reply.next, into);
  }
  for (const branch of node.branches ?? []) closingLines(branch.node, into);
  return into;
}

// The concession and the victory know how the race was decided (R16, Dec 4).
// The night's scene for a candidate carries the count by which the race was
// won or lost (`margin`, the key election night and the family's loss already
// use) and one fact for how wide it was (`margin-close`, `margin-middle`,
// `margin-wide` or `margin-alone`), both read from the result record's totals,
// so a line says a race was close only when it was. The test draws places
// until it has seen a win and a loss with a count, plays each place's next
// election day with its candidates watched, composes each candidate's won or
// lost scene, and checks the facts against the record. It names every place
// it passed over.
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
    closing: string[];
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
    // Staged on this race's own result, and worded: the others are a night
    // taken into another race's sitting, or a scene with no lines.
    if (!entry?.bindings.some((row) => row.typeKey === typeKey)) continue;
    const resultId = `election-result:${filing.contestId}`;
    const scene = purposeScene(core, director, filing.personId, entry, {
      typeKey,
    });
    if (scene?.kind !== "composed") continue;
    const facts = new Map(scene.scene.facts.map((f) => [f.key, f]));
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
    // One fact for how wide it was, from the person's own gap over the votes
    // cast: the value is read from the totals here, not from the function
    // under test.
    const { journalRaceCloseMargin, journalRaceWideMargin } =
      DEFAULT_DIRECTOR_DATA.parameters;
    const cast = Object.values(totals).reduce((sum, votes) => sum + votes, 0);
    const alone =
      Object.keys(totals).length === 1 || (wins && out.length === 0);
    const share = cast > 0 ? gap / cast : 0;
    const width = alone
      ? "alone"
      : share <= journalRaceCloseMargin!.value
        ? "close"
        : share >= journalRaceWideMargin!.value
          ? "wide"
          : "middle";
    const widths = [...facts.keys()].filter((key) => key.startsWith("margin-"));
    expect(
      widths,
      `${resultId}: one width fact for ${filing.personId}`,
    ).toEqual([`margin-${width}`]);
    const who = `${resultId} (${wins ? "won" : "lost"}, ${own} of ${JSON.stringify(totals)})`;
    const counted = gap > 0 && Object.keys(totals).length > 1;
    if (counted) {
      expect(facts.get("margin")?.text, `${who}: the count`).toBe(
        votesSaid(gap),
      );
      expect(facts.get("margin")?.recordIds).toContain(resultId);
    } else {
      expect(facts.has("margin"), `${who}: no count without a gap`).toBe(false);
    }
    const closing = [
      ...closingLines(scene.scene.talk.tree),
      ...(scene.scene.talk.close ? [scene.scene.talk.close] : []),
    ]
      .filter((line) => line.parts.some((key) => NEEDS_MARGIN.has(key)))
      .map((line) => line.text);
    rows.push({
      wins,
      counted,
      closing,
      text: `${wins ? "won" : "lost"} ${resultId} by ${gap}: ${widths[0]}, margin ${facts.get("margin")?.text ?? "none"}`,
    });
  }
  return { where, rows, note: "" };
}

it(`the won and lost scenes carry the race's margin from its result, seed ${seed}`, () => {
  setBookkeeping(false);
  const seen: string[] = [];
  const passedOver: string[] = [];
  let won = 0;
  let lost = 0;
  let wonWithLine = 0;
  let lostWithLine = 0;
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
    wonWithLine += counted.filter(
      (row) => row.wins && row.closing.length,
    ).length;
    lostWithLine += counted.filter(
      (row) => !row.wins && row.closing.length,
    ).length;
    seen.push(
      `${played.where}: ${played.rows.map((row) => row.text).join("; ")}`,
    );
  }
  console.log(
    `MARGIN passed over: ${passedOver.join("; ") || "none"}\n${seen.join("\n")}`,
  );
  expect(won, "a win with a count").toBeGreaterThan(0);
  expect(lost, "a loss with a count").toBeGreaterThan(0);
  // The lines that wait on the count are offered: a counted win and a counted
  // loss each reach a closing line that says it.
  expect(
    wonWithLine,
    "a counted win that reaches its margin line",
  ).toBeGreaterThan(0);
  expect(
    lostWithLine,
    "a counted loss that reaches its margin line",
  ).toBeGreaterThan(0);
}, 2_400_000);

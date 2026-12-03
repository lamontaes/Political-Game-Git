/**
 * The President's address is one record and one printed story (Dec 1 wave,
 * Reader R1b; the owner, Oct 28: "It's just different ways of displaying the
 * same information"). The federal engine writes `joint-address:<date>`, the
 * story director's telling is written on it, and a paper prints the address
 * once. Places are drawn from all 56 and played to the calendar's address and
 * the days after it; the place and seed are named, and a place whose paper
 * does not print it in the days played is passed over and named. Seed from
 * GOLDEN_PATH_SEED (random when unset).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { jointAddress } from "../../../src/core2/office-day-federal-calendar";
import { coreAPI } from "../../../src/core2/state";
import { ADDRESS_FACT } from "../../../src/director/opening-facts";
import { wordPrintedStory } from "../../../src/bench/archive-words";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

interface Row {
  id: string;
  kind: string;
  date: string;
  facts: Record<string, unknown>;
}
const ADDRESS_KINDS: ReadonlySet<string> = new Set([
  "president.address",
  "joint-address",
]);

it("records the President's address once and prints it once per paper", () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  let checked = 0;
  for (let k = 0; k < DRAWS && checked < 2; k += 1) {
    const place = drawPlace(`${seed}:${k}`, "address-one-record");
    const where = `${place.name} (${place.key}), seed ${seed}:${k}`;
    const { core, playerId, director } = buildBenchWorld(
      place.seed,
      gameStartDate(),
      {
        twoLevel: true,
        placeKey: place.key,
      },
    );
    const day = jointAddress(Number(core.date.slice(0, 4))).date;
    if (day <= core.date) {
      passedOver.push(`${where}: the game opens after ${day}`);
      continue;
    }
    advanceCore(core, day as never);
    // The address plays at home as the director's scene, caused by that one
    // record, on the day it is given.
    new BenchPlayer(core, director).select(playerId);
    const book = director.ledger.people.get(playerId)!;
    const scene = book.schedule.find(
      (row) =>
        row.bindings.some((binding) => binding.typeKey === "address") &&
        book.momentsById.get(row.momentId)?.causeId === `joint-address:${day}`,
    );
    if (!scene) passedOver.push(`${where}: no address scene staged on ${day}`);
    advanceCore(core, addDays(makeIsoDate(day), 10));
    const api = coreAPI(core);
    // One record for the day: the federal engine's, never the director's own.
    const records = [...core.eventIds].filter((id) => {
      const [kind, date] = [
        id.slice(0, id.indexOf(":")),
        id.slice(id.indexOf(":") + 1),
      ];
      return ADDRESS_KINDS.has(kind) && date === day;
    });
    expect(records, `${where}: the address records of ${day}`).toEqual([
      `joint-address:${day}`,
    ]);
    // What was said and who watched are on that one record.
    const event = core.durableLog.get(`joint-address:${day}`)!;
    expect(
      event.facts?.[ADDRESS_FACT.said],
      `${where}: it says what was said`,
    ).toBeTruthy();
    expect(event.witnessIds, `${where}: the player watched`).toContain(
      playerId,
    );
    // The paper prints it once.
    const wire = (
      api.moduleState("core2-press-v1").table("wire").rows() as unknown as Row[]
    ).filter((w) => ADDRESS_KINDS.has(w.kind) && w.date === day);
    expect(
      wire.map((w) => w.id),
      `${where}: the wire's items for the address`,
    ).toEqual([`joint-address:${day}`]);
    const printed = (
      api.moduleState("news").table("stories").rows() as unknown as Row[]
    ).filter(
      (s) =>
        s.kind === "press.printed" &&
        String(s.facts.sourceRecordId) === `joint-address:${day}`,
    );
    if (!printed.length) {
      passedOver.push(
        `${where}: no paper printed the address by ${addDays(makeIsoDate(day), 10)}`,
      );
      continue;
    }
    const perOutlet = new Map<string, number>();
    for (const s of printed) {
      const outlet = /^printed:(.+?)(?::national)?:joint-address:/.exec(
        s.id,
      )?.[1];
      expect(outlet, `${where}: the outlet of ${s.id}`).toBeTruthy();
      perOutlet.set(outlet!, (perOutlet.get(outlet!) ?? 0) + 1);
    }
    expect(
      [...perOutlet].filter(([, n]) => n > 1),
      `${where}: papers that printed the address more than once`,
    ).toEqual([]);
    if (!scene) continue;
    // The one record is told as the address: its story carries a line the
    // President said, not only the stand the engine's statements took.
    const said = (wordPrintedStory(core, printed[0]!)?.paragraphs ?? []).join(
      " ",
    );
    expect(said, `${where}: the story of the address quotes a line`).toMatch(
      /["“]/,
    );
    checked += 1;
    process.stdout.write(
      `ADDRESS ONE RECORD ${where}: joint-address:${day}, printed ${printed.length} time(s)\n`,
    );
  }
  process.stdout.write(
    `ADDRESS ONE RECORD passed over: ${passedOver.join("; ") || "none"}\n`,
  );
  expect(
    checked,
    `a place whose paper printed the address in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toBeGreaterThan(0);
}, 1_800_000);

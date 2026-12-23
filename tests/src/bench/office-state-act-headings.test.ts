// @vitest-environment node
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  bodyOf,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import { leaveHoldsToCharacter, officeView } from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { actionNames } from "../../../src/bench/words";
import { actHeading, actValue } from "../../../src/bench/ui/office-screen.mjs";

// "What you have done" on Your office put a date and no name on a state officeholder's floor
// sessions, committee meetings and district-office days (Offices' O1, Excelsior, MN): the heading
// is the act's name from the English bank (`ctx.controls.actions`), and the bank has none for these
// kinds. Each state kind of the day now has its phrase in controls.json (`officeStops.stateActs`).
// Places are drawn on a seed nobody chose; STATE_ACT_SEED replays a run.
const seed = process.env.STATE_ACT_SEED ?? randomBytes(10).toString("hex");
const stateActs = controls.officeStops.stateActs as Record<string, string>;
const actions = actionNames();
const words = controls.officeStops;

/** The short keys a state act's detail can hold, read from the engine function that makes them. */
function stateActKeys(): string[] {
  const source = readFileSync("src/core2/office-day-state.ts", "utf8");
  const body =
    /function stateActDetail\([^)]*\): string \{([\s\S]*?)\n\}\n/.exec(
      source,
    )?.[1] ?? "";
  const keys = body
    .replace(/case "[a-z-]+":/g, "")
    .matchAll(/"([a-z-]+(?::[a-z]+)?)"/g);
  return [...new Set([...keys].map((m) => m[1]!))];
}

/** The kinds of a state officeholder's day, read from the type that names them in the engine's file. */
function stateEntryKinds(): string[] {
  const source = readFileSync("src/core2/office-day-state.ts", "utf8");
  const union = /export type StateEntryKind =([^;]+);/.exec(source)?.[1] ?? "";
  return [...union.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!);
}

describe("a state officeholder's acts have headings", () => {
  it("every kind of a state officeholder's day reads as words", () => {
    const kinds = stateEntryKinds();
    expect(kinds.length).toBeGreaterThanOrEqual(11);
    for (const kind of kinds) {
      const heading = actHeading(kind, actions, stateActs);
      expect(heading, kind).toMatch(/^[A-Z][a-z]+ [A-Za-z ]+$/);
      expect(heading, kind).not.toBe(kind);
    }
    expect(Object.keys(stateActs).sort()).toEqual([...kinds].sort());
  });

  it("every key a state act's detail holds reads as words, never the key", () => {
    const keys = stateActKeys();
    expect(keys.length).toBeGreaterThanOrEqual(13);
    for (const key of keys) {
      const said = actValue({ kind: "committee", detail: key }, words);
      expect(said, key).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
      expect(said, key).not.toContain(":");
    }
    expect(Object.keys(words.stateActDetail).sort()).toEqual([...keys].sort());
  });

  it("a vote keeps its own words", () => {
    expect(actValue({ kind: "vote", detail: "yes" }, words)).toBe("Yes");
  });

  it("an act the bank names keeps the bank's name", () => {
    expect(actHeading("vote", actions, stateActs)).toBe(actions["vote"]);
    expect(actHeading("vote", actions, stateActs)).toBe("Cast your vote");
  });

  it("an act with no name reads no name, never its kind", () => {
    expect(actHeading("not-an-act", actions, stateActs)).toBe("");
  });
});

describe("a state legislator's acts at places drawn from all 56", () => {
  it("reads every act it keeps as words, floor, committee and district office among them", () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    const tested: string[] = [];
    for (let draw = 0; draw < 8 && tested.length < 3; draw += 1) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "office-state-act-headings",
      );
      const w = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(w.core);
      const seat = townSeats(api).find(
        (r) =>
          r.office.level === "state" &&
          bodyOf(api, r.office.id) &&
          members(api, r.office.id).length >= 3 &&
          members(api, r.office.id).every((t) => t.personId),
      );
      if (!seat) {
        passedOver.push(`${place.name}: no state body of named members`);
        continue;
      }
      const id = memberKey(members(api, seat.office.id)[1]!);
      fillInPerson(w.core, id);
      const player = new BenchPlayer(w.core, w.director);
      player.select(id);
      let result: ReturnType<typeof player.advance> = player.advance("week");
      for (let g = 0, weeks = 1; weeks < 12 && g < 5000; g++) {
        if (player.pollingPlace) {
          // The morning runs on once the polls are left, and a duty can open in it: play from what is held now.
          player.leavePolls();
          result = { ...result, packet: player.packet! };
        }
        if (result.packet.kind === "complete") {
          result = player.advance("week");
          weeks++;
          continue;
        }
        leaveHoldsToCharacter(w.core, result.packet.controlledPersonId);
        result = {
          ...result,
          ...player.resume({ kind: "stop", pauseId: result.packet.pauseId }),
        };
      }
      const rows = officeView(w.core, id).acts as Array<{
        kind: string;
        detail: string;
        line?: string;
      }>;
      // A duty let go by is a line of its own on the screen; every other row is an act with a name.
      for (const row of rows.filter((r) => r.line !== undefined))
        expect(row.line, `${place.name} (${place.seed})`).toMatch(
          /^[A-Z][^{}]+$/,
        );
      const acts = rows.filter((r) => r.line === undefined);
      const kinds = new Set(acts.map((a) => a.kind));
      const wanted = ["floor-session", "committee", "district-office"];
      if (!wanted.every((k) => kinds.has(k))) {
        passedOver.push(
          `${place.name}: acts ${[...kinds].join(", ") || "none"} in 12 weeks`,
        );
        continue;
      }
      for (const kind of kinds) {
        const heading = actHeading(kind, actions, stateActs);
        const note = `${place.name} (${place.seed}): ${kind}`;
        expect(heading, note).not.toBe("");
        expect(heading, note).not.toBe(kind);
        expect(heading, note).not.toMatch(/[{}]|undefined/);
      }
      for (const act of acts) {
        if (!stateActs[act.kind]) continue;
        const said = actValue(act, words);
        const note = `${place.name} (${place.seed}): ${act.kind} ${act.detail}`;
        expect(said, note).not.toBe("");
        expect(said, note).not.toMatch(/[:{}]|undefined/);
      }
      tested.push(`${place.name} (${place.seed})`);
    }
    expect(
      tested.length,
      `fewer than three drawn places gave all three kinds; passed over: ${passedOver.join("; ")}`,
    ).toBe(3);
    process.stdout.write(
      `state act headings: ${tested.join("; ")}; passed over: ${passedOver.join("; ") || "none"}\n`,
    );
  }, 900_000);
});

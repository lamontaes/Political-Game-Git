// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import { leaveHoldsToCharacter, officeView } from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { actRow, meetRowWords } from "../../../src/bench/ui/office-screen.mjs";

// "What you have done" on Your office read "1 hours" and named nobody for a
// department-head meeting (pool item office-acts-row-says-1-hours). The engine
// now keeps the hours as a number, the view adds the head's name from the
// record, and the screen words the row from controls.json.
const meet = controls.officeStops.meet;
// Places are drawn on a seed nobody chose; OFFICE_MEETING_SEED replays a run.
const seed = process.env.OFFICE_MEETING_SEED ?? randomBytes(10).toString("hex");

describe("a department-head meeting row's words", () => {
  const row = (detail: string, withName: string) =>
    meetRowWords(meet, { detail, withName });

  it("says an hour, half an hour and a count of hours, by count", () => {
    expect(row("1", "Dana Ortiz")).toBe("An hour with Dana Ortiz");
    expect(row("0.5", "Dana Ortiz")).toBe("Half an hour with Dana Ortiz");
    expect(row("2", "Dana Ortiz")).toBe("2 hours with Dana Ortiz");
    expect(row("2.5", "Dana Ortiz")).toBe("2.5 hours with Dana Ortiz");
  });

  it("says a department head when the record holds no name", () => {
    expect(row("1", "")).toBe("An hour with a department head");
    expect(row("3", "")).toBe("3 hours with a department head");
  });
});

describe("a department-head meeting at a place drawn from all 56", () => {
  it("keeps its hours as a number and names the head from the record", () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    let tested = "";
    const kindsRead = new Set<string>();
    for (let draw = 0; draw < 6 && !tested; draw += 1) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "office-meeting-row",
      );
      const w = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(w.core);
      const seat = townSeats(api).find(
        (r) =>
          r.office.kind === "mayor" &&
          r.holder?.personId &&
          w.core.people.has(r.holder.personId),
      );
      if (!seat) {
        passedOver.push(`${place.name}: no mayor held by a person`);
        continue;
      }
      const mayor = seat.holder!.personId!;
      const player = new BenchPlayer(w.core, w.director);
      player.select(mayor);
      let result: ReturnType<typeof player.advance> = player.advance("week");
      for (let g = 0, weeks = 1; weeks < 20 && g < 5000; g++) {
        if (player.pollingPlace) player.leavePolls();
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
      // Every other act of the mayor's reads in words or not at all, the yearly
      // address among them (Story's first play, point 55).
      for (const act of officeView(w.core, mayor).acts) {
        if (act.kind === "meet-department-head") continue;
        const row = actRow(act, controls.officeStops);
        const note = `${place.name} (${place.seed}): ${act.kind} "${act.detail}" reads "${row}"`;
        kindsRead.add(act.kind);
        expect(row, note).toMatch(/^([A-Z][a-z]+( [a-z]+)*( · )?)*$/);
      }
      const meetings = officeView(w.core, mayor).acts.filter(
        (a) => a.kind === "meet-department-head",
      ) as Array<{ detail: string; recordId: string; withName: string }>;
      if (!meetings.length) {
        passedOver.push(
          `${place.name}: no department-head meeting in 20 weeks`,
        );
        continue;
      }
      for (const a of meetings) {
        const note = `${place.name} (${place.seed}): ${JSON.stringify(a)}`;
        expect(a.detail, note).toMatch(/^\d+(\.\d+)?$/);
        const head = w.core.people.get(a.recordId);
        if (head) {
          expect(a.withName, note).toBe(`${head.givenName} ${head.familyName}`);
        }
        const said = meetRowWords(meet, a);
        expect(said, note).not.toMatch(/[{}]|undefined|1 hours/);
        expect(said, note).toMatch(/hour/);
        if (a.withName) expect(said, note).toContain(a.withName);
      }
      tested = place.name;
    }
    expect(
      tested,
      `no drawn place gave a meeting; passed over: ${passedOver.join("; ")}`,
    ).not.toBe("");
    process.stdout.write(
      `office meeting row: ${tested} (seed ${seed}); acts read: ${[...kindsRead].sort().join(", ")}; passed over: ${passedOver.join("; ") || "none"}\n`,
    );
  }, 600_000);
});

// @vitest-environment node
import { randomBytes } from "node:crypto";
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
import { officeView } from "../../../src/bench/office";
import { buildBenchWorld } from "../../../src/bench/world";

// "Your office" offers a MEETINGS switch beside FLOOR VOTES. A state legislator's chamber sits on its
// session calendar, not at meetings (the local meetings engine skips a state or federal body), so
// the switch stops nothing for a State Representative, and its kinds also set the other row's
// `own-bill-vote`, which read FLOOR VOTES as Off with it (overnight row 54, Screens' S13). The switch
// now shows only for a seat in a body that meets through the local meetings engine.
// Places are drawn on a seed nobody chose; SWITCH_SEED replays a run.
const seed = process.env.SWITCH_SEED ?? randomBytes(10).toString("hex");

describe("the MEETINGS switch shows only where the seat's body meets", () => {
  it("a state representative has no MEETINGS switch, a council member keeps it", () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    const tested: string[] = [];
    for (let draw = 0; draw < 10 && tested.length < 3; draw += 1) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "office-switches-by-seat",
      );
      const w = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(w.core);
      const named = (r: ReturnType<typeof townSeats>[number]) =>
        bodyOf(api, r.office.id) !== undefined &&
        members(api, r.office.id).length >= 3 &&
        members(api, r.office.id).every((t) => t.personId);
      const state = townSeats(api).find(
        // A seat in the legislature: a state's other boards (Georgia's public service commission) meet, and have no floor.
        (r) => r.office.kind.startsWith("legislature-") && named(r),
      );
      const city = townSeats(api).find(
        (r) => r.office.level === "city" && named(r),
      );
      if (!state || !city) {
        passedOver.push(
          `${place.name}: ${state ? "no city body" : "no state body"} of named members`,
        );
        continue;
      }
      const keysOf = (officeId: string) => {
        const id = memberKey(members(api, officeId)[1]!);
        fillInPerson(w.core, id);
        return officeView(w.core, id).stops.map((s: { key: string }) => s.key);
      };
      const note = `${place.name} (${place.seed})`;
      expect(keysOf(state.office.id), `${note}: state representative`).toEqual([
        "floor",
        "cases",
        "hearing",
        "committee",
        "caucus",
        "colleagues",
      ]);
      expect(keysOf(city.office.id), `${note}: council member`).toContain(
        "meetings",
      );
      tested.push(note);
    }
    expect(
      tested.length,
      `fewer than three drawn places gave a state and a city body; passed over: ${passedOver.join("; ")}`,
    ).toBe(3);
    process.stdout.write(
      `switches by seat: ${tested.join("; ")}; passed over: ${passedOver.join("; ") || "none"}\n`,
    );
  }, 900_000);
});

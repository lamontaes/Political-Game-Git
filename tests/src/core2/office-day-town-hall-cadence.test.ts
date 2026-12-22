import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  officeHost,
  officeActsOf,
} from "../../../src/core2/modules/office-day";
import {
  OFFICES_MODULE_ID,
  townSeats,
  type TermRow,
} from "../../../src/core2/modules/offices";
import {
  officeActHandlers,
  townHallDue,
} from "../../../src/core2/office-day-acts";
import {
  holdTownHall,
  MEETINGS_MODULE_ID,
} from "../../../src/core2/modules/meetings";
import { coreAPI } from "../../../src/core2/state";

// A named place on a fixed draw (skill pinned-tests), never red by draw.
const PLACES = ["town-hall-pin:0", "town-hall-pin:1"];

/** The world at a pinned draw, and the official there whose next town hall comes due soonest, so few days are played. */
function officialAt(at: string) {
  // As the shipped game runs, without the debug tracing: each wait is months of play.
  setBookkeeping(false);
  const place = drawPlace(at, "town-hall-cadence");
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const members = townSeats(api).flatMap(({ office, seat }) => {
    if (!["council", "mayor"].includes(office.kind)) return [];
    const [term] = api
      .moduleState(OFFICES_MODULE_ID)
      .table("terms")
      .query("bySeatStatus", [seat.id, "serving"]) as unknown as TermRow[];
    return term?.personId ? [term.personId] : [];
  });
  const lastOf = (id: string) => officeHost.lastGiven(api, id, "town-hall");
  const [member] = members.sort((x, y) =>
    (lastOf(x) ?? "").localeCompare(lastOf(y) ?? ""),
  );
  if (!member) throw new Error(`${place.name}: no council or mayor seat held`);
  return {
    core,
    api,
    member,
    where: `${place.name}; seed ${place.seed}`,
    interval: api.parameter("townHallIntervalDays"),
    last: () => lastOf(member),
    offered: () => (townHallDue(api, officeHost, member) ? 1 : 0),
    later: (days: number) => {
      const day = new Date(`${core.date}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() + days);
      return day.toISOString().slice(0, 10);
    },
  };
}

// The two waits are two cases, each on its own world: one after the other they are half a year of play.
describe("a town hall is held on a cadence", () => {
  it.each(PLACES)(
    "comes due once the interval has passed since the last one before day one, one a day (%s)",
    (at) => {
      const { core, api, member, where, interval, last, offered, later } =
        officialAt(at);
      // A world opens with the last town hall some days back (day one in
      // motion), so the next one comes due once the interval since it has
      // passed; a holder with none behind them is due at once.
      const opening = last();
      if (opening) {
        const ago = Math.round(
          (Date.parse(`${core.date}T00:00:00Z`) -
            Date.parse(`${opening}T00:00:00Z`)) /
            86_400_000,
        );
        expect(
          ago,
          "the opening's last town hall is inside the interval",
        ).toBeLessThan(interval);
        if (offered())
          throw new Error(`due on day one with one ${ago} days back`);
        advanceCore(core, later(Math.ceil(interval) - ago));
      }
      expect(offered(), where).toBeGreaterThan(0);
      // One a day: a town hall they already hosted today (an incumbent's
      // forum for their race is one) keeps the office's town hall off the
      // day, and the act, if it comes up anyway, holds no second one.
      const hall = holdTownHall(api, { hostId: member });
      expect(offered(), "hosted one today").toBe(0);
      officeActHandlers(officeHost)["town-hall"](api, member);
      expect(last(), "the act held none").toBe(opening);
      expect(
        api.moduleState(MEETINGS_MODULE_ID).table("townHalls").get(hall.id),
        "today's town hall stands",
      ).toEqual(hall);
    },
    120_000,
  );

  it.each(PLACES)(
    "is offered again only once the interval has passed since the one they held (%s)",
    (at) => {
      const { core, api, member, interval, offered, later } = officialAt(at);
      officeHost.keep(api, {
        personId: member,
        kind: "town-hall",
        how: "own-choice",
        recordId: "fixture-hall",
        position: null,
        detail: "fixture",
      });
      expect(offered(), "just held one").toBe(0);
      advanceCore(core, later(Math.floor(interval) - 1));
      expect(offered(), "a day short of the interval").toBe(0);
      advanceCore(core, later(1));
      expect(offered(), "the interval has passed").toBeGreaterThan(0);
      expect(
        officeActsOf(api, member).filter(
          (row) => row.kind === "town-hall" && row.detail !== "before-start",
        ),
      ).toHaveLength(1);
    },
    120_000,
  );
});

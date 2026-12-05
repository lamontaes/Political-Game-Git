import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { bodyOf, members } from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { officeSaid } from "../../../src/director/cause-facts";
import { composeJournal } from "../../../src/director/journal";

// A sitting a seated player passed by is told in the Journal, naming the body
// (words SB6). The record is the sitting's own `public-meeting` event: the
// body's office id and `playerPresent`. The Journal reads the office id into
// the body's name (the `officeName` fact format), tells a sitting the player
// missed, and says nothing of one they attended or of one in a body they do
// not sit on. This hand-made record proves the reading; the played route
// (a seated player passing sittings, drawn places and seeds) is in the pull
// request body.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const MISSED = /\bnothing to take up\b/;

it(`a sitting the player passed by is told, naming the body; one attended is not, seed ${seed}`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const place = drawPlace(seed, `journal-sitting-passed:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core, director } = world;
    const api = coreAPI(core);
    const body = [
      ...new Set(
        townSeats(api)
          .filter(
            (s) =>
              ["city", "township", "county"].includes(s.office.level) &&
              bodyOf(api, s.office.id),
          )
          .map((s) => s.office.id),
      ),
    ].find((id) => members(api, id).filter((m) => m.personId).length >= 2);
    const seated = body
      ? members(api, body).flatMap((m) => (m.personId ? [m.personId] : []))
      : [];
    if (!body || seated.length < 2) {
      tried.push(`${where}: no body with two seated members`);
      continue;
    }
    const me = seated[0] as PersonId;
    core.playerId = me;
    director.watch(core, me);
    const sitting = (id: string, present: boolean, items: string) =>
      applyCoreEvent(core, {
        id,
        date: core.date,
        kind: "public-meeting",
        personIds: seated,
        witnessIds: [],
        placeId: core.people.get(me)!.placeId,
        publicRecord: true,
        facts: {
          meetingId: id,
          officeId: body,
          items,
          playerPresent: String(present),
        },
        source: { tag: "ESTIMATED", citation: "test", asOf: core.date },
      } as never);
    // The world's own sittings run while the days advance, so the test holds
    // what each record makes: a line that cites the attended sitting is a
    // fault, and the passed one is told once per body (a body the world's own
    // sittings already told is not told twice).
    const lines = () =>
      composeJournal(core, director, me).flatMap((chapter) => chapter.lines);
    sitting("meeting-held:test-attended", true, "2");
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    expect(
      lines().filter((line) =>
        line.sourceRecordIds.includes("meeting-held:test-attended"),
      ),
      `${where}: a sitting attended is not told`,
    ).toEqual([]);
    // Absent from a sitting that had business is not told by these lines:
    // they say there was nothing to take up.
    sitting("meeting-held:test-business", false, "3");
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    expect(
      lines().filter((line) =>
        line.sourceRecordIds.includes("meeting-held:test-business"),
      ),
      `${where}: a missed sitting with business is not told as empty`,
    ).toEqual([]);
    // Present at a sitting that had nothing to take up is not told either.
    sitting("meeting-held:test-present-empty", true, "0");
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    expect(
      lines().filter((line) =>
        line.sourceRecordIds.includes("meeting-held:test-present-empty"),
      ),
      `${where}: a sitting attended with nothing to take up is not told`,
    ).toEqual([]);
    sitting("meeting-held:test-passed", false, "0");
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const told = lines()
      .map((line) => line.text)
      .filter((text) => MISSED.test(text));
    const said = officeSaid(core, { officeId: body })?.text ?? "";
    expect(said.length, `${where}: the body has a name`).toBeGreaterThan(0);
    expect(
      told.some((text) =>
        text.toLowerCase().includes(said.replace(/^the /i, "").toLowerCase()),
      ),
      `${where}: a line names the body (${said}): ${told.join(" | ")}`,
    ).toBe(true);
    expect(told.join(" ")).not.toMatch(/office:|gus2025|\{/);
    return;
  }
  throw new Error(`no drawn place had a body to seat: ${tried.join("; ")}`);
}, 180_000);

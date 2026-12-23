// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { officeView } from "../../../src/bench/office";
import { officeTold, oneForEachTalk } from "../../../src/bench/office-told";
import { noteLines } from "../../../src/bench/ui/office-note.mjs";
import {
  officeActsOf,
  officeHost,
  OPENING_ACT,
  setStops,
  stopsOf,
  type OfficeActRow,
} from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import {
  fileABill,
  leaveAll,
  playAs,
  playDays,
} from "../../support/office-play";

// Two months played in one go gave the player every line at once, down the
// middle of the room (CTO, Dec 22). The note takes five and says how many more;
// Your office holds all of them.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const SHOWN = 5;
const row = (came: string, date: string, about = `${came} ${date}`) => ({
  key: about + date,
  came,
  date,
  about,
  line: `${about} on ${date}`,
});

describe("the note of what the office came to", () => {
  it("tells five at most, what was missed for the year first, and the newest of each", () => {
    const rows = [
      row("done", "2025-02-09"),
      row("done", "2025-02-10"),
      row("decided", "2025-02-08"),
      row("passed", "2025-01-02", "town hall"),
      row("passed", "2025-01-09", "town hall"),
      row("passed", "2025-01-20"),
      row("missed", "2025-01-05"),
    ];
    expect(noteLines(rows)).toEqual({
      lines: [
        "missed 2025-01-05 on 2025-01-05",
        "passed 2025-01-20 on 2025-01-20",
        "town hall on 2025-01-09",
        "decided 2025-02-08 on 2025-02-08",
        "done 2025-02-10 on 2025-02-10",
      ],
      more: 1,
    });
    expect(noteLines(rows.slice(0, SHOWN)).more).toBe(0);
    // Let go by and then held: only that it was held.
    const held = row("done", "2025-01-16", "town hall");
    expect(noteLines([...rows.slice(3, 5), held]).lines).toEqual([held.line]);
  });

  it("tells one talk about three bills once, and two answers in it as two", () => {
    const talk = (bill: string, detail: string) =>
      ({
        id: bill,
        date: "2025-02-03",
        kind: "talk-to-colleague",
        recordId: `${bill}|person:9`,
        detail,
      }) as OfficeActRow;
    const acts = [talk("a", "asked"), talk("b", "asked"), talk("c", "favor")];
    expect(oneForEachTalk(acts).map((act) => act.id)).toEqual(["a"]);
    expect(oneForEachTalk(acts, true).map((act) => act.id)).toEqual(["a", "c"]);
  });

  it(`leaves nothing out of Your office after two months or more with every switch off and ten pressed through (draw ${seed})`, () => {
    const play = playAs("mayor", seed);
    const { core, personId, where } = play;
    const api = coreAPI(core);
    const from = core.date;
    const stopFor = (on: boolean) =>
      setStops(
        api,
        personId,
        Object.fromEntries(
          Object.keys(stopsOf(api, personId)).map((kind) => [kind, on]),
        ),
      );
    stopFor(false);
    expect(Object.values(stopsOf(api, personId)).some(Boolean), where).toBe(
      false,
    );
    // What the opening wrote as done before play is not the player's doing (Craig, Alaska: a town hall five months before the first day).
    const holders = [
      ...new Set(townSeats(api).flatMap((row) => row.holder?.personId ?? [])),
    ];
    expect(
      holders.some((id) =>
        officeActsOf(api, id).some((act) => act.detail === OPENING_ACT),
      ),
      where,
    ).toBe(true);
    for (const id of holders)
      expect(
        officeView(core, id).acts.filter(
          (act) => "detail" in act && act.detail === OPENING_ACT,
        ),
        `${where}: ${id}`,
      ).toEqual([]);
    fileABill(play);
    playDays(play, 60);
    let told = officeTold(core, personId, from);
    // A small town's mayor has a duty or so a week: on until the note is full.
    for (
      let more = 0;
      more < 6 && noteLines(told).lines.length < SHOWN;
      more += 1
    ) {
      playDays(play, 10);
      told = officeTold(core, personId, from);
    }
    const { lines, more } = noteLines(told);
    process.stdout.write(
      `${where}: ${told.length} lines by ${core.date}; the note says ${JSON.stringify(lines)} and ${more} more\n`,
    );
    expect(told.length, where).toBeGreaterThan(SHOWN);
    expect(lines, where).toHaveLength(SHOWN);
    expect(new Set(lines).size, where).toBe(SHOWN);
    // Ten days more, stopped for everything and answering nothing: what was asked goes by. On until something was asked.
    stopFor(true);
    const goneBy = () =>
      officeHost.putOffs(api, personId).filter((r) => r.date >= from);
    for (let more = 0; more < 6 && (!more || !goneBy().length); more += 1)
      playDays(play, 10, (stops) => {
        if (!stops.includes("office-day.duty")) leaveAll(play);
      });
    const since = officeTold(core, personId, from);
    // Every day a duty went by is kept, in the words the note tells it in.
    const letGo = goneBy();
    const kept = officeView(core, personId).acts as {
      id?: string;
      key?: string;
      line?: string;
    }[];
    expect(letGo.length, where).toBeGreaterThan(0);
    for (const { id } of letGo)
      expect(kept.find((k) => k.key === id)?.line, `${where}: ${id}`).toBe(
        since.find((t) => t.key === id)!.line,
      );
    for (const act of oneForEachTalk(officeActsOf(api, personId)))
      if (act.date >= from)
        expect(
          kept.some((k) => k.id === act.id),
          `${where}: ${act.id}`,
        ).toBe(true);
  }, 600_000);
});

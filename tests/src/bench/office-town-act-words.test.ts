// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { placeLocalGovernmentUnits } from "../../../src/core2/gov-rules/local-governments";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import {
  OPENING_ACT,
  TOWN_ACT_DETAILS,
} from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import {
  bodyOf,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import { leaveHoldsToCharacter, officeView } from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { actionNames } from "../../../src/bench/words";
import {
  actHeading,
  actRow,
  actValue,
} from "../../../src/bench/ui/office-screen.mjs";

// A town official's acts on "What you have done" keep a short engine key in `detail` (Offices' O7:
// `TOWN_ACT_DETAILS`): `sign:yes`, `for`, `attend:items`. The screen printed the key
// as it stood. Each is now said from controls.json (`officeStops.townActDetail`), looked up by the
// act's kind and its key together. Places are drawn on a seed nobody chose; TOWN_ACT_SEED replays a run.
const seed = process.env.TOWN_ACT_SEED ?? randomBytes(10).toString("hex");
const words = controls.officeStops;
const actions = actionNames();
const townDetail = words.townActDetail as Record<
  string,
  Record<string, string>
>;

describe("a town act's detail key reads as words", () => {
  it("every key the town office day writes is worded for some kind, or already by a vote or an absence", () => {
    expect(TOWN_ACT_DETAILS.length).toBeGreaterThanOrEqual(12);
    const worded = new Set(
      Object.values(townDetail).flatMap((byKey) => Object.keys(byKey)),
    );
    for (const key of TOWN_ACT_DETAILS) {
      // Never on a screen: done before play began (office-note.test.ts).
      if (key === OPENING_ACT) continue;
      const already = key in words.votes || key in words.absent;
      expect(already || worded.has(key), key).toBe(true);
    }
  });

  it("each key reads as words, never the key, by its kind", () => {
    const pairs: Array<[string, string]> = [
      ["case", "help"],
      ["case", "decline"],
      ["talk-to-colleague", "asked"],
      ["attend", "0"],
      ["attend", "attend:items"],
      ["speak", "for"],
      ["speak", "against"],
      ["sign", "sign:yes"],
      ["veto", "veto:yes"],
      ["item-veto", "item-veto:yes"],
    ];
    for (const [kind, detail] of pairs) {
      const said = actValue({ kind, detail }, words);
      expect(said, `${kind} ${detail}`).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
      expect(said, `${kind} ${detail}`).not.toBe(detail);
    }
    // Every pair the file words is one of the engine's keys.
    for (const byKey of Object.values(townDetail))
      for (const key of Object.keys(byKey))
        expect((TOWN_ACT_DETAILS as readonly string[]).includes(key), key).toBe(
          true,
        );
  });

  // Story's first play, point 55: a mayor's yearly address read "enact
  // us-federal-positions:health.medicare-drug-price-negotiation; 154 heard it".
  it("no act's own record reaches the screen, whatever its kind", () => {
    const kinds = new Set([
      ...Object.keys(actions),
      ...Object.keys(words.stateActs),
      ...Object.keys(words.townActs),
      ...Object.keys(townDetail),
      "vote",
    ]);
    const kept = [
      "enact us-federal-positions:health.medicare-drug-price-negotiation; 154 heard it",
      "us-census-place-1234567 budget for the year starting 2025-07-01",
      "12 came; 3 questions",
      "press-outlet:daily: published",
      "person_1f63683778211e2f; 4 to 1",
      "declined: no-room",
      "held office hours",
      "address:passed",
    ];
    for (const kind of kinds)
      for (const detail of kept)
        expect(actValue({ kind, detail }, words), `${kind}: ${detail}`).toBe(
          "",
        );
  });

  it("a row with nothing to say under its heading says only how it came about", () => {
    const row = { kind: "state-of-the-city", detail: "enact a:b; 9 heard it" };
    expect(actRow({ ...row, how: "own-choice" }, words)).toBe("Decided for me");
    expect(actRow({ ...row, how: "did" }, words)).toBe("");
    // A duty let go by has no act, only its own line; its row says it (Buffalo, Dec 23: three bare dates).
    const line = "Office hours let go by, now on March 24";
    expect(actRow({ kind: "office-hours", line }, words)).toBe(line);
    // Every reason for missing a vote is said too.
    for (const [detail, said] of Object.entries(words.absent))
      expect(actRow({ kind: "vote", how: "absent", detail }, words)).toBe(said);
    expect(
      actRow({ kind: "case", detail: "help", how: "own-choice" }, words),
    ).toBe("Helped · Decided for me");
  });

  it("the two kinds the English bank does not name have a heading", () => {
    for (const kind of ["attend", "item-veto"]) {
      expect(actions[kind], kind).toBeUndefined();
      const heading = actHeading(
        kind,
        actions,
        words.stateActs,
        words.townActs,
      );
      expect(heading, kind).toMatch(/^[A-Z][a-z]+ [A-Za-z ]+$/);
    }
    expect(actHeading("sign", actions, words.stateActs, words.townActs)).toBe(
      "Sign the bill",
    );
  });
});

/** Whether the place has a government of its own, by the Census record of governments: most have none, so no council to play. */
const hasCityGovernment = (key: string) =>
  placeLocalGovernmentUnits(corePlaceByKey(key)).municipal.length > 0;

describe("a council member's acts at places drawn from all 56", () => {
  it(`reads every act it keeps as words, no key and no colon (seed ${seed})`, () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    const tested: string[] = [];
    const seen = new Set<string>();
    for (let draw = 0; draw < 12 && tested.length < 3; draw += 1) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "office-town-act-words",
        hasCityGovernment,
      );
      const w = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(w.core);
      const seat = townSeats(api).find(
        (r) =>
          r.office.level === "city" &&
          bodyOf(api, r.office.id) &&
          members(api, r.office.id).length >= 3 &&
          members(api, r.office.id).every((t) => t.personId),
      );
      if (!seat) {
        passedOver.push(`${place.name}: no city body of named members`);
        continue;
      }
      const id = memberKey(members(api, seat.office.id)[1]!);
      fillInPerson(w.core, id);
      const player = new BenchPlayer(w.core, w.director);
      player.select(id);
      let result: ReturnType<typeof player.advance> = player.advance("week");
      const alive = () => w.core.people.get(id)!.alive;
      for (let g = 0, weeks = 1; weeks < 12 && g < 5000 && alive(); g++) {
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
      // A member who dies in those weeks has no office left to read: another is drawn.
      if (!alive()) {
        passedOver.push(
          `${place.name} (${place.seed}): the member died by ${w.core.date}`,
        );
        continue;
      }
      const acts = officeView(w.core, id).acts as Array<{
        kind: string;
        detail: string;
        how: string;
        line?: string;
      }>;
      if (!acts.length) {
        passedOver.push(`${place.name}: no acts in 12 weeks`);
        continue;
      }
      for (const act of acts) {
        // A duty let go by is one whole line, in the words the note told it in.
        if (act.line !== undefined) {
          expect(act.line, `${place.name} (${place.seed})`).toMatch(
            /^[A-Z][^:{}]+$/,
          );
          expect(actRow(act, words), place.name).toBe(act.line);
          seen.add("let go by");
          continue;
        }
        const note = `${place.name} (${place.seed}): ${act.kind} ${act.detail}`;
        const heading = actHeading(
          act.kind,
          actions,
          words.stateActs,
          words.townActs,
        );
        expect(heading, note).not.toBe("");
        expect(heading, note).not.toMatch(/[{}]|undefined/);
        const said =
          act.how === "absent" ? actRow(act, words) : actValue(act, words);
        // Said in the file's words, or not at all: never the engine's own text.
        expect(said === "" || said !== act.detail, note).toBe(true);
        expect(said, note).not.toMatch(/[:;{}\d]|undefined/);
        if ((TOWN_ACT_DETAILS as readonly string[]).includes(act.detail))
          expect(said, note).not.toBe("");
        seen.add(`${act.kind}:${act.detail}`);
      }
      tested.push(`${place.name} (${place.seed})`);
    }
    expect(
      tested.length,
      `seed ${seed}: fewer than three drawn places gave acts; passed over: ${passedOver.join("; ")}`,
    ).toBe(3);
    process.stdout.write(
      `town act words: ${tested.join("; ")}; passed over: ${passedOver.join("; ") || "none"}; acts seen: ${[...seen].sort().join(", ")}\n`,
    );
  }, 900_000);
});

import { expect, it } from "vitest";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  BRIBE_OFFERED,
  considerBribe,
  crimeRecord,
} from "../../../src/core2/modules/corruption";
import { NEWS_MODULE_ID } from "../../../src/core2/modules/news";
import {
  CONTRACTS_MODULE_ID,
  type ContractAwardRow,
} from "../../../src/core2/modules/contracts";
import {
  leakToReporter,
  outletsHere,
  PRESS_EXPOSED,
  PRESS_MODULE_ID,
  townOutlet,
} from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import type { Director } from "../../../src/director/ledger";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const PLACE = "1930630";
const SEED = "reporters-call-1";

/**
 * The reply the player picks at each step, by its move; null is no call.
 * `outlet` is the kind of outlet whose reporter the one who paid goes to
 * (the town paper when unset); `close` has a relative or friend pay.
 */
const CALLS: readonly {
  name: string;
  moves: readonly string[] | null;
  outlet?: string;
  close?: boolean;
}[] = [
  { name: "owns it, gives a reason", moves: ["confess", "answer"] },
  { name: "lies, then owns it", moves: ["lie", "confess"] },
  {
    name: "owns it, a relative or friend paid",
    moves: ["confess", "answer"],
    close: true,
  },
  { name: "will not comment", moves: ["refuse"] },
  { name: "asks who told, then says nothing", moves: ["confront", "refuse"] },
  { name: "asks who told, then owns it", moves: ["confront", "confess"] },
  {
    name: "asks who told, lies, then says the papers are wrong",
    moves: ["confront", "lie", "lie"],
  },
  {
    name: "owns it to the TV station, then has to go",
    moves: ["confess", "leave"],
    outlet: "television",
  },
  {
    name: "lies to a news site, then tells them to run it",
    moves: ["lie", "confront"],
    outlet: "online",
  },
  {
    name: "owns it to a magazine, then has to go",
    moves: ["confess", "leave"],
    outlet: "magazine",
  },
  { name: "no call, the player", moves: null },
  { name: "no call, unattended", moves: null },
];

interface Played {
  name: string;
  exposedId: string;
  who: PersonId;
}
function playCall(
  core: CoreState,
  director: Director,
  who: PersonId,
  exposedId: string,
) {
  core.playerId = who;
  if (!director.ledger.people.has(who)) director.watch(core, who);
  director.stageOwnPress(core, who, exposedId);
  const entry = director.ledger.people
    .get(who)
    ?.schedule.find(
      (row) =>
        row.momentId.includes(exposedId) &&
        row.bindings.some((b) => b.typeKey === "scandal"),
    );
  expect(entry, "the exposure stages the call").toBeTruthy();
}
function printStories(core: CoreState, played: readonly Played[]): void {
  const api = coreAPI(core);
  const tips = api.moduleState(PRESS_MODULE_ID).table("tips");
  const last = played
    .map((p) => String(core.durableLog.get(p.exposedId)?.facts?.runsOn))
    .sort()
    .at(-1)!;
  if (last > core.date) advanceCore(core, last);
  for (const p of played) {
    const tip = [...tips.rows()].find(
      (row) => (row as { exposedId?: string }).exposedId === p.exposedId,
    ) as { storyId?: string } | undefined;
    expect(tip?.storyId, `${p.name}: printed`).toBeTruthy();
    const story = api
      .moduleState(NEWS_MODULE_ID)
      .table("stories")
      .get(tip!.storyId!) as unknown;
    expect(story, p.name).toBeTruthy();
  }
}
it("the press publishes the exposed bribes on schedule", () => {
  setBookkeeping(false);
  const { core, director } = buildBenchWorld(SEED, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE,
  });
  const api = coreAPI(core);
  // Bribes: each member takes one in the offer scene while the player
  // plays them, and the one who paid leaks it to the town paper.
  const staff = new Set(outletsHere(api).flatMap((row) => row.reporterIds));
  const members = [...core.people.values()]
    .filter((p) => p.alive && p.id.startsWith("person_"))
    .sort((a, b) => a.id.localeCompare(b.id))
    .filter((p) => {
      const body = seatView(core, p.id).bodies[0];
      return body && !("byRequest" in body && body.byRequest);
    });
  const played: Played[] = [];
  let next = 0;
  for (const c of CALLS) {
    const member = members[next++]!;
    const who = member.id as PersonId;
    core.playerId = who;
    const offerer = townResidentsByCash(core, coreAPI(core)).filter(
      (p) =>
        p.alive &&
        p.id !== who &&
        p.placeId === member.placeId &&
        !staff.has(p.id) &&
        !members.some((m) => m.id === p.id) &&
        // A relative of the member pays only where the call asks for one.
        member.familyIds.has(p.id) === Boolean(c.close),
    )[0]!;
    expect(offerer, `${c.name}: one who pays`).toBeTruthy();
    const seat = seatView(core, who);
    let bill = { id: "", status: "blocked" };
    for (const question of [...seat.questions].slice(0, 6)) {
      if (bill.status !== "blocked") break;
      bill = seatAct(core, who, {
        kind: "draft",
        officeId: seat.bodies[0]!.officeId,
        question,
        value: 1,
      }) as { id: string; status: string };
    }
    const offered = considerBribe(api, {
      offererId: offerer.id,
      officialId: who,
      stakeMinor: offerer.liquidMinor * 1000,
      subjectId: bill.id,
      pick: { offer: true },
    })!;
    if (offered.pending)
      api.emit({
        id: `scene.reply:printed-test:${offered.id}`,
        date: core.date,
        kind: "scene.reply",
        personIds: [who, offerer.id],
        placeId: member.placeId,
        facts: {
          typeKey: "bribe-offer",
          causeId: `${BRIBE_OFFERED}:${offered.id}`,
          ending: "took-it",
        },
        source: { tag: "SOURCED", asOf: core.date, citation: "test" },
      });
    expect(crimeRecord(api, offered.id)?.taken, c.name).toBe(true);
    const outlet = c.outlet
      ? outletsHere(api).find((row) => row.kind === c.outlet)!
      : townOutlet(api)!;
    const tip = leakToReporter(api, {
      leakerId: offerer.id,
      reporterId: outlet.reporterIds[0]!,
      crimeId: offered.id,
    }) as { exposedId?: string | null };
    expect(tip.exposedId, c.name).toBeTruthy();
    if (c.moves) playCall(core, director, who, tip.exposedId!);
    played.push({
      name: c.name,
      exposedId: tip.exposedId!,
      who,
    });
  }
  // The player plays the "no call" member when the paper prints.
  core.playerId = played.find((p) => p.name === "no call, the player")!.who;
  printStories(core, played);
}, 60_000);

/**
 * Conflicts on awards the game itself makes. No hand-made record: each body
 * votes its contracts on the fiscal year's first day (contracts.ts), a member
 * votes for a firm that is theirs or their housemate's, the award row names
 * the conflict, and the paper's weekly desk finds it, holds it a day for the
 * call and prints it (press.ts conflictBeat, weighTip, runExposure). Found by
 * drawing places on seeds named for it (`conflict-scan-<n>`) and pinned here:
 * Wall, South Dakota (4668380) and Boyd, Texas (4809748) each have one member
 * with two conflicted county awards on 2025-02-01; Hayden, Colorado (0835070)
 * and West Hartford, Connecticut (0982660) one each. The world plays its own
 * days to the desk's sitting after the awards, about five weeks. Measured
 * one at a time: 14 to 26 seconds, and 56 for West Hartford, the largest
 * town. Beside the other changed tests: 21 to 33 seconds, and 68 for West
 * Hartford; hence the 135 second limit, about twice the slower run.
 */
const CONFLICT_WORLDS: readonly {
  name: string;
  place: string;
  seed: string;
  /**
   * The reply moves for each conflicted award's call, in award id order;
   * null where the call is not staged: one official's second story found the
   * same day is a moment of its own but not a second call (the scandal
   * situation fires once a day for a person).
   */
  calls: readonly { name: string; moves: readonly string[] | null }[];
}[] = [
  {
    name: "Wall, South Dakota",
    place: "4668380",
    seed: "conflict-scan-1",
    calls: [
      {
        name: "conflict, your own firm, gives a reason",
        moves: ["confess", "answer"],
      },
      {
        name: "conflict, the same official's second story that day, no second call",
        moves: null,
      },
    ],
  },
  {
    name: "Boyd, Texas",
    place: "4809748",
    seed: "conflict-scan-17",
    calls: [
      {
        name: "conflict, the firm of someone you live with, gives a reason",
        moves: ["confess", "answer"],
      },
      {
        name: "conflict, the same official's second story that day, no second call",
        moves: null,
      },
    ],
  },
  {
    name: "Hayden, Colorado",
    place: "0835070",
    seed: "conflict-scan-10",
    calls: [
      {
        name: "conflict, your own firm, asks who told, then owns it",
        moves: ["confront", "confess"],
      },
    ],
  },
  {
    name: "West Hartford, Connecticut",
    place: "0982660",
    seed: "conflict-scan-5",
    calls: [
      {
        name: "conflict, your own firm, asks who told, lies, then says no more",
        moves: ["confront", "lie", "deflect"],
      },
    ],
  },
];

for (const world of CONFLICT_WORLDS)
  it(`a conflict on an award the game makes plays its call and prints (${world.name} ${world.place}, seed ${world.seed})`, () => {
    setBookkeeping(false);
    const { core, director } = buildBenchWorld(world.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: world.place,
    });
    const api = coreAPI(core);
    const awards = () =>
      (
        api
          .moduleState(CONTRACTS_MODULE_ID)
          .table("awards")
          .rows() as unknown as ContractAwardRow[]
      )
        .filter((row) => row.conflicts.length)
        .sort((a, b) => a.id.localeCompare(b.id));
    const exposedFor = (award: ContractAwardRow) =>
      [...(core.logByKind.get(PRESS_EXPOSED) ?? [])]
        .map((id) => core.durableLog.get(String(id))!)
        .find((e) => Object.keys(e.facts ?? {}).includes(`award:${award.id}`));
    // The fiscal year's awards, then the desk's week (press.ts DESK_WEEK).
    const until = "2025-02-20";
    while (
      core.date < until &&
      !(awards().length >= world.calls.length && awards().every(exposedFor))
    )
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const found = awards();
    expect(found.length, "the conflicted awards").toBe(world.calls.length);
    const played: Played[] = world.calls.map((c, at) => {
      const exposure = exposedFor(found[at]!);
      expect(exposure, `${c.name}: the desk exposes it`).toBeTruthy();
      const who = exposure!.personIds[0] as PersonId;
      const name = `${c.name} (${world.name}, ${found[at]!.id})`;
      if (c.moves) playCall(core, director, who, exposure!.id);
      else {
        // Its moment is staged, with no scandal call bound to it.
        const entry = director.stageOwnPress(core, who, exposure!.id);
        expect(entry, `${c.name}: a moment of its own`).toBeTruthy();
        expect(
          entry!.bindings.some((b) => b.typeKey === "scandal"),
          `${c.name}: no second call`,
        ).toBe(false);
      }
      return { name, exposedId: exposure!.id, who };
    });
    printStories(core, played);
  }, 135_000);

import { strongestQuestions } from "../../../src/core2/past-elections";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { outletsHere } from "../../../src/core2/modules/press";
import { printStory, storiesHeard } from "../../../src/core2/modules/news";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

interface Case {
  readonly title: string;
  readonly kind: "radio" | "television" | "newspaper";
  readonly playerHeard: boolean;
  /** What the story's row holds, given the town's own body (the chamber's office id). */
  readonly facts?: (chamber: string) => Record<string, string>;
  /** What the neighbor says after a no, from the row; none where the row holds nothing. */
  readonly told?: RegExp;
  /** What the neighbor's ask says, from the row (a budget line: more or less money for what it pays for). */
  readonly asks?: RegExp;
  /** The question the story is about, where it is not the neighbor's strongest (a budget line's own question). */
  readonly topic?: string;
  /** Their own stand follows the telling as a line of its own (their own view is not on this question), on the story's side, not the question's. */
  readonly stand?: RegExp;
}

const CASES: readonly Case[] = [
  ...(["radio", "television", "newspaper"] as const).flatMap((kind) => [
    {
      title: `${kind}, heard it (yes)`,
      kind,
      playerHeard: true,
    },
    {
      title: `${kind}, did not hear it, the row holds nothing (I missed it)`,
      kind,
      playerHeard: false,
    },
  ]),
  {
    title: "newspaper, a vote the body carried",
    kind: "newspaper",
    playerHeard: false,
    facts: (chamber) => ({
      billId: "bill:fixture:carried",
      yes: "3",
      no: "2",
      chamber,
    }),
    told: /^The .+ passed it\.$/,
  },
  {
    title: "television, a vote the body lost",
    kind: "television",
    playerHeard: false,
    facts: (chamber) => ({
      billId: "bill:fixture:lost",
      yes: "2",
      no: "3",
      chamber,
    }),
    told: /^The .+ passed it\.$|^The .+ voted it down\.$/,
  },
  {
    title: "radio, a bill that failed on the floor",
    kind: "radio",
    playerHeard: false,
    facts: (chamber) => ({
      billId: "bill:fixture:failed",
      stage: "floor",
      sponsorId: "person:fixture",
      yes: "2",
      no: "3",
      chamber,
    }),
    told: /^The .+ voted it down\.$/,
  },
  {
    title: "newspaper, a law that took effect",
    kind: "newspaper",
    playerHeard: false,
    facts: () => ({ lawId: "law:fixture:took-effect" }),
    told: /^It took effect\. It's the law now\.$/,
  },
  {
    title: "television, a budget line moved up",
    kind: "television",
    playerHeard: false,
    facts: () => ({
      line: "police",
      deltaMinor: "1000",
      carried: "yes",
      level: "city",
    }),
    topic: "budget-line:police",
    told: /^The .+ passed it\.$/,
    asks: /more money for the police/,
    stand: /glad/,
  },
  {
    title: "radio, a budget line moved down",
    kind: "radio",
    playerHeard: false,
    facts: () => ({
      line: "police",
      deltaMinor: "-1000",
      carried: "yes",
      level: "city",
    }),
    topic: "budget-line:police",
    told: /^The .+ passed it\.$/,
    asks: /less money for the police/,
    stand: /wish they hadn/,
  },
];

for (const row of CASES)
  it(`${row.title} (played file)`, () => {
    setBookkeeping(false);
    const place = drawPlace("pl5", "police-log");
    // Creve Coeur, Illinois, by its record id: a change to the draw fails here, not in a lookalike place.
    expect(place.key).toBe("1717549");
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const me = playerId as PersonId;
    const api = coreAPI(core);
    // No natural story yet: the printed story the neighbor raises is the one staged below.
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const outlet = outletsHere(api).find(
      (o) => o.kind === row.kind && o.tier !== "national",
    )!;
    expect(core.organizations.has(outlet.organizationId as never)).toBe(true);
    const chamber = (
      api.moduleState(OFFICES_MODULE_ID).table("offices").rows() as unknown as {
        id: string;
        bodyName?: string;
        level: string;
      }[]
    )
      .filter((o) => o.bodyName && o.level === "city")
      .sort((a, b) => a.id.localeCompare(b.id))[0]!;
    const neighbor = [...core.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.id !== me &&
          p.householdId === core.people.get(me)!.householdId,
      )
      .find((p) => strongestQuestions(api, p.id, 1).length);
    expect(neighbor, "a neighbor with a stand").toBeTruthy();
    const id = neighbor!.id as PersonId;
    const storyId = `fixture:ask-talk:${row.title}`;
    const readers = row.playerHeard ? [id, me] : [id];
    printStory(
      api,
      {
        id: storyId,
        kind: "press.printed",
        // Today, and so the newest story the neighbor holds: it is the one raised.
        date: makeIsoDate(core.date),
        placeId: neighbor!.placeId,
        topic: row.topic ?? strongestQuestions(api, id, 1)[0]!.question,
        desiredChange: "enact",
        outletId: outlet.organizationId,
        facts: row.facts ? row.facts(chamber.id) : {},
      } as never,
      readers,
      readers,
    );
    for (
      let day = 0;
      day < 7 && !storiesHeard(api, id).some((r) => r.id === storyId);
      day += 1
    )
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    expect(storiesHeard(api, me).some((r) => r.id === storyId)).toBe(
      row.playerHeard,
    );
    expect(storiesHeard(api, id).some((r) => r.id === storyId)).toBe(true);
  }, 120_000);

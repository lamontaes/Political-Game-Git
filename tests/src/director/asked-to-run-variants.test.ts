/**
 * Seven whole talks about running for office: four ways a party's chair asks someone to run, and
 * three ways a relative takes the news that the player filed (arc-variants.json `ask-to-run` and
 * `family-filing`). Each is played in a place drawn at random, on the records the game's own engines
 * write (`party-asked`, `candidate-filed`): every reply leads to an answer or an end, and every line
 * is one of the talk's own, never a stock line that answers something nobody said.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { partiesHere } from "../../../src/core2/modules/parties";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import variantFile from "../../../src/director/data/arc-variants.json" with { type: "json" };
import { purposeScene } from "../../../src/director/purpose-scene";
import { relationFacts } from "../../../src/director/relation-facts";
import type { SceneTalk, TreeNode } from "../../../src/director/scene-talk";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const ATTEMPTS = 12;
const PLAYERS = 6;
const YOUNG = 6;
/** A race far enough off that a campaign has evenings to take. */
const RACE_DAYS = 60;
const ASKS = ["nobody-else", "you-might-lose", "dont-say-no-yet"];
const FRIEND = "not-only-visiting";
const FAMILY = [
  "you-really-did-it",
  "so-mean-to-those-people",
  "how-many-nights",
];
const WAYS = Object.keys(variantFile.families["ask-to-run"].variants).filter(
  (name) => name !== "plain",
);

/** Every line of a talk as the player could meet it, with the ends that are missing. */
function readWhole(talk: SceneTalk): { keys: string[]; faults: string[] } {
  const keys: string[] = [];
  const faults = [...talk.gaps];
  const line = (row: { text: string; parts: readonly string[] }) => {
    keys.push(...row.parts);
    if (/[{}]|undefined/.test(row.text)) faults.push(`unfilled: ${row.text}`);
  };
  const walk = (node: TreeNode): void => {
    node.lines.forEach(line);
    for (const branch of node.branches ?? []) walk(branch.node);
    if (!node.end && !node.replies.length && !node.branches?.length)
      faults.push(`no end after: ${node.lines.at(-1)?.text}`);
    for (const reply of node.replies) {
      line(reply.line);
      if (reply.next) walk(reply.next);
      else faults.push(`nothing follows: ${reply.line.text}`);
    }
  };
  walk(talk.tree);
  return { keys, faults };
}

it(`the seven talks about running play whole, each in its own words (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(`${seed}:${attempt}`, "asked-to-run");
    const where = `${place.name} (${place.key}), seed ${seed}:${attempt}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const [party] = partiesHere(api);
    const race = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]
    )
      .filter(
        (row) => row.electionDate > addDays(makeIsoDate(core.date), RACE_DAYS),
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!party || !race) {
      tried.push(`${place.name}: no party or no race ahead`);
      continue;
    }
    const adults = [...core.people.values()]
      .filter(
        (row) =>
          row.alive &&
          ageOnDate(row.birthDate, core.date) >= 25 &&
          core.households.has(row.householdId),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    const knows = (a: PersonId, b: PersonId) =>
      relationFacts(core, a, b).acquainted;
    // Someone with a friend outside the home who could ask them, and another
    // adult at home to tell. The ties on record say who that is.
    const byId = new Map(adults.map((row) => [row.id, row]));
    const costly = (id: PersonId): number => {
      const row = core.people.get(id)!;
      return Number(
        !!row.jobId &&
          core.households
            .get(row.householdId)!
            .memberIds.some(
              (at) =>
                ageOnDate(core.people.get(at)!.birthDate, core.date) < YOUNG,
            ),
      );
    };
    const cases = [...core.relationships.values()]
      .flatMap((tie) => {
        const [player, friend] = [byId.get(tie.actorId), byId.get(tie.otherId)];
        if (!player || !friend || player.householdId === friend.householdId)
          return [];
        const home = core.households.get(player.householdId)!.memberIds;
        const stranger = adults.find(
          (row) => !home.includes(row.id) && !knows(row.id, player.id),
        );
        return stranger &&
          knows(friend.id, player.id) &&
          home.some((id) => id !== player.id && byId.has(id))
          ? [{ player: player.id, friend: friend.id, stranger: stranger.id }]
          : [];
      })
      // A relative has something to ask only where the race costs the home
      // something (family-stake.ts): a job and a young child come first.
      .sort((a, b) => costly(b.player) - costly(a.player))
      .slice(0, PLAYERS);
    for (const { player, friend, stranger } of cases) {
      core.playerId = player;
      director.watch(core, player);
      const town = core.people.get(player)!.placeId;
      const write = (
        kind: string,
        id: string,
        personIds: PersonId[],
        facts: Record<string, string>,
      ) =>
        applyCoreEvent(core, {
          id,
          date: core.date,
          kind,
          personIds,
          placeId: town,
          facts,
          source: {
            tag: "SOURCED",
            citation: `Test record of the kind ${kind}`,
            asOf: core.date,
          },
        });
      const { id: contestId, electionDate, title: office } = race;
      const ask = (chair: PersonId, member: "yes" | "no") =>
        write(
          "party-asked",
          `party-asked:${player}:${chair}:${member}`,
          [player, chair],
          {
            askedId: player,
            chairId: chair,
            partyId: party.id,
            party: party.name,
            contestId,
            member,
            office,
          },
        );
      ask(friend, "no");
      ask(stranger, "yes");
      write(
        "candidate-filed",
        `candidate-filed:filing:test:${player}`,
        [player],
        { filingId: `filing:test:${player}`, contestId, office, electionDate },
      );
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const book = director.ledger.people.get(player)!;
      const play = (causeId: string, variant?: string) => {
        const entry = book.schedule.find(
          (row) => book.momentsById.get(row.momentId)?.causeId === causeId,
        );
        return entry
          ? purposeScene(core, director, player, entry, {
              look: true,
              includeHeld: true,
              ...(variant ? { variant } : {}),
            })
          : null;
      };
      const byFriend = `party-asked:${player}:${friend}:no`;
      const byStranger = `party-asked:${player}:${stranger}:yes`;
      const filed = `candidate-filed:filing:test:${player}`;
      const home = play(filed);
      if (
        play(byFriend)?.kind !== "composed" ||
        play(byStranger)?.kind !== "composed" ||
        home?.kind !== "composed"
      ) {
        tried.push(`${place.name}, ${player}: no scene for one of the three`);
        continue;
      }
      const whole = (causeId: string, name: string): SceneTalk => {
        const at = `${where}: ${name}`;
        const result = play(causeId, name);
        expect(result?.kind, at).toBe("composed");
        if (result?.kind !== "composed") throw new Error(at);
        expect(result.scene.variant?.variant, at).toBe(name);
        const { keys, faults } = readWhole(result.scene.talk);
        expect(faults, at).toEqual([]);
        expect(
          keys.filter((key) => !key.includes(name)),
          `${at}: lines from outside the talk`,
        ).toEqual([]);
        return result.scene.talk;
      };
      expect(WAYS.sort()).toEqual([...ASKS, FRIEND].sort());
      for (const name of [...ASKS, FRIEND]) {
        // Someone outside the party is told that a yes means joining it.
        expect(whole(byFriend, name).state.text, `${where}: ${name}`).toMatch(
          /have to join/,
        );
      }
      for (const name of ASKS)
        expect(
          whole(byStranger, name).state.text,
          `${where}: ${name}`,
        ).not.toMatch(/have to join/);
      for (const name of FAMILY) whole(filed, name);
      // The friend's way of asking is never offered to a stranger, even when
      // it is asked for by name.
      const strange = play(byStranger, FRIEND);
      expect(
        strange?.kind === "composed" &&
          strange.scene.variant?.scores.map((row) => row.variant),
        where,
      ).not.toContain(FRIEND);
      process.stdout.write(`the seven talks played at ${where}\n`);
      return;
    }
    tried.push(`${place.name}: ${cases.length} players tried`);
  }
  throw new Error(`no drawn place held the case: ${tried.join("; ")}`);
}, 600_000);

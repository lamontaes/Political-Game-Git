import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { viewOf, viewOn } from "../../../src/core2/modules/views";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import {
  newsStake,
  openConversation,
  say,
  type Conversation,
} from "../../../src/director/conversation";
import { expectUpToFourDifferent } from "../../support/reply-set-check";
import { viewKey } from "../../../src/director/view-learned";

// words-home-news-lines-are-composed (owner, Nov 11, 2026: "all the lines in
// the game need to be run through the English engine"): when someone passes
// on a story, the player's replies say what it has to do with them, from
// their own records, and the other person's answer is composed from theirs.
// In a place drawn from all 56, played day by day until someone the player
// knows raises a story.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const MAX_DAYS = 120;
const DRAWS = 6;

it(`a talk about a story offers replies from the player's own stake, and keeps a stand, seed ${seed}`, () => {
  setBookkeeping(false);
  // A drawn place where no adult lives in a household has no player to talk
  // to: pass it over by name and draw the next (drawn-place-tests).
  const passed: string[] = [];
  let place = drawPlace(seed, "news-talk");
  let built: ReturnType<typeof buildBenchWorld> | undefined;
  for (let draw = 0; draw < DRAWS && !built; draw += 1) {
    place = drawPlace(draw === 0 ? seed : `${seed}:${draw}`, "news-talk");
    try {
      built = buildBenchWorld(place.seed, "2025-01-20", {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${place.name} (${place.key}): no player can live here`);
    }
  }
  if (!built)
    throw new Error(`no drawn place could host a player: ${passed.join("; ")}`);
  const world = built;
  const { core, director } = world;
  const api = coreAPI(core);
  const playerId = world.playerId! as PersonId;
  const isNews = (talk: Conversation) =>
    /^news:/.test((talk.topics[0] ?? "").replace(/^[^>]*>/, ""));
  let talk: Conversation | null = null;
  for (let day = 0; !talk && day < MAX_DAYS; day += 1) {
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const player = core.people.get(playerId)!;
    const circle = new Set([
      ...(core.households.get(player.householdId)?.memberIds ?? []),
      ...player.knownIds,
    ]);
    for (const otherId of circle) {
      if (otherId === playerId || !core.people.get(otherId)?.alive) continue;
      const opened = openConversation(core, playerId, otherId as PersonId, {
        director,
      });
      if (isNews(opened) && opened.choices.length) {
        talk = opened;
        break;
      }
    }
  }
  // A quiet town may pass no story around in four months: say so by name.
  if (!talk) {
    process.stdout.write(
      `NEWS TALK ${place.name} ${seed}: nobody raised a story in ${MAX_DAYS} days\n`,
    );
    return;
  }
  const subject = talk.last!.subject;
  const where = `${place.name} ${seed} ${core.date}`;
  expectUpToFourDifferent(talk.choices, where);
  // No two replies on one screen carry the same insert: each names a
  // different thing (the outlet, the question, the place, the town).
  const named = (text: string) =>
    Object.values(talk!.last!.facts)
      .map((fact) => fact.text)
      .filter((text) => text.length > 3 && text !== "yes")
      .filter((fact) => text.includes(fact));
  const inserts = talk.choices.flatMap((choice) => named(choice.text));
  expect(new Set(inserts).size, `${where}: ${inserts.join(" / ")}`).toBe(
    inserts.length,
  );
  // The player's own stake decides the reply that takes a side.
  const stake = newsStake(core, playerId, subject);
  const sides = talk.choices.filter((choice) =>
    ["for", "against"].includes(choice.move),
  );
  if (stake.reason === "stance")
    expect(
      sides.every((choice) => choice.move === stake.side),
      `${where}: ${sides.map((c) => c.text).join(" / ")}`,
    ).toBe(true);
  else expect(sides).toEqual([]);
  process.stdout.write(
    `NEWS TALK ${where}: "${talk.lines.at(-1)!.text}" replies: ${talk.choices.map((c) => `${c.move}: ${c.text}`).join(" | ")}\n`,
  );
  // People on opposite sides of the story's question take opposite stands.
  const question = subject.news?.question;
  if (question) {
    const lean = (id: string) => viewOf(api, id as PersonId)?.lean;
    const people = [...core.people.values()].filter(
      (row) => row.alive && row.tier !== "husk" && lean(row.id) !== undefined,
    );
    const at = (id: string) => viewOn(api, id as PersonId, question, lean(id)!);
    const yes = people.find((row) => at(row.id) > 0);
    const no = people.find((row) => at(row.id) < 0);
    if (yes && no) {
      expect(newsStake(core, yes.id as PersonId, subject)).toMatchObject({
        reason: "stance",
        side: "for",
      });
      expect(newsStake(core, no.id as PersonId, subject)).toMatchObject({
        reason: "stance",
        side: "against",
      });
    }
  }
  // A stand the player takes is learned by the other person, citing the
  // player's stance record, and they answer in composed words.
  const otherId = talk.otherId;
  const stand = sides[0];
  const knewBefore = api.knows(otherId, viewKey(playerId));
  const lines = talk.lines.length;
  say(core, talk, (stand ?? talk.choices[0]!).key);
  const back = talk.lines
    .slice(lines)
    .find((line) => line.speakerId === otherId);
  expect(
    back?.kind,
    `${where}: ${talk.lines.map((l) => l.text).join(" / ")}`,
  ).toBe("news-back");
  if (stand) {
    expect(api.knows(otherId, viewKey(playerId))).toBeTruthy();
    if (!knewBefore)
      expect(
        core.knowledgeByPerson.get(otherId)?.get(viewKey(playerId))?.value,
      ).toContain(playerId);
  }
}, 900_000);

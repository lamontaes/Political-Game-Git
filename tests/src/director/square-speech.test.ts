/**
 * The speech in the square, said from the written pages: the player's own
 * stands, somebody who's against one of them, and whoever comes up after.
 * Every reply is kept with who it was said to and the line it was. Somebody
 * asks "Which programs?" only when that's what was said, and goes by that
 * stand whatever else was said after it. Places are drawn from all 56 until a
 * race that takes up the other-programs line has enough people running and
 * listening; the place and seed are in every failure message.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import facts from "../../../data/english/pages/facts.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { squareScreen, standWords } from "../../../src/bench/square";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { contestPositions } from "../../../src/core2/contest-positions";
import { gameStartDate } from "../../../src/core2/game-start";
import { setPlatformStand } from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { lawChain } from "../../../src/core2/modules/laws";
import { yesLevels } from "../../../src/core2/modules/laws-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { TALK_LEFT } from "../../../src/director/leave-talk";
import { SUBJECTS } from "../../../src/director/pages/library";
import { speechWorld } from "../../../src/director/pages/speech-facts";
import {
  answerSquare,
  beginSquare,
  chooseSquare,
  leaveSquare,
  type SquareSpeech,
  wrapUp,
} from "../../../src/director/pages/square-speech";
import {
  advanceToFilingOpen,
  advanceToNextFilingOpen,
} from "../../support/gov-test-clock";

/** What goes between two stands, by the words it leans on. */
const THEN_LESS = 'Now, you can\'t say "more" all day long.';
const THEN_RULE = "That's about what we spend.";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`square-speech:${Date.now()}`).digest("hex");
const PLACES = 6;
const OPENINGS = 4;
const VENUE = "rally-courthouse-square";
const OTHER = "budget-line:otherPrograms";
const POLICE = "budget-line:police";
const PENSIONS = "us-policy-positions:fiscal.fund-pensions-to-schedule";
const RULE =
  "us-policy-positions:housing-land-use.allow-multifamily-in-single-family-zones";
const ASKS = "Which programs?";

interface Plan {
  readonly how: "first" | "silence" | "leave";
  /** The stands, in the order they're said. */
  readonly say: readonly (readonly [string, number])[];
}
interface Ready {
  readonly filingId: string;
  readonly me: PersonId;
  readonly begun: SquareSpeech;
  /** What the seat takes a position on. */
  readonly takes: readonly string[];
}
const PLANS: readonly Plan[] = [
  {
    how: "first",
    say: [
      [OTHER, -1],
      [POLICE, 1],
    ],
  },
  {
    how: "silence",
    say: [
      [POLICE, 1],
      [OTHER, -1],
    ],
  },
  { how: "leave", say: [[OTHER, 1]] },
  { how: "first", say: [[PENSIONS, 1]] },
  {
    how: "first",
    say: [
      [RULE, 1],
      [OTHER, -1],
    ],
  },
  {
    how: "silence",
    say: [
      [OTHER, -1],
      [RULE, 1],
    ],
  },
];

/** Everything the player can take a stand on that there are words for. */
const stands = (core: CoreState, speech: SquareSpeech): string[] => {
  let next = speech;
  while (next.step !== "about") {
    const { talk, choices } = squareScreen(core, next);
    next = talk
      ? answerSquare(core, next, talk.picks[0]!.at)
      : chooseSquare(core, next, choices[0]!.key);
  }
  return squareScreen(core, next).choices.map((row) => row.key);
};

/** Give the whole speech, answering everybody the same way. */
function speak(core: CoreState, from: SquareSpeech, { how, say }: Plan) {
  const next = say.map(([question, position]) => `${question}=${position}`);
  let speech = from;
  for (let turn = 0; speech.step !== "done"; turn++) {
    expect(turn, "the speech comes to an end").toBeLessThan(40);
    const view = squareScreen(core, speech);
    if (view.talk) {
      if (how === "leave") speech = leaveSquare(core, speech);
      else {
        const quiet = how === "silence" && view.talk.silence;
        const at = quiet ? null : view.talk.picks[0]!.at;
        speech = answerSquare(core, speech, at);
      }
    } else if (
      speech.step === "about" ||
      (speech.step === "more" && next.length)
    ) {
      const key = next.shift()!;
      expect(view.choices.map((row) => row.key)).toContain(key);
      speech = chooseSquare(core, speech, key);
    } else if (speech.step === "more") speech = wrapUp(speech);
    else speech = chooseSquare(core, speech, view.choices[0]!.key);
  }
  return speech;
}

/** People running for a seat that takes these up, each with somebody who'll come and isn't family. */
function running(drawSeed: string) {
  const place = drawPlace(drawSeed, "square-speech");
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${drawSeed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const town = lawChain(api).townPlaceId;
  const adults = [...core.people.values()]
    .filter(
      (row) =>
        row.alive &&
        row.placeId === town &&
        Number(core.date.slice(0, 4)) - Number(row.birthDate.slice(0, 4)) >= 35,
    )
    .sort(
      (a, b) => b.knownIds.size - a.knownIds.size || a.id.localeCompare(b.id),
    )
    .slice(0, 16);
  // A town that has the rule already: the page has no words for keeping it, so
  // it can't be picked, and that's the only reason it can't.
  if (yesLevels(api, RULE).length) return { core, where, ready: [], has: true };
  const ready: Ready[] = [];
  advanceToFilingOpen(core);
  for (let opening = 0; opening < OPENINGS; opening++) {
    const contests = openContests(api).filter((row) => {
      const takes = contestPositions(api, row);
      return [OTHER, POLICE, PENSIONS, RULE].every((name) =>
        takes.includes(name),
      );
    });
    for (const { id: me } of adults) {
      if (ready.length === PLANS.length)
        return { core, where, ready, has: false };
      core.playerId = me;
      for (const contest of contests) {
        const result = fileCandidacy(api, {
          personId: me,
          contestId: contest.id,
          platform: [],
        });
        if (result.status === "refused") continue;
        const filingId = result.filing.id;
        // Nothing to say yet, so there's no speech to give.
        expect(beginSquare(core, me, filingId, VENUE), where).toBeNull();
        for (const [question, position] of PLANS[ready.length]!.say)
          setPlatformStand(api, filingId, question, position);
        const begun = beginSquare(core, me, filingId, VENUE)!;
        const kin = core.people.get(me)!.familyIds;
        if (begun.listeners.filter((id) => !kin.has(id)).length > 1)
          ready.push({
            filingId,
            me,
            begun,
            takes: contestPositions(api, contest),
          });
        break;
      }
    }
    advanceToNextFilingOpen(core);
  }
  return { core, where, ready, has: false };
}

it("has a name for every stand there are words for, and stops at one without", () => {
  for (const question of Object.values(SUBJECTS))
    expect(standWords({ question, position: 1 }).name, question).toBeTruthy();
  expect(() => standWords({ question: "no-such-thing", position: 1 })).toThrow(
    "No words",
  );
});

it("is said from the pages, kept as it was said, and answered by what was said", () => {
  const books = setBookkeeping(false);
  try {
    const tried: string[] = [];
    for (let n = 0; n < PLACES; n++) {
      let drawn: ReturnType<typeof running>;
      try {
        drawn = running(`${runSeed}:${n}`);
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        tried.push(error.message);
        continue;
      }
      const { core, where, ready, has } = drawn;
      if (ready.length < PLANS.length) {
        tried.push(
          `${where}: ${has ? "has the rule already" : `${ready.length} ready by ${core.date}`}`,
        );
        continue;
      }
      process.stdout.write(
        `square speech: ${where}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      ready.forEach((row, index) => check(core, where, row, PLANS[index]!));
      offers(core, where, ready[0]!);
      return;
    }
    throw new Error(`Nobody could give the speech: ${tried.join("; ")}`);
  } finally {
    setBookkeeping(books);
  }
}, 900_000);

function check(
  core: CoreState,
  where: string,
  { me, begun, filingId }: Ready,
  plan: Plan,
) {
  const at = `${plan.how} ${plan.say.join(" then ")}, ${where}, ${me}`;
  core.playerId = me;
  const you = core.people.get(me)!;
  const done = speak(core, begun, plan);

  // Every fact and blank on the list can be answered; none is only a name.
  const world = speechWorld(core, done, done.listeners[0]);
  for (const name of Object.keys(facts.facts))
    expect(() => world.fact(name), at).not.toThrow();
  for (const name of Object.keys(facts.fills))
    expect(() => world.fill(name), at).not.toThrow();

  // Nobody the player lives with or is family to talks like a stranger.
  for (const { withId } of done.turns)
    if (withId) {
      expect(you.familyIds.has(withId), at).toBe(false);
      expect(core.people.get(withId)!.householdId, at).not.toBe(
        you.householdId,
      );
    }

  // Words that lean on the one before are said only when that's what came before.
  const heard = (words: string) =>
    done.turns.some((turn) => turn.text.startsWith(words));
  const [one, two] = plan.say;
  expect(heard(THEN_LESS), at).toBe(!!two && one![1] > 0 && two[1] < 0);
  expect(heard(THEN_RULE), at).toBe(two?.[0] === RULE);

  const asked = done.turns.findIndex((turn) => turn.text === ASKS);
  const about = plan.say.some(([question]) => question === OTHER);
  expect(asked >= 0, `asked only when it was said: ${at}`).toBe(about);

  const kept = [...core.durableLog.values()].filter((row) =>
    row.personIds.includes(me),
  );
  const replies = kept.filter(
    (row) => row.kind === "scene.reply" && row.facts?.causeId === filingId,
  );
  const left = kept.filter((row) => row.kind === TALK_LEFT);
  expect(plan.how === "leave" ? replies : left, at).toEqual([]);
  // Only the one it was said to has it.
  for (const row of [...replies, ...left])
    for (const other of done.listeners)
      expect(
        core.knowledgeByPerson.get(other)!.has(`event:${row.id}:experienced`),
        at,
      ).toBe(row.personIds.includes(other));
  if (!about) return;

  const asker = done.turns[asked]!.withId!;
  expect(done.listeners, at).toContain(asker);
  if (plan.how === "leave") {
    expect(
      left.some((row) => row.personIds.includes(asker)),
      at,
    ).toBe(true);
    return;
  }
  const mine = replies.find(
    (row) =>
      row.personIds.includes(asker) &&
      String(row.facts?.saidAt).startsWith("B013:"),
  );
  expect(mine?.facts?.saidAt, at).toMatch(/^B013:\d+#[0-9a-f]{8}$/);
  expect(!!mine?.facts?.silent, at).toBe(plan.how === "silence");
  if (plan.how === "first") {
    // Less was said, whatever came after it, and they answer that.
    expect(done.turns[asked + 1]!.text, at).toBe(
      "It doesn't say. That's what I'm telling you.",
    );
    expect(done.turns[asked + 2], at).toMatchObject({
      who: "Them",
      withId: asker,
    });
  }
}

/** Every stand filed: up to four at a time, another four the next time, or the one picked before the speech. */
function offers(
  core: CoreState,
  where: string,
  { me, filingId, takes }: Ready,
) {
  const api = coreAPI(core);
  core.playerId = me;
  for (const question of takes) setPlatformStand(api, filingId, question, 1);
  const begin = (first?: string) =>
    beginSquare(core, me, filingId, VENUE, first)!;
  const today = stands(core, { ...begin(), before: 0 });
  const next = stands(core, { ...begin(), before: 1 });
  expect(today, where).toHaveLength(4);
  expect(next, where).toHaveLength(4);
  expect(new Set(next), where).not.toEqual(new Set(today));

  // Picked on the page before the speech, it needn't be one of the four.
  const last = next.find((key) => !today.includes(key))!;
  let speech = begin(last);
  while (speech.step !== "say") {
    const { talk, choices } = squareScreen(core, speech);
    speech = talk
      ? answerSquare(core, speech, talk.picks[0]!.at)
      : chooseSquare(core, speech, choices[0]!.key);
  }
  expect(`${speech.on!.question}=${speech.on!.position}`, where).toBe(last);
  expect(() => begin("no-such-thing=1"), where).toThrow("no words");
}

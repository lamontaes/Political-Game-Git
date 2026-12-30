import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { ageOnDate, makeIsoDate } from "../../src/core2/kernel/dates";
import type { CoreState, PersonId } from "../../src/core2/types";
import { BUSINESS_MODULE_ID } from "../../src/core2/business-module-id";
import { JOBS_MODULE_ID } from "../../src/core2/modules/jobs";
import { coreAPI } from "../../src/core2/state";
import { drawPlace } from "../core2-year/place";
import {
  playedTalks,
  READINGS,
  report,
  states,
  talkClaims,
  type ClaimScene,
  type PlayedTalk,
  type Readings,
} from "./talk-claims";

// A talk was written for somebody with people at home, and the game gave it to
// an 18-year-old who lives alone. Nothing checked what the lines claim against
// the person saying them. Here a real call a party's chair makes, whose claims
// are all on record, passes; and lines that claim somebody at home fail for a
// person who lives alone, by name, while the one true for a person with a
// household passes for them.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const PLACES = 6;
const DAYS = 45;
const INVITE = "party-meeting-invite";

const AT_HOME = "stand-in.shares-a-home";
const NOT_TOLD = "stand-in.not-told";
const OBJECT = "stand-in.object";
const FEELS = "stand-in.feels";
const TEXT: Readonly<Record<string, string>> = {
  [AT_HOME]: "There are other people in my house.",
  [NOT_TOLD]: "They don't know I'm here.",
  [OBJECT]: "I left the envelope at the laundromat.",
  [FEELS]: "This isn't easy.",
};
const STAND_IN: Readings = {
  [AT_HOME]: [
    { words: TEXT[AT_HOME]!, restsOn: { world: "lives-with-somebody" } },
  ],
  [NOT_TOLD]: [
    { words: TEXT[NOT_TOLD]!, restsOn: { world: "told-nobody-at-home" } },
  ],
  // Nobody has read OBJECT.
  [FEELS]: [{ words: TEXT[FEELS]!, claimsNothing: "feeling" }],
};

let where = "";
let call: PlayedTalk;

beforeAll(() => {
  const tried: string[] = [];
  for (let draw = 0; draw < PLACES; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "talk-claims");
    where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    for (const talk of playedTalks({
      placeSeed: place.seed,
      placeKey: place.key,
      days: DAYS,
    }))
      if (talk.typeKey === INVITE) {
        call = talk;
        process.stdout.write(`TALK-CLAIMS ${where}, ${talk.date}\n`);
        return;
      }
    tried.push(where);
  }
  throw new Error(`no party called in ${tried.join("; ")}`);
}, 600_000);

const homeOf = (core: CoreState, id: PersonId) =>
  (
    core.households.get(core.people.get(id)?.householdId ?? "")?.memberIds ?? []
  ).filter((other) => core.people.get(other)?.alive).length;

/** The youngest adult whose home holds one person, or more than one. */
function adultWho(alone: boolean): PersonId {
  const { core } = call;
  const found = [...core.people.values()]
    .filter(
      (person) =>
        person.alive &&
        person.id !== call.scene.askedId &&
        ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) >=
          18 &&
        (alone ? homeOf(core, person.id) === 1 : homeOf(core, person.id) > 1),
    )
    .sort((a, b) => b.birthDate.localeCompare(a.birthDate))[0];
  if (!found)
    throw new Error(
      `${where}: nobody lives ${alone ? "alone" : "with others"}`,
    );
  return found.id;
}

/** The stand-in lines, said to the player by one person. */
function saidBy(personId: PersonId): ClaimScene {
  const { scene } = call;
  const line = (key: string) => ({
    ...scene.talk.state,
    speakerId: personId,
    text: TEXT[key]!,
    parts: [key],
  });
  return {
    ...scene,
    askerId: personId,
    talk: {
      ...scene.talk,
      askerId: personId,
      narration: [],
      open: undefined,
      intro: [],
      state: line(AT_HOME),
      tree: {
        lines: [line(NOT_TOLD), line(OBJECT), line(FEELS)],
        replies: [],
      },
    },
  };
}

const failing = (scene: ClaimScene, readings: Readings = READINGS) =>
  talkClaims(call.core, scene, readings).filter((claim) => claim.fails);

describe(`what a talk claims (seed ${seed})`, () => {
  it("passes the call you say yes to: every claim is on record, and says which", () => {
    let yes = 0;
    call.scene.talk.tree.replies.forEach((root) => {
      if (root.line.move !== "agree") return;
      const claims = talkClaims(call.core, call.scene, READINGS, (replies) =>
        replies.includes(root) ? root : replies[0],
      );
      yes += 1;
      expect(
        claims.filter((claim) => claim.fails),
        `${where}\n${report(claims)}`,
      ).toEqual([]);
      expect(claims.length).toBeGreaterThan(0);
      for (const claim of claims.filter((row) => !row.cleared))
        expect(claim.recordIds.length, claim.words).toBeGreaterThan(0);
    });
    expect(yes, `${where}: no way to say yes`).toBeGreaterThan(0);
  });

  it("finds nothing wrong with the rest of the call but an offer the game does not keep", () => {
    // Say no, and the caller says you can still change your mind. You can't.
    for (const claim of failing(call.scene))
      expect(claim.fails, `${where}: ${claim.text}`).toMatch(
        /^a promise the game does not keep: .*change-your-answer-later/,
      );
  });

  it("fails a wrong day, party, town or name, in the words or in the facts", () => {
    const wrong: Readonly<Record<string, string>> = {
      day: "December 31",
      party: "Whig Party",
      place: "Nowhere Falls",
      name: "Zebulon",
    };
    const before = failing(call.scene).length;
    for (const [key, text] of Object.entries(wrong)) {
      const fact = call.scene.facts.find((row) => row.key === key);
      if (!fact) throw new Error(`${where}: the call has no ${key}`);
      const facts = call.scene.facts.map((row) =>
        row === fact ? { ...row, text } : row,
      );
      const said = talkClaims(call.core, call.scene).some(
        (claim) => claim.words === `{${key}}`,
      );
      if (!said) continue;
      expect(
        failing({ ...call.scene, facts }).length,
        `${where}: ${key} "${text}"`,
      ).toBeGreaterThan(before);
    }
    // A fact that says the right thing and points at the wrong person.
    const swapped = call.scene.facts.map((row) =>
      row.key === "name" ? { ...row, recordIds: [call.scene.askedId] } : row,
    );
    expect(
      failing({ ...call.scene, facts: swapped }).length,
      where,
    ).toBeGreaterThan(before);
    const { state } = call.scene.talk;
    // The line's own words, out of order.
    const turned = state.text.split(" ").reverse().join(" ");
    expect(
      failing({
        ...call.scene,
        talk: { ...call.scene.talk, state: { ...state, text: turned } },
      }).map((claim) => claim.text),
      where,
    ).toContain(turned);
    const talk = {
      ...call.scene.talk,
      state: { ...state, text: `${state.text} December 31.` },
    };
    expect(
      failing({ ...call.scene, talk }).map((claim) => claim.line),
      where,
    ).toContain(state.parts[0]);
  });

  it("fails lines about people at home for somebody who lives alone, and names each", () => {
    const alone = adultWho(true);
    const failed = failing(saidBy(alone), STAND_IN);
    const age = ageOnDate(
      makeIsoDate(call.core.people.get(alone)!.birthDate),
      makeIsoDate(call.core.date),
    );
    process.stdout.write(
      `Said by somebody ${age} who lives alone: ${report(talkClaims(call.core, saidBy(alone), STAND_IN))}\n`,
    );
    expect(
      failed.map((claim) => claim.line),
      where,
    ).toEqual([AT_HOME, NOT_TOLD, OBJECT]);
  });

  it("passes only the true one for somebody with a household", () => {
    const failed = failing(saidBy(adultWho(false)), STAND_IN);
    expect(
      failed.map((claim) => claim.line),
      where,
    ).toEqual([NOT_TOLD, OBJECT]);
  });

  it("fails the same call when another person makes it", () => {
    const other = adultWho(false);
    const scene = structuredClone({
      ...call.scene,
      askerId: other,
    }) as ClaimScene;
    const mine = (line: { speakerId?: PersonId }) => {
      if (line.speakerId === call.scene.askerId) line.speakerId = other;
    };
    [...scene.talk.narration, scene.talk.open, scene.talk.state].forEach(
      (line) => line && mine(line),
    );
    const failed = failing(scene);
    const names = (key: string) =>
      READINGS[key]?.some(
        (piece) =>
          piece.restsOn &&
          "world" in piece.restsOn &&
          piece.restsOn.world === "chairs-the-party",
      );
    const opening = [
      ...scene.talk.narration,
      ...(scene.talk.open ? [scene.talk.open] : []),
    ].flatMap((line) => line.parts);
    expect(opening.some(names), `${where}: no line names the chair`).toBe(true);
    for (const key of opening.filter(names))
      expect(
        failed.map((claim) => claim.line),
        where,
      ).toContain(key);
  });

  it("fails a line nobody has read, one reworded since, and a statement put down as nothing", () => {
    const [key] = call.scene.talk.state.parts;
    const without = (pieces?: Readings[string]): Readings => ({
      ...READINGS,
      [key!]: pieces ?? [],
    });
    for (const pieces of [
      undefined,
      [{ words: "Some other words.", claimsNothing: "ask" }],
      READINGS[key!]!.map(({ words }) => ({ words, claimsNothing: "hunch" })),
    ])
      expect(
        failing(call.scene, without(pieces)).map((claim) => claim.line),
        where,
      ).toContain(key);
    const careless = {
      ...STAND_IN,
      [OBJECT]: [{ words: TEXT[OBJECT]!, claimsNothing: "feeling" }],
    };
    expect(
      failing(saidBy(adultWho(false)), careless).map((claim) => claim.line),
    ).toContain(OBJECT);
  });

  it("holds no reading that calls a statement nothing", () => {
    for (const piece of Object.values(READINGS).flat())
      if (piece.claimsNothing && piece.claimsNothing !== "question")
        expect(states(piece.words), piece.words).toBe(false);
  });

  it("does not take a plain statement for a feeling", () => {
    const scene = saidBy(adultWho(false));
    for (const words of [
      "Your brother died last night.",
      "Sam Ortiz left town on Tuesday.",
      "The meeting was canceled.",
      "Everybody voted against you.",
      "I chair the whole county.",
      "You promised me you would come.",
      "Last week you agreed to join us.",
    ]) {
      const state = { ...scene.talk.state, text: words };
      const failed = failing(
        { ...scene, talk: { ...scene.talk, state } },
        { ...STAND_IN, [AT_HOME]: [{ words, claimsNothing: "feeling" }] },
      );
      expect(
        failed.map((claim) => claim.text),
        words,
      ).toContain(words);
    }
  });

  it("lets a small detail through only with its record, and never for a thing the game keeps", () => {
    const scene = saidBy(adultWho(false));
    const words = "I still have the clipping in my wallet.";
    const state = { ...scene.talk.state, text: words };
    const fails = (piece: Partial<Readings[string][number]>) =>
      failing(
        { ...scene, talk: { ...scene.talk, state } },
        { ...STAND_IN, [AT_HOME]: [{ words, ...piece }] },
      ).some((claim) => claim.text === words);
    const home = { world: "lives-with-somebody" };
    expect(fails({ detailOf: home, kind: "savings" })).toBe(true);
    expect(fails({ detailOf: { fact: "no-such-fact" }, kind: "object" })).toBe(
      true,
    );
    expect(fails({ kind: "object" })).toBe(true);
    expect(fails({ detailOf: home, kind: "object" })).toBe(false);
    // A record that exists doesn't keep a promise, and a label doesn't make a death small.
    expect(fails({ promise: "lives-with-somebody" })).toBe(true);
    const claimed = (text: string) =>
      failing(
        {
          ...scene,
          talk: { ...scene.talk, state: { ...scene.talk.state, text } },
        },
        {
          ...STAND_IN,
          [AT_HOME]: [{ words: text, detailOf: home, kind: "small-talk" }],
        },
      ).some((claim) => claim.text === text);
    expect(claimed("Your mother died last night.")).toBe(true);
    expect(claimed("You owe the bank four thousand dollars.")).toBe(true);
    expect(claimed("You applied for the clerk job.")).toBe(true);
  });

  // These change the drawn world, so they come last.
  it("fails 'I got laid off' for somebody who made the decision or owned the business", () => {
    const { core } = call;
    const person = adultWho(false);
    const scene = saidBy(person);
    const words = "I got laid off.";
    const said = {
      ...scene,
      cause: { ...scene.cause, date: core.date },
      talk: { ...scene.talk, state: { ...scene.talk.state, text: words } },
    };
    const readings: Readings = {
      ...STAND_IN,
      [AT_HOME]: [{ words, restsOn: { world: "was-laid-off" } }],
    };
    const why = () =>
      failing(said, readings).find((claim) => claim.text === words)?.fails;
    const employer = [...core.organizations.values()].find(
      (row) => row.kind === "employer",
    )!;
    const changes = coreAPI(core).moduleState(JOBS_MODULE_ID).table("changes");
    const row = {
      id: "job-change:test:layoff",
      date: core.startedAt < core.date ? core.startedAt : "2025-01-01",
      personId: person,
      organizationId: employer.id,
      jobId: "job:test",
      kind: "layoff",
      reasonKey: "test",
    };
    changes.put({ ...row, decidedBy: employer.id });
    expect(why(), where).toBeUndefined();
    changes.put({ ...row, decidedBy: person });
    expect(why(), where).toMatch(/they decided it/);
    changes.put({ ...row, decidedBy: employer.id });
    const owners = coreAPI(core)
      .moduleState(BUSINESS_MODULE_ID)
      .table("owners");
    owners.put({ id: employer.id, ownerId: person, isOwner: true });
    expect(why(), where).toMatch(/they own/);
    // Handed on: the owner's row names the next person, and only the business
    // engine's own row of the hand-over still says whose it was.
    owners.put({ id: employer.id, ownerId: "somebody-else", isOwner: true });
    expect(why(), where).toBeUndefined();
    coreAPI(core)
      .moduleState(BUSINESS_MODULE_ID)
      .table("successions")
      .put({
        id: `succession:${employer.id}:${core.date}`,
        organizationId: employer.id,
        date: core.date,
        fromId: person,
        toId: "somebody-else",
        basis: "worker",
        cause: "stopped-working",
      });
    expect(why(), where).toMatch(/they owned it/);
  });

  it("fails the call once the caller has died", () => {
    call.core.people.get(call.scene.askerId)!.alive = false;
    expect(
      failing(call.scene).map((claim) => claim.fails),
      where,
    ).toContain(`${call.scene.askerId} is not alive to say it`);
  });
});

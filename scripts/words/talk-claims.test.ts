import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { ageOnDate, makeIsoDate } from "../../src/core2/kernel/dates";
import type { CoreState, PersonId } from "../../src/core2/types";
import { drawPlace } from "../core2-year/place";
import {
  playedTalks,
  READINGS,
  report,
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
  it("passes a talk whose claims are all on record, and names the records", () => {
    const claims = talkClaims(call.core, call.scene);
    expect(failing(call.scene), `${where}\n${report(claims)}`).toEqual([]);
    expect(claims.length).toBeGreaterThan(0);
    for (const claim of claims)
      expect(claim.recordIds.length, claim.words).toBeGreaterThan(0);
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
          "cause" in piece.restsOn &&
          piece.restsOn.cause === "chairId",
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
});

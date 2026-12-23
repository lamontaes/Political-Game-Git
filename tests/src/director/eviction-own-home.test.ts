/**
 * Only the people put out of a home say "we were evicted". The eviction's
 * record names them, and names apart the relatives who heard of it the same
 * day (`witnessIds`); the talk read either list as the speaker's own home. In
 * a place drawn from all 56 (GOLDEN_PATH_SEED pins it), an eviction written
 * as the housing engine writes one is told by the grown person it put out,
 * and not by a relative in another home who heard. A played year seldom holds
 * the second (none in twelve places drawn, half a year each), so the record is
 * written here through the core's own event writer. The person put out now
 * shares a home with someone who wasn't, and does not say "we" to them.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { applyCoreEvent } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { subjectsBetween } from "../../../src/director/conversation";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`a relative who heard of an eviction never tells it as their own (seed ${seed})`, () => {
  const place = drawPlace(seed, "eviction-own-home");
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const grown = (id: string) => {
    const person = core.people.get(id as PersonId);
    return !!person?.alive &&
      ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) >= 18
      ? person
      : undefined;
  };
  // Two grown relatives who live in different homes.
  const pair = [...core.people.values()]
    .filter((person) => grown(person.id))
    .flatMap((person) =>
      [...person.familyIds]
        .map(grown)
        .filter((kin) => kin && kin.householdId !== person.householdId)
        .flatMap((kin) =>
          [...core.households.get(person.householdId)!.memberIds]
            .filter((mate) => mate !== person.id && grown(mate))
            .map((mate) => ({ putOut: person, heard: kin!, mate })),
        ),
    )[0];
  expect(pair, `${where}: no relatives in two homes`).toBeDefined();
  const { putOut, heard, mate } = pair!;
  const id = `event:housing.eviction:test:${putOut.householdId}`;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "housing.eviction",
    personIds: [putOut.id],
    witnessIds: [heard.id],
    placeId: putOut.placeId,
    facts: { caseId: `test:${putOut.householdId}` },
    source: { tag: "ESTIMATED", citation: "test", asOf: core.date },
  } as Parameters<typeof applyCoreEvent>[1]);
  const tells = (speaker: PersonId, listener: PersonId) =>
    subjectsBetween(core, speaker, listener).filter(
      (subject) => subject.kind === "eviction",
    ).length;
  expect(
    tells(putOut.id, heard.id),
    `${where}: ${putOut.id} was put out and does not tell it`,
  ).toBe(1);
  expect(
    tells(heard.id, putOut.id),
    `${where}: ${heard.id} only heard of it and told it as their own home`,
  ).toBe(0);
  // Taken in by someone who was never put out: told to them as "I", not "we".
  const told = subjectsBetween(core, putOut.id, mate).find(
    (subject) => subject.kind === "eviction",
  );
  expect(told, `${where}: ${putOut.id} does not tell ${mate}`).toBeDefined();
  expect(
    [told!.facts.together?.text, told!.facts.alone?.text],
    `${where}: ${putOut.id} tells ${mate} that both of them were put out`,
  ).toEqual([undefined, "yes"]);
  process.stdout.write(
    `EVICTION HEARD ${where}: ${putOut.id} tells it, ${heard.id} does not\n`,
  );
}, 300_000);

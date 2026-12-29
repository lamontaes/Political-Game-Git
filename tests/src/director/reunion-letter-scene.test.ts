import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  daysBetweenText,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  FAMILY_CONTACT,
  FAMILY_GATHERING_MISSED,
} from "../../../src/core2/modules/kin-contact";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { letterFacts } from "../../../src/director/letter-facts";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { placeNameSaid } from "../../../src/core2/place-lookup";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const log = (note: string) => {
  if (process.env.SCENE_LOG)
    writeFileSync(process.env.SCENE_LOG, `${note}\n`, { flag: "a" });
  process.stdout.write(`${note}\n`);
};

it(`a relative's letter stages the writer and reader from the kin-contact record that wrote it (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const place = drawPlace(seed, "letter");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, director, playerId } = buildBenchWorld(
      place.seed,
      gameStartDate(),
      { twoLevel: true, placeKey: place.key },
    );
    const id = playerId as PersonId;
    director.watch(core, id);
    const book = director.ledger.people.get(id)!;
    const letters = () =>
      book.schedule.filter((row) =>
        row.bindings.some((bound) => bound.typeKey === "letter"),
      );
    for (let days = 0; days < 400 && letters().length < 4; days += 30)
      advanceCore(core, addDays(makeIsoDate(core.date), 30));
    expect(
      letters().length,
      `${where}: no letter in a played year`,
    ).toBeGreaterThan(0);
    for (const entry of letters()) {
      const moment = book.momentsById.get(entry.momentId)!;
      const record = core.durableLog.get(moment.causeId)!;
      expect(record.kind, where).toBe(FAMILY_CONTACT);
      const writerId = record.facts?.writerId as PersonId;
      const roles = entry.bindings.find((b) => b.typeKey === "letter")!.roles;
      expect(
        roles.find((r) => r.role === "writer")!.personIds,
        where,
      ).toContain(writerId);
      expect(
        roles.find((r) => r.role === "reader")!.personIds,
        where,
      ).toContain(id);
    }
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
it(`a letter's facts come from the world's own records in drawn places (seed ${seed})`, () => {
  setBookkeeping(false);
  const lines: string[] = [];
  const found = new Set<string>();
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const place = drawPlace(seed, `letter-facts:${attempt}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      advanceCore(core, addDays(makeIsoDate(core.date), 400));
      for (const recordId of [
        ...(core.logByKind.get(FAMILY_CONTACT) ?? []),
      ].sort()) {
        const record = core.durableLog.get(recordId);
        if (!record) continue;
        const [readerId, writerId] = record.personIds as PersonId[];
        const facts = letterFacts(
          core as CoreState,
          "letter",
          recordId,
          writerId!,
          readerId!,
          (key) => placeNameSaid(key as EntityId),
        );
        for (const [key, fact] of Object.entries(facts)) {
          // Each fact is cited to records that exist (a person, a place, a record).
          expect(
            fact.sourceRecordIds.length,
            `${where}: ${key}`,
          ).toBeGreaterThan(0);
          if (key === "missed-birthday") {
            const missed = core.durableLog.get(fact.sourceRecordIds[0]!);
            expect(missed?.kind, `${where}: ${key}`).toBe(
              FAMILY_GATHERING_MISSED,
            );
            expect(missed?.facts?.absentId, `${where}: ${key}`).toBe(writerId);
          }
          if (key === "birthday-near") {
            const writer = core.people.get(writerId!)!;
            const gap = daysBetweenText(
              record.date,
              `${record.date.slice(0, 4)}-${writer.birthDate.slice(5)}`,
            );
            expect(Math.abs(gap) < 400, `${where}: ${key}`).toBe(true);
          }
          if (!found.has(key)) {
            found.add(key);
            lines.push(
              `${where}: ${key} on ${recordId} (${fact.sourceRecordIds.join(", ")}) ${fact.text}`,
            );
          }
        }
      }
    }
    log(`LETTER FACTS\n${lines.join("\n")}`);
    expect(
      found.has("hometown") || found.has("nearby"),
      `no hometown or nearby (seed ${seed})`,
    ).toBe(true);
    expect(
      letterFacts(
        { people: new Map() } as never,
        "return",
        "cause",
        "a" as PersonId,
        "b" as PersonId,
        () => null,
      ),
    ).toEqual({});
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);

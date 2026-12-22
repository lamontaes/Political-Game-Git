import { afterAll, beforeAll, expect, it } from "vitest";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { parentsOf } from "../../../src/core2/family-origin";
import { gameStartDate } from "../../../src/core2/game-start";
import type { PersonId } from "../../../src/core2/types";
import {
  addressPartsOf,
  rememberedOf,
} from "../../../src/director/address-render";
import {
  WRITTEN_SCENES,
  WRITTEN_SPEECHES,
} from "../../../src/director/written/bank";
import {
  speechWhyNot,
  writtenSpeechOf,
} from "../../../src/director/written/speech";
import {
  replyInWritten,
  speechGiven,
  stageWritten,
  talkOf,
} from "../../../src/director/written/stage";

// Story's speech and talk, played in built worlds from one random count of
// forty (run 5b60489b). Manchester, New Hampshire (world 27) has a President who
// fits the speech and a boy whose mother is on record; Donahue, Iowa (world 3)
// has a President who doesn't.
const FITS = {
  seed: "ffc418c1e021bf57685427f45c60347b67d0db6c58f7a34d74e8e01ab1fe306f",
  placeKey: "3345140",
};
const speech = WRITTEN_SPEECHES[0]!;
const scene = WRITTEN_SCENES[0]!;

const was = setBookkeeping(false);
afterAll(() => setBookkeeping(was));

function lifeAt(at: { seed: string; placeKey?: string }) {
  const world = buildBenchWorld(at.seed, gameStartDate(), {
    twoLevel: true,
    // As a new game builds it: the town's last month runs first.
    warmUpDays: OPENING_WARMUP_DAYS,
    ...(at.placeKey ? { placeKey: at.placeKey } : {}),
    settings: { writtenSpeech: speech.id },
  });
  const player = new BenchPlayer(world.core, world.director);
  player.select(world.playerId!);
  return { ...world, player, playerId: world.playerId as PersonId };
}

let life: ReturnType<typeof lifeAt>;
beforeAll(() => {
  life = lifeAt(FITS);
}, 120_000);

it("gives the speech box by box in the writer's words", () => {
  const { core, director } = life;
  const story = director.ledger.opening!;
  expect(writtenSpeechOf(story.address.sentences)).toBe(speech.id);
  expect(story.address.parts).toHaveLength(speech.boxes.length);
  story.address.parts.forEach((part, at) => {
    const box = speech.boxes[at]!;
    expect([box.text, ...(box.swaps ?? []).map((row) => row.text)]).toContain(
      part,
    );
  });
  const record = core.durableLog.get(story.id)!;
  expect(addressPartsOf(record.facts)).toEqual(story.address.parts);
  expect(rememberedOf(record.facts)).toBe(speech.quote);
});

it("plays the talk the day after with a boy of the town and his mother, and keeps what was said", () => {
  const { core, director, player, playerId } = life;
  expect(stageWritten(core, director, playerId, scene.id)).toEqual({
    why: `not so here: ${scene.needs[0]}`,
  });
  let packet = player.advance("day").packet;
  while (packet.kind === "stop")
    packet = player.resume({ kind: "stop", pauseId: packet.pauseId }).packet;
  const staged = stageWritten(core, director, playerId, scene.id);
  expect(staged).toHaveProperty("momentId");
  const entry = director.ledger.people
    .get(playerId)!
    .schedule.find((row) => row.written)!;
  const { cast } = entry.written!;
  const boy = core.people.get(cast.boy!)!;
  const mother = core.people.get(cast.mother!)!;
  expect(boy.placeId).toBe(core.people.get(playerId)!.placeId);
  expect(boy.householdId).toBe(mother.householdId);
  expect(parentsOf(core, boy.id)).toContain(mother.id);
  expect(boy.looks.gender).toBe("male");
  expect(mother.looks.gender).toBe("female");

  const { boxes, start } = talkOf(core, playerId, entry);
  // Every box is the file's own line, whole, with only its slots filled.
  const pattern = (text: string) =>
    new RegExp(
      `^${text
        .split(/\{\w+\}/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join(".+")}$`,
    );
  for (const node of scene.nodes) {
    const box = boxes[node.id]!;
    if (node.text !== undefined) expect(box.text).toMatch(pattern(node.text));
    (node.replies ?? []).forEach((reply, at) =>
      expect(box.replies[at]!.text).toMatch(
        pattern(reply.text ?? (speech.heard[reply.heard!]![0] as string)),
      ),
    );
    expect(JSON.stringify(box)).not.toMatch(/\{\w+\}/);
  }
  // The first reply every time, to an ending that leaves something behind.
  const path: number[] = [];
  let at: string | null = start;
  while (at) {
    const box: (typeof boxes)[string] = boxes[at]!;
    if (box.replies.length) path.push(0);
    at = box.replies[0]?.next ?? box.next;
  }
  const id = replyInWritten(core, playerId, entry, path)!;
  const kept = core.durableLog.get(id)!;
  expect(kept.personIds).toEqual([playerId, cast.boy, cast.mother]);
  expect(kept.facts?.["part-boy"]).toBe(cast.boy);
  const ending = scene.nodes.find((node) => node.id === "e1")!;
  expect(JSON.parse(String(kept.facts?.records))).toEqual(ending.records);
  expect(replyInWritten(core, playerId, entry, [9])).toBeNull();
});

it("gives the usual address, and says why, where the speech isn't true", () => {
  const { core, director, playerId } = lifeAt({
    placeKey: "1921720",
    seed: "74104fdec56bc19d22b936d3dda515714ed2240d235618b2555942f6b41141bf",
  });
  expect(speechGiven(director)).toBeNull();
  expect(director.ledger.opening!.address.parts.length).toBeGreaterThan(0);
  expect(speechWhyNot(core, speech.id)).toBe("the President isn't Democratic");
  expect(stageWritten(core, director, playerId, scene.id)).toEqual({
    why: "the President hasn't given a written speech",
  });
}, 120_000);

import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { PersonId } from "../../../src/core2/types";
import {
  hearAtDoor,
  heardAtDoorsBefore,
} from "../../../src/director/talk-heard";
import {
  wordSceneMove,
  type BankPart,
  type SceneMove,
} from "../../../src/english/scene-talk-words";

// A door keeps only the lines the player read as heard (the CTO, Dec 22, 2026: every line of every
// branch was marked, so two or three outings used up the bank and one line opened three doors of
// nine at Oak Bluffs, Massachusetts). The player knocks through the game's own routes and takes the
// first reply each time.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const OUTINGS = 30;
const MAX_DRAWS = 6;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  query: Record<string, string> = {},
): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(`${route}?${new URLSearchParams(query)}`, "http://bench"),
    { developer: true },
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  const body = text ? JSON.parse(text) : null;
  if (reply.status !== 200) throw new Error(`${route}: ${text}`);
  return body;
}

/** The door moment a stop belongs to, when it is one. */
function doorStop(packet: Json | null, me: PersonId): string | undefined {
  if (packet?.kind !== "stop") return undefined;
  const book = benchWorld().director!.ledger.people.get(me)!;
  const text = JSON.stringify(packet);
  return book.schedule.find(
    (row) =>
      text.includes(row.momentId) &&
      book.momentsById
        .get(row.momentId)
        ?.label.startsWith("circumstance:door-"),
  )?.momentId;
}

const partsOf = (lines: readonly Json[]) =>
  lines.flatMap((line) => line.parts as string[]);

/** Plays a door to its end by the first reply each time; the pieces and words read, and every piece the scene held. */
async function play(momentId: string) {
  const { talk, narration } = await ask("GET", "/api/story", { momentId });
  const read = new Set<string>();
  const words: string[] = [];
  const see = (lines: readonly Json[], said = true) => {
    partsOf(lines).forEach((part) => read.add(part));
    if (said) words.push(...lines.map((line) => line.text as string));
  };
  const held = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const row = value as Json;
    if (Array.isArray(row.parts) && typeof row.text === "string")
      partsOf([row]).forEach((part) => held.add(part));
    Object.values(row).forEach(walk);
  };
  walk(talk.tree);
  // The arrival line of a scene with no narration of its own is the place's, not the talk's to choose.
  const own = (narration as Json[]).filter(
    (line) =>
      !(line.parts as string[]).some((part) =>
        part.startsWith("scene-words.arrival-"),
      ),
  );
  see([...own, ...talk.opening]);
  const path: number[] = [];
  let node = talk.tree as Json | null;
  while (node) {
    see(node.lines);
    see(
      node.replies.map((row: Json) => row.line),
      false,
    );
    if (node.end?.close) see([node.end.close]);
    const reply = node.replies[0];
    if (!reply) break;
    path.push(0);
    await ask("POST", "/api/story/reply", { momentId, path: path.join(".") });
    words.push(reply.line.text);
    node = reply.next;
  }
  return { read, held, words };
}

it(`a door keeps what the player read, and nothing else (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `door-lines-read:${draw}`);
      const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}, place seed ${place.seed}`;
      let filingId: string;
      try {
        await ask("POST", "/api/newlife", {
          seed: place.seed,
          placeKey: place.key,
        });
        const { races } = await ask("GET", "/api/government/local-races");
        const race = (races as Json[]).find((row) => row.mayAnnounce);
        if (!race) throw new Error("no race to announce for");
        filingId = (
          await ask("POST", "/api/announce", { contestId: race.contestId })
        ).filing.id;
      } catch (error) {
        passed.push(`${where}: ${String(error)}`);
        continue;
      }
      const core = () => benchWorld().core!;
      const me = core().playerId!;
      const readSoFar = new Set<string>();
      const unread = new Set<string>();
      const said = new Map<string, number>();
      const opened: string[] = [];
      for (let outing = 0; outing < OUTINGS; outing += 1) {
        const day = await ask("POST", "/api/campaign/day", {
          filingId,
          kind: "canvass",
        });
        let packet = day.packet as Json | undefined;
        const goOn = async () => {
          packet = (
            await ask("POST", "/api/resume", { pauseId: packet!.pauseId })
          ).packet;
        };
        while (packet?.kind === "stop" && !doorStop(packet, me)) await goOn();
        const momentId = doorStop(packet ?? null, me);
        if (momentId) {
          const door = await play(momentId);
          door.read.forEach((part) => readSoFar.add(part));
          door.held.forEach((part) => unread.add(part));
          for (const text of new Set(door.words))
            said.set(text, (said.get(text) ?? 0) + 1);
          opened.push(`${core().date}: ${door.words.join(" / ")}`);
          const kept = heardAtDoorsBefore(
            core(),
            me,
            addDays(makeIsoDate(core().date), 1),
          );
          expect(
            [...kept.keys()].sort(),
            `${where}, ${core().date}: kept as heard`,
          ).toEqual([...readSoFar].sort());
        }
        while (packet?.kind === "stop") await goOn();
        ({ packet } = await ask("POST", "/api/advance", { mode: "day" }));
        while (packet?.kind === "stop") await goOn();
      }
      const again = [...said].filter(([, times]) => times > 1);
      process.stdout.write(
        `DOOR-LINES (GOLDEN_PATH_SEED=${seed}) ${where}: ${opened.length} doors, ${said.size} lines, ${again.length} said again\n${opened.join("\n")}\nsaid again: ${again.map(([text, times]) => `${times} x ${text}`).join(" | ") || "none"}\n`,
      );
      const never = [...unread].filter((part) => !readSoFar.has(part));
      if (opened.length < 2 || !never.length) {
        passed.push(`${where}: ${opened.length} doors`);
        continue;
      }
      return;
    }
    expect.fail(`No drawn place had two doors: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

it(`a line read on two days waits behind the one read between them (seed ${seed})`, async () => {
  const place = drawPlace(seed, "door-line-read-twice");
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}, place seed ${place.seed}`;
  let { packet: open } = await ask("POST", "/api/newlife", {
    seed: place.seed,
    placeKey: place.key,
  });
  while (open?.kind === "stop")
    ({ packet: open } = await ask("POST", "/api/resume", {
      pauseId: open.pauseId,
    }));
  const core = benchWorld().core!;
  const me = core.playerId!;
  const move: SceneMove = {
    step: "state",
    move: "tell-test",
    role: "asker",
    purpose: "door-test",
    key: "routine",
  };
  const parts = ["twice", "between"].map((key): BankPart => ({
    key,
    text: `Line ${key}.`,
    uses: [
      {
        subject: "scene",
        purpose: "door-test",
        step: "state",
        move: "tell-test",
        role: "asker",
      },
    ],
  }));
  /** The line the next door opens with, of the two that fit there. */
  const next = () => {
    const worded = wordSceneMove({
      move,
      facts: {},
      seed: place.seed,
      speakerId: me,
      traits: {},
      momentKey: "door",
      said: new Set(),
      options: { parts, lastRead: heardAtDoorsBefore(core, me, core.date) },
    });
    return worded && "pieceKey" in worded ? worded.pieceKey : undefined;
  };
  for (const key of ["twice", "between", "twice"]) {
    hearAtDoor(core, me, [key], `door:${core.date}`);
    const day = core.date;
    // A stop on the way (a scene, a meeting) is answered by going on.
    while (core.date === day) {
      let { packet } = await ask("POST", "/api/advance", { mode: "day" });
      while (packet?.kind === "stop")
        ({ packet } = await ask("POST", "/api/resume", {
          pauseId: packet.pauseId,
        }));
    }
  }
  expect(next(), where).toBe("between");
  process.stdout.write(`DOOR-LINE-TWICE ${where}, ${core.date}: ${next()}\n`);
}, 600_000);

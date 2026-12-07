import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { partiesHere, partyTie } from "../../../src/core2/elections-reads";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

// Talking with someone in a scene is meeting them (CTO, Dec 3, on SL14: "the
// same door as meetAtMeeting, so it's one rule"). Before, the party's welcome
// played face to face with the chair and the player still didn't know the
// chair (St. Charles, Virginia, world seed 1f9a3509…), so the party's ask to
// run, which goes only to a member who knows the chair, never reached a new
// player.
//
// Through the bench's own routes, in drawn places: a new life joins a party
// through dev mode's own join, and the welcome's stop is played with its
// first replies, as the page plays it. A party with no chair in the town has
// no one to welcome the player, and a welcome the board leaves to the Journal
// is not played; either life is passed over by name.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const LIVES = 1;
const MAX_DRAWS = 8;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  body?: unknown,
): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: true },
    body === undefined ? "" : JSON.stringify(body),
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, ...(text ? JSON.parse(text) : {}) };
}
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

/** A staged scene is played as the page plays it: the first reply each turn. */
async function playStory(momentId: string): Promise<Json | undefined> {
  const story = await ask("GET", `/api/story?${q({ momentId })}`);
  const talk = story.talk;
  if (!talk) return undefined;
  const path: number[] = [];
  let node = talk.tree as Json | null;
  for (let turn = 0; node && turn < 40; turn += 1) {
    const replies = (node.replies ?? []) as Json[];
    if (!replies.length) {
      node = node.branches?.[0]?.node ?? null;
      continue;
    }
    path.push(0);
    node = replies[0]!.next;
  }
  const replied = await ask(
    "POST",
    `/api/story/reply?${q({ momentId, typeKey: String(talk.typeKey), path: path.join(".") })}`,
  );
  return { typeKey: talk.typeKey, status: replied.status };
}

it(`a played scene meets the person in it (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passedOver: string[] = [];
    let kept = 0;
    for (let draw = 0; kept < LIVES && draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `scene-meets:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const made = await ask(
        "POST",
        `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
      );
      expect(made.status, where).toBe(200);
      const me = benchWorld().core!.playerId as PersonId;
      await ask("POST", `/api/play?${q({ id: me })}`);
      await ask("POST", "/api/advance?mode=day");
      const joined = await ask("POST", "/api/dev/scene-trace/force", {
        typeKey: "party-welcome",
      });
      const api = coreAPI(benchWorld().core! as never);
      const tie = partyTie(api as never, me) as Json | null;
      const party = (partiesHere(api as never) as Json[]).find(
        (row) => row.id === tie?.partyId,
      );
      const chairId = party?.leaderId as PersonId | undefined;
      if (joined.status !== 200 || !chairId) {
        passedOver.push(
          `${where}: ${joined.status !== 200 ? `no join (${joined.error ?? joined.status})` : `the ${party?.name ?? "party"} has no chair here`}`,
        );
        continue;
      }
      // The welcome's stop is the open one on the player's clock.
      const open = (benchWorld() as Json).player?.packet?.stop?.modules ?? [];
      const welcome = (open as Json[]).find(
        (row) => row.kind === "interrupt" && row.recordId,
      );
      const played = welcome
        ? await playStory(String(welcome.recordId))
        : undefined;
      if (played?.typeKey !== "party-welcome") {
        // The board weighs the welcome against the day's other moments and
        // may leave it to the Journal (outscored): that life is passed over.
        const entry = benchWorld()
          .director!.ledger.people.get(me)
          ?.schedule.find((row) =>
            row.bindings.some((b) => b.typeKey === "party-welcome"),
          );
        passedOver.push(
          `${where}: the welcome did not stage (${entry ? `${entry.outcome}${(entry as Json).board?.cut ? `, ${(entry as Json).board.cut}` : ""}` : "never scheduled"})`,
        );
        continue;
      }
      expect(played.status, where).toBe(200);
      kept += 1;
      expect(
        benchWorld().core!.people.get(me)!.knownIds.has(chairId),
        `${where}: after the welcome, the player knows the ${party!.name} chair`,
      ).toBe(true);
      process.stdout.write(
        `SCENE-MEETS ${where}: ${party!.name} chair ${chairId} known after the welcome\n`,
      );
    }
    expect(
      kept,
      `lives with a chair to welcome the player; passed over: ${passedOver.join("; ")}`,
    ).toBe(LIVES);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

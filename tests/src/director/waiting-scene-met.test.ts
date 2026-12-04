import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { areaQuestion } from "../../../src/core2/modules/public-action";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

// A scene that waits for the player and another person to be in one place
// (`next-together`: an invitation to a cause, a mentor's advice, an apology
// owed) plays when the player meets them: a talk opened with them shows that
// scene in place of the plain talk, once (director-a-waiting-scene-is-never-
// played, fix 3; Reader's R4, #11349). Before, nothing opened such a scene,
// and it closed as a journal line when its open days ran out.
//
// A drawn life finds such a scene in about one life in eight, so the test
// builds its case in the world it draws (CTO, Dec 3, on #11355: "build the
// waiting scene in a constructed world in the test itself"): someone the
// player knows, living apart, shares their cause with the player, the same
// `cause.shared` record the public-action and drives engines write, and the
// day is played. If the director plays that invitation at once or leaves it
// out, the life is passed over by name; else the player opens a talk with
// that person through the bench's own route.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const MAX_DRAWS = 4;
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
async function playStory(momentId: string): Promise<Json> {
  const story = await ask("GET", `/api/story?${q({ momentId })}`);
  const talk = story.talk;
  if (!talk) return { status: story.status };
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
  return ask(
    "POST",
    `/api/story/reply?${q({ momentId, typeKey: String(talk.typeKey), path: path.join(".") })}`,
  );
}

/** Each stop the day makes is met: its scene played, then passed. */
async function meetStops(body: Json): Promise<void> {
  for (let n = 0; n < 50; n += 1) {
    if (body.pollingPlace || body.candidateMorning) {
      await ask("POST", "/api/polling-place/leave");
      body = await ask("POST", "/api/advance?mode=day");
      continue;
    }
    if (body.packet?.kind !== "stop") return;
    for (const row of (body.packet.stop?.modules ?? []) as Json[])
      if (row.kind === "interrupt" && row.recordId)
        await playStory(String(row.recordId));
    body = await ask(
      "POST",
      `/api/resume?${q({ kind: "stop", pauseId: String(body.packet.pauseId ?? "") })}`,
    );
  }
}

async function day(): Promise<void> {
  const advanced = await ask("POST", "/api/advance?mode=day");
  await meetStops(
    advanced.status === 200
      ? advanced
      : { packet: (benchWorld() as Json).player?.packet },
  );
}

/** The person the player is closest to among those who know them and live apart. */
function friendApart(core: CoreState, me: PersonId): PersonId | undefined {
  const mine = core.people.get(me)!;
  let best: { id: PersonId; strength: number } | undefined;
  for (const key of core.relationshipsByPerson.get(me) ?? []) {
    const tie = core.relationships.get(key);
    if (!tie) continue;
    const other = (tie.actorId === me ? tie.otherId : tie.actorId) as PersonId;
    const person = core.people.get(other);
    if (!person?.alive || person.householdId === mine.householdId) continue;
    const strength = Number((tie as Json).strength ?? 0);
    if (!best || strength > best.strength) best = { id: other, strength };
  }
  return best?.id;
}

it(`a scene waiting on someone plays when the player talks to them (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passedOver: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `waiting-met:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const made = await ask(
        "POST",
        `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
      );
      expect(made.status, where).toBe(200);
      const core = () => benchWorld().core! as CoreState;
      const me = core().playerId as PersonId;
      await ask("POST", `/api/play?${q({ id: me })}`);
      await day();
      const friend = friendApart(core(), me);
      if (!friend) {
        passedOver.push(`${where}: the player knows no one living apart`);
        continue;
      }
      const causeId = `cause.shared:waiting-met:${friend}:${me}`;
      const api = coreAPI(core());
      // Felt as the drives engine's share act is felt by the one told, at a
      // drive's full strength (`share-drive` in src/core2/modules/drives.ts).
      const impulse = api.parameter("causeShareImpulseScale");
      api.emit({
        id: causeId,
        date: core().date,
        kind: "cause.shared",
        personIds: [friend],
        witnessIds: [me],
        placeId: core().people.get(friend)!.placeId,
        // The question a town presses when its health goes badly, as the
        // public-action engine's invitation names it (`inviteThePlayer`).
        topic: areaQuestion("health") ?? "health",
        desiredChange: "enact",
        stressImpulse: impulse,
        moodImpulse: -impulse,
        facts: { area: "health" },
        source: {
          tag: "SOURCED",
          asOf: core().date,
          citation: "A friend shares their cause with the player (test case).",
        },
      });
      await day();
      const today = core().date;
      const waiting = benchWorld()
        .director!.ledger.people.get(me)
        ?.schedule.find(
          (entry) =>
            entry.outcome === "scene-waiting" &&
            !entry.stop &&
            entry.bindings.some(
              (row) =>
                row.typeKey === "cause-invite" &&
                row.presentIds.includes(friend) &&
                row.openUntil >= today,
            ),
        );
      if (!waiting) {
        const entry = benchWorld()
          .director!.ledger.people.get(me)
          ?.schedule.find((row) => row.momentId.includes(causeId));
        passedOver.push(
          `${where}: the invitation from ${friend} did not wait on them (${entry ? `${entry.outcome}, ${entry.bindings.map((row) => row.typeKey).join("+") || "no scene"}, ${JSON.stringify({ board: (entry as Json).board, closed: (entry as Json).closed, cut: (entry as Json).cut })}` : "never staged"})`,
        );
        continue;
      }
      const opened = await ask(
        "POST",
        `/api/talk/open?${q({ otherId: friend })}`,
      );
      expect(
        opened.sceneMomentId,
        `${where}, ${today}: a talk with ${friend} opens the invitation waiting on them`,
      ).toBe(waiting.momentId);
      const replied = await playStory(waiting.momentId);
      expect(replied.status, where).toBe(200);
      // Once: a second talk with them is the plain talk.
      const again = await ask(
        "POST",
        `/api/talk/open?${q({ otherId: friend })}`,
      );
      expect(again.sceneMomentId, where).toBeUndefined();
      await ask("POST", "/api/talk/leave");
      await day();
      process.stdout.write(
        `WAITING-MET ${where}: the invitation from ${friend} staged ${waiting.date}, met ${today}; passed over: ${passedOver.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(
      `no life kept the invitation waiting: ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

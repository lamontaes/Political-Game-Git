/**
 * A yes to a party's meeting makes the meeting happen: the clock stops at its
 * hour, the chair meets the player at the door, and they are among the people
 * in the room. The Calendar holds the plan, and lets them change their mind
 * until the day; not going stops nothing. Played through the bench's own
 * routes in places drawn from all 56 (GOLDEN_PATH_SEED pins the seed).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  PARTY_MEETING_INVITED,
  partiesHere,
  partyMeetings,
} from "../../../src/core2/modules/parties";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
/** The two committees meet monthly: the first invitation's meeting is inside this. */
const DAYS = 70;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(method: string, route: string): Promise<Json> {
  const reply = await benchRequest(method, new URL(route, "http://bench"), {
    developer: false,
  });
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  const body = text ? (JSON.parse(text) as Json) : {};
  return Array.isArray(body)
    ? { status: reply.status, body }
    : { status: reply.status, ...body };
}
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

interface Played {
  typeKey: string;
  date: string;
  minute: number;
  words: string[];
}

/** Plays a stop's scene to its end; the reply named by `move` is taken whenever it is offered. */
async function play(momentId: string, move: string): Promise<string[] | null> {
  const story = await ask("GET", `/api/story?${q({ momentId })}`);
  if (!story.talk) return null;
  const words: string[] = [
    ...(story.narration as Json[]).map((line) => String(line.text)),
    ...(story.talk.opening as Json[]).map((line) => String(line.text)),
  ];
  const path: number[] = [];
  let node = story.talk.tree as Json | null;
  while (node) {
    words.push(...((node.lines ?? []) as Json[]).map((l) => String(l.text)));
    const replies = (node.replies ?? []) as Json[];
    if (!replies.length) break;
    const at = Math.max(
      0,
      replies.findIndex((r) => (r.line?.move ?? r.move) === move),
    );
    path.push(at);
    words.push(String(replies[at]!.line?.text ?? replies[at]!.text));
    node = replies[at]!.next ?? null;
  }
  const said = await ask(
    "POST",
    `/api/story/reply?${q({ momentId, typeKey: String(story.talk.typeKey), path: path.join(".") })}`,
  );
  expect(said.status, words.join(" / ")).toBe(200);
  return [String(story.talk.typeKey), ...words];
}

/** One day lived, every stop met; what the party's scenes said and when. */
async function day(move: string, played: Played[]): Promise<void> {
  let body = await ask("POST", "/api/advance?mode=day");
  for (let n = 0; n < 50; n += 1) {
    if (body.pollingPlace || body.candidateMorning) {
      await ask("POST", "/api/polling-place/leave");
      body = await ask("POST", "/api/advance?mode=day");
      continue;
    }
    if (body.packet?.kind !== "stop") return;
    const at = body.packet.at as { date: string; minuteOfDay: number };
    for (const row of (body.packet.stop?.modules ?? []) as Json[]) {
      if (row.kind !== "interrupt" || !row.recordId) continue;
      const words = await play(String(row.recordId), move);
      if (words && /^party-/.test(words[0]!))
        played.push({
          typeKey: words[0]!,
          date: at.date,
          minute: at.minuteOfDay,
          words: words.slice(1),
        });
    }
    body = await ask(
      "POST",
      `/api/resume?${q({ pauseId: String(body.packet.pauseId ?? "") })}`,
    );
  }
}

async function life(label: string, switches = false) {
  const place = drawPlace(seed, label);
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}, place seed ${place.seed}`;
  const made = await ask(
    "POST",
    `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
  );
  expect(made.status, `${where}: ${JSON.stringify(made).slice(0, 200)}`).toBe(
    200,
  );
  const core = benchWorld().core! as CoreState;
  const me = core.playerId as PersonId;
  await ask("POST", `/api/play?${q({ id: me })}`);
  // A player with no party is asked by the party they lean to; one who
  // switches joins the other.
  const asked = [...core.durableLog.values()].find(
    (event) => event.kind === PARTY_MEETING_INVITED,
  )?.facts?.partyId;
  const party = [...partiesHere(coreAPI(core))]
    .filter((row) => !switches || row.id !== asked)
    .sort((a, b) => b.share - a.share || a.id.localeCompare(b.id))[0]!;
  const joined = await ask(
    "POST",
    `/api/party/join?${q({ partyId: party.id })}`,
  );
  expect(joined.status, where).toBe(200);
  const meetings = async () =>
    (
      (await ask("GET", `/api/calendar?${q({ id: me })}`)).items as Json[]
    ).filter((item) =>
      partiesHere(coreAPI(core)).some(
        (row) => row.id === item.attend?.officeId,
      ),
    );
  const planned = async () => {
    const [own, ...more] = await meetings();
    expect(more, `${where}: one party's meeting`).toEqual([]);
    if (own)
      expect(own.attend.officeId, `${where}: ${own.line}`).toBe(party.id);
    return own;
  };
  return { core, me, party, where, asked, planned };
}

it("a yes holds the clock at the meeting's hour, with the chair at the door", async () => {
  setBookkeeping(false);
  try {
    // A town where the other party asked first.
    let made = await life("party-meeting-happens:yes:0", true);
    for (let n = 1; n < 12 && !made.asked; n += 1)
      made = await life(`party-meeting-happens:yes:${n}`, true);
    const { core, me, party, where, asked, planned } = made;
    expect(asked, `${where}: asked by the other party first`).toBeTruthy();
    await planned();
    const played: Played[] = [];
    let plan: Json | undefined;
    for (
      let n = 0;
      n < DAYS &&
      !played.some(
        (row) => row.typeKey === "party-welcome" && row.minute === 1140,
      );
      n += 1
    ) {
      await day("agree", played);
      plan ??= (await planned())?.attend?.marked ? await planned() : undefined;
    }
    console.log(where, JSON.stringify(played, null, 1), plan?.line);
    expect(
      played.some((row) => row.typeKey === "party-meeting-invite"),
      `${where}: invited`,
    ).toBe(true);
    expect(plan?.line, `${where}: on the Calendar by its whole name`).toMatch(
      /part(y|ido)/i,
    );
    const door = played.find(
      (row) => row.typeKey === "party-welcome" && row.date === plan!.date,
    );
    expect(door, `${where}: met at the door on ${plan!.date}`).toBeTruthy();
    expect(door!.minute, `${where}: at the meeting's hour`).toBe(1140);
    expect(door!.words.join(" "), where).not.toMatch(
      /office open|across the desk|just joined|come to the next meeting/i,
    );
    await day("agree", played);
    const meeting = partyMeetings(coreAPI(core), party.id).find(
      (row) => row.date === plan!.date,
    );
    expect(meeting?.attendeeIds, `${where}: in the room`).toContain(me);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

it("a yes taken back on the Calendar keeps the player home, with no stop", async () => {
  setBookkeeping(false);
  try {
    const { core, me, party, where, planned } = await life(
      "party-meeting-happens:changed",
    );
    const played: Played[] = [];
    let plan: Json | undefined;
    for (let n = 0; n < DAYS; n += 1) {
      await day("agree", played);
      const now = await planned();
      if (now?.attend.marked && !plan) {
        plan = now;
        const off = await ask(
          "POST",
          `/api/meeting/attend?${q({ officeId: party.id, date: now.date, attend: "false" })}`,
        );
        expect(off.status, where).toBe(200);
        expect((await planned())?.attend.marked, where).toBe(false);
      }
      if (plan && core.date > plan.date) break;
    }
    expect(plan, `${where}: a plan to take back`).toBeTruthy();
    expect(
      played.filter(
        (row) => row.typeKey === "party-welcome" && row.date === plan!.date,
      ),
      `${where}: nobody at the door`,
    ).toEqual([]);
    const meeting = partyMeetings(coreAPI(core), party.id).find(
      (row) => row.date === plan!.date,
    );
    expect(meeting, `${where}: the meeting was held`).toBeTruthy();
    expect(meeting!.attendeeIds, where).not.toContain(me);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

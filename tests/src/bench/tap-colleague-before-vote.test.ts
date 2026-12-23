import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  billOf,
  memberKey,
  memberPosition,
  members,
} from "../../../src/core2/modules/legislature";
import {
  isOutsideOffice,
  officeById,
  servingTerms,
} from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";
import { leaveAll } from "../../support/office-play";

// A mayor and the council, in the room where the vote is (Dec 22). A mayor with no seat has a member carry
// the bill; the meeting that takes it up holds the clock for them, and a tap on a member who has not voted yet
// opens the ask for that vote. Before, the meeting passed without them and nobody in it could be talked to. A
// council member's own bill opens the same ask. Everything goes through the routes the screen uses.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
/** A city past this takes minutes to build, and its council works the same way. */
const LARGEST = 40_000;
const MOST_DAYS = 60;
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
  return { status: reply.status, body: text ? JSON.parse(text) : null };
}

/** Plays day by day until a meeting with one of these bills on its agenda holds the clock; its scene, or null. */
async function toTheMeeting(bills: ReadonlySet<string>): Promise<Json | null> {
  const core = benchWorld().core!;
  const start = Date.parse(core.date);
  let packet: Json | undefined;
  let passed: string | undefined;
  for (let guard = 0; guard < 4_000; guard += 1) {
    if ((Date.parse(core.date) - start) / 86_400_000 > MOST_DAYS) return null;
    if (packet?.kind === "stop") {
      const held = (packet.stop.modules as Json[]).some(
        (row) => row.reasonKey === "office-day.meeting",
      );
      if (held) {
        const scene = (await ask("GET", "/api/meeting")).body;
        if (
          (scene?.items as Json[] | undefined)?.some(
            (item) => bills.has(item.billId) && item.status === "drafted",
          )
        )
          return scene;
      }
      // A stop that Continue does not pass is left to the character; the rest
      // are not, so the meeting ahead is never answered before it comes.
      if (packet.pauseId === passed)
        leaveAll({ core: core as CoreState, personId: core.playerId! });
      passed = packet.pauseId;
    }
    const next =
      packet?.kind === "stop"
        ? await ask("POST", "/api/resume", { pauseId: packet.pauseId })
        : await ask("POST", "/api/advance", { mode: "day" });
    if (next.status !== 200) throw new Error(JSON.stringify(next.body));
    packet = next.body.packet;
  }
  throw new Error(
    `The days did not pass: ${core.date}, ${JSON.stringify(packet).slice(0, 600)}`,
  );
}

/** The people in the room who can be tapped, the player left out. */
const tappable = (scene: Json): Json[] =>
  (scene.people as Json[]).filter(
    (row) => row.talkable && row.personId !== benchWorld().core!.playerId,
  );

for (const role of ["mayor", "council"] as const)
  it(`a ${role} asks a member for a vote at the meeting that takes the bill up (seed ${seed})`, async () => {
    const was = setBookkeeping(false);
    const passed: string[] = [];
    try {
      for (let draw = 0; draw < DRAWS; draw += 1) {
        const purpose = `tap-colleague:${role}:${draw}`;
        const { seed: worldSeed } = drawPlace(seed, purpose);
        const place = drawPlace(
          seed,
          purpose,
          (key) => (placePopulation(key, worldSeed) ?? LARGEST) < LARGEST,
        );
        const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}, place seed ${place.seed}`;
        const made = await ask("POST", "/api/newlife", {
          seed: place.seed,
          placeKey: place.key,
        });
        if (made.status !== 200) {
          passed.push(`${where}: ${JSON.stringify(made.body)}`);
          continue;
        }
        const core = benchWorld().core!;
        const api = coreAPI(core);
        const term = servingTerms(api).find((row) => {
          const office = officeById(api, row.officeId);
          return (
            !!row.personId &&
            office?.kind === role &&
            !isOutsideOffice(api, office)
          );
        });
        if (!term) {
          passed.push(`${where}: no ${role}`);
          continue;
        }
        const me = term.personId!;
        expect((await ask("POST", "/api/play", { id: me })).status).toBe(200);
        const { body: seat } = await ask("GET", "/api/seat", { id: me });
        const body = (seat.bodies as Json[]).find((row) =>
          role === "mayor" ? row.byRequest : row.officeId === term.officeId,
        );
        if (!body) {
          passed.push(`${where}: the ${role} has no council to send a bill to`);
          continue;
        }
        const sent = new Set<string>();
        for (const item of (body.menus as Json[])
          .flatMap((menu) => menu.items as Json[])
          .filter((row) => row.question && row.allowed)
          .slice(0, 6)) {
          const reply = await ask("POST", "/api/seat/act", {
            kind: "draft",
            officeId: body.officeId,
            question: item.question,
            value: "1",
          });
          const billId = reply.body?.asked?.billId ?? reply.body?.id;
          if (reply.status === 200 && billId) sent.add(billId);
        }
        if (!sent.size) {
          passed.push(`${where}: nobody would carry a bill`);
          continue;
        }
        const scene = await toTheMeeting(sent);
        if (!scene) {
          passed.push(
            `${where}: no meeting took a bill up in ${MOST_DAYS} days`,
          );
          continue;
        }
        const open = tappable(scene);
        const seated = new Set(
          members(api, body.officeId as string).map(memberKey),
        );
        for (const person of open)
          expect(seated.has(person.personId), `${where}: a member`).toBe(true);
        if (!open.length) {
          passed.push(`${where}, ${core.date}: nobody there can be asked`);
          continue;
        }
        const other = open[0]!.personId as string;
        const earlier = new Set(core.durableLog.keys());
        await ask("GET", "/api/meeting");
        expect(
          [...core.durableLog.values()]
            .filter((event) => !earlier.has(event.id))
            .map((event) => `${event.kind} ${event.id}`),
          `${where}: looking writes nothing`,
        ).toEqual([]);
        const { body: opened } = await ask("POST", "/api/talk/open", {
          otherId: other,
        });
        expect(opened?.sceneMomentId, `${where}: the ask opens`).toBeTruthy();
        const momentId = opened.sceneMomentId as string;
        // The sponsor's own count may have asked them about another bill the evening before.
        const asks = [...core.durableLog.values()].filter(
          (event) =>
            !earlier.has(event.id) &&
            event.kind === "vote-ahead" &&
            event.facts?.askedId === other &&
            event.facts?.askerId === me,
        );
        expect(asks, `${where}: one ask goes on the record`).toHaveLength(1);
        const bill = billOf(api, String(asks[0]!.facts!.billId));
        expect(sent.has(bill.id), where).toBe(true);
        const { body: story } = await ask("GET", "/api/story", { momentId });
        // It plays in the council's own room, not at home.
        expect(story.backdrop, where).toEqual(scene.backdrop);
        const said = [
          ...story.narration,
          ...story.talk.opening,
          ...story.talk.tree.lines,
          ...(story.talk.tree.replies as Json[]).map((row) => row.line),
        ].map((line: Json) => line.text as string);
        const words = said.join(" ");
        expect(words, where).toContain(bill.number);
        // The vote is today and they are already in the room together.
        expect(words, where).not.toMatch(
          /tomorrow|evening before|looking for|knocks|catches you/i,
        );
        const before = memberPosition(api, bill.id, other).total;
        // The player takes the first reply at each turn, to the end.
        const path: number[] = [];
        let node = story.talk.tree as Json | null;
        while (node?.replies?.length) {
          path.push(0);
          said.push(node.replies[0].line.text);
          const reply = await ask("POST", "/api/story/reply", {
            momentId,
            typeKey: story.talk.typeKey,
            path: path.join("."),
          });
          expect(reply.status, where).toBe(200);
          node = node.replies[0].next;
          for (const line of (node?.lines ?? []) as Json[])
            said.push(line.text);
          if (node?.end?.close) said.push(node.end.close.text);
        }
        const after = memberPosition(api, bill.id, other).total;
        // Back in the meeting, and the same person has no small talk to offer about nothing.
        const { body: back } = await ask("GET", "/api/meeting");
        expect(back?.id, where).toBe(scene.id);
        process.stdout.write(
          `TAP-COLLEAGUE ${role} ${where}, ${core.date}, seated ${scene.seated}, ${open.length} to tap, ${back.people.length} in the room; ${bill.number} position ${before} then ${after}\n  ${said.join("\n  ")}\n  passed over: ${passed.join("; ") || "none"}\n`,
        );
        return;
      }
      expect.fail(`No drawn place had such a vote: ${passed.join("; ")}`);
    } finally {
      setBookkeeping(was);
    }
  }, 900_000);

import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { daysBetween, makeIsoDate } from "../../../src/core2/kernel/dates";
import { petitionOf } from "../../../src/core2/elections-reads";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import directorData from "../../../src/director/data/director.json" with { type: "json" };
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";

// Thirty days of door knocking in a row (owner, Oct 27: "a short scene at 1 or 2 doors, maybe
// sometimes it's uneventful"; Nov 14: "maybe sometimes no scenes"). The doors' spacing and the
// season's cap decide which outings have scenes; one that does has one or two, and the two
// residents never say the same sentence. Before, every outing stopped the clock and every door that
// opened could be walked up to.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const OUTINGS = 30;
const MAX_DRAWS = 6;
const EVERY = directorData.parameters.directorCircumstanceDoorEveryDays.value;
const CAP = SITUATION_LIBRARY.scheduling.seasonCap.value;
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

/** The label of the moment a stop belongs to, when it is a door's. */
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

/** Every sentence the resident may say in their scene, as the screen gets it. */
async function sentences(momentId: string, me: string): Promise<string[]> {
  const { talk } = await ask("GET", "/api/story", { momentId });
  const said = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    const row = value as Json;
    if (
      typeof row.text === "string" &&
      row.speakerId &&
      row.speakerId !== me &&
      row.role !== "narrator"
    )
      for (const text of row.text.split(/(?<=[.!?])\s+/)) said.add(text);
    Object.values(row).forEach(walk);
  };
  walk(talk);
  return [...said];
}

it(`thirty outings: some with no scene, the rest with one or two (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `doors-days:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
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
      const me = benchWorld().core!.playerId!;
      const tally: { on: string; opened: number; scenes: number }[] = [];
      const words: string[] = [];
      for (let outing = 0; outing < OUTINGS; outing += 1) {
        const on = benchWorld().core!.date;
        const day = await ask("POST", "/api/campaign/day", {
          filingId,
          kind: "canvass",
        });
        const people = ((day.scene?.people ?? []) as Json[]).filter(
          (row) => row.reason !== "you",
        );
        const open = people.filter((row) => row.talkable);
        // Another scene may hold the clock before the door's: the player plays that one first.
        let packet = day.packet as Json | undefined;
        const goOn = async () => {
          packet = (
            await ask("POST", "/api/resume", { pauseId: packet!.pauseId })
          ).packet;
        };
        while (packet?.kind === "stop" && !doorStop(packet, me)) await goOn();
        const first = doorStop(packet ?? null, me);
        const at = `${where}, ${on}`;
        if (!first) expect(open, `${at}: nobody to walk up to`).toEqual([]);
        expect(open.length, `${at}: one more at most`).toBeLessThan(2);
        const said: string[][] = [];
        if (first) {
          said.push(await sentences(first, me));
          if (open[0]) {
            await goOn();
            const { sceneMomentId } = await ask("POST", "/api/talk/open", {
              otherId: open[0].personId,
            });
            expect(sceneMomentId, at).toBeTruthy();
            const { place } = await ask("GET", "/api/story", {
              momentId: sceneMomentId,
            });
            expect(place, `${at}: the street stays`).toBe(day.scene.place);
            said.push(await sentences(sceneMomentId, me));
            expect(
              said[1]!.filter((text) => said[0]!.includes(text)),
              `${at}: both said`,
            ).toEqual([]);
          }
          words.push(
            `${on}: ${said.map((row) => row.slice(0, 2).join(" ")).join(" || ")}`,
          );
        }
        tally.push({ on, opened: people.length, scenes: said.length });
        // On to the next morning, past whatever else the day holds: a door never comes back by itself.
        while (packet?.kind === "stop") await goOn();
        ({ packet } = await ask("POST", "/api/advance", { mode: "day" }));
        while (packet?.kind === "stop") {
          expect(
            doorStop(packet, me),
            `${at}: a door scene the day after`,
          ).toBeUndefined();
          await goOn();
        }
      }
      const petition = petitionOf(coreAPI(benchWorld().core!), filingId);
      const count = (scenes: number) =>
        tally.filter((row) => row.scenes === scenes).length;
      process.stdout.write(
        `DOORS-DAYS (GOLDEN_PATH_SEED=${seed}) ${where}: ${OUTINGS} outings, ${count(0)} with no scene, ${count(1)} with one, ${count(2)} with two; ${petition ? `its petition needs ${petition.needed}` : "no petition"}\n${tally.map((row) => `${row.on} opened ${row.opened}, scenes ${row.scenes}`).join("\n")}\n${words.join("\n")}\npassed over: ${passed.join("; ") || "none"}\n`,
      );
      if (!count(2)) {
        passed.push(`${where}: no outing with a second door`);
        continue;
      }
      const lively = tally.filter((row) => row.scenes);
      expect(count(0), where).toBeGreaterThan(0);
      expect(lively.length, `${where}: the season's cap`).toBeLessThanOrEqual(
        CAP,
      );
      lively
        .slice(1)
        .forEach((row, n) =>
          expect(
            daysBetween(makeIsoDate(lively[n]!.on), makeIsoDate(row.on)),
            `${where}: ${lively[n]!.on} to ${row.on}`,
          ).toBeGreaterThanOrEqual(EVERY),
        );
      return;
    }
    expect.fail(`No drawn place had a pair of doors: ${passed.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

// @vitest-environment node
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { coreAPI } from "../../../src/core2/state";

// A party's invitation and a campaign's ask to volunteer wait on the player. Both arrive here by
// ordinary days, and each is answered by the press the screen makes.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
// Campaigns ask only where a race is being run this year, so other draws are passed by.
const DRAWS = 40;
const DAYS = 60;

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: true,
  });
  const body = JSON.parse(String(reply.body));
  expect(reply.status, `${method} ${path}: ${body?.error}`).toBeLessThan(400);
  return body;
};

const nextDay = async () => {
  let { packet } = await ask("POST", "/api/advance?mode=day");
  for (let stop = 0; stop < 20 && packet?.kind === "stop"; stop += 1)
    ({ packet } = await ask(
      "POST",
      `/api/resume?kind=stop&pauseId=${packet.pauseId}`,
    ));
};

const row = (moduleId: string, table: string, match: Record<string, string>) =>
  coreAPI(benchWorld().core!)
    .moduleState(moduleId)
    .table(table)
    .rows()
    .find((held) =>
      Object.entries(match).every(
        ([key, value]) => (held as Record<string, unknown>)[key] === value,
      ),
    ) as unknown as Record<string, unknown>;

it(`the player's yes and no to an invitation and to a volunteer ask are kept (draw ${seed})`, async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "player-asks-"));
  const answered = new Map<string, string>();
  const passedOver: string[] = [];
  const wanted = 4;
  for (let draw = 0; draw < DRAWS && answered.size < wanted; draw += 1) {
    const life = await ask("POST", `/api/newlife?seed=${seed}-${draw}`);
    const me = benchWorld().player!.personId!;
    const where = `${life.placeName}, seed ${seed}-${draw}`;
    const year = benchWorld().core!.date.slice(0, 4);
    const { races } = await ask("GET", "/api/government/local-races");
    if (
      !races.some((race: { electionDate: string }) =>
        race.electionDate.startsWith(year),
      )
    ) {
      passedOver.push(`${where} (no race this year)`);
      continue;
    }
    // This life says yes to the first kind it has not said yes to, else no.
    for (let day = 0; day < DAYS; day += 1) {
      const { meetings, volunteer } = await ask("GET", "/api/asks");
      for (const [kind, found] of [
        ["meeting", meetings[0]],
        ["volunteer", volunteer[0]],
      ] as const) {
        if (!found) continue;
        const move = answered.has(`${kind}:agree`) ? "decline" : "agree";
        if (answered.has(`${kind}:${move}`)) continue;
        const left = await ask(
          "POST",
          `/api/asks/answer?${new URLSearchParams({ id: found.id, move })}`,
        );
        expect(
          [...left.meetings, ...left.volunteer].map((held) => held.id),
          `${where}: still waiting after ${move}`,
        ).not.toContain(found.id);
        const yes = move === "agree";
        if (kind === "meeting")
          expect(
            row("core2-parties-v1", "playerAttends", {
              id: found.id.slice(
                "party-meeting-invited:".length,
                found.id.lastIndexOf(":"),
              ),
            }).answer,
            where,
          ).toBe(yes ? "yes" : "no");
        else {
          // The ask answered, out of however many campaigns have asked.
          const held = coreAPI(benchWorld().core!)
            .moduleState("core2-campaigns-v1")
            .table("volunteerAsks")
            .rows()
            .find((each) =>
              found.id.startsWith(`volunteer-asked:${each.id}:`),
            ) as unknown as Record<string, unknown>;
          expect(held.personId, where).toBe(me);
          expect(held.answer, where).toBe(yes ? "yes" : "no");
          const campaign = row("core2-campaigns-v1", "campaigns", {
            filingId: String(held.filingId),
          });
          expect(
            (campaign.volunteerIds as string[]).includes(me),
            `${where}: on the volunteers after ${move}`,
          ).toBe(yes);
        }
        answered.set(`${kind}:${move}`, where);
      }
      if (answered.size === wanted) break;
      // One yes and one no of each kind come from different lives.
      if (meetings.length + volunteer.length === 0) await nextDay();
      else break;
    }
    passedOver.push(where);
  }
  process.stdout.write(
    `${[...answered].map(([k, v]) => `${k} in ${v}`).join("; ")}\n`,
  );
  expect(
    [...answered.keys()].sort(),
    `passed over: ${passedOver.join("; ")}`,
  ).toEqual([
    "meeting:agree",
    "meeting:decline",
    "volunteer:agree",
    "volunteer:decline",
  ]);
}, 900_000);

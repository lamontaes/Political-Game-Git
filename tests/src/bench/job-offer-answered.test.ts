// @vitest-environment node
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";

// A player who applies for work can take the job an employer offers them, from the Jobs page's own
// press. The offer once waited for a scene to answer it in, so with no scene nobody could be hired.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
const DAYS = 45;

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

it(`a player offered a job is hired when they take it, and the employer keeps looking when they don't (draw ${seed})`, async () => {
  process.env.OCD_SAVE_DIR = mkdtempSync(join(tmpdir(), "job-offer-"));
  const passedOver: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const life = await ask("POST", `/api/newlife?seed=${seed}-${draw}`);
    const me = benchWorld().player!.personId!;
    const where = `${life.placeName}, seed ${seed}-${draw}`;
    const player = () => benchWorld().core!.people.get(me)!;
    let refused: string | undefined;
    for (let day = 0; day < DAYS && !player().jobId; day += 1) {
      const { openings } = await ask("GET", `/api/openings?id=${me}`);
      for (const row of openings)
        if (!row.applied)
          await ask("POST", `/api/job/apply?position=${row.recordId}`);
      const [offer] = await ask("GET", "/api/job/offers");
      if (offer) {
        expect(offer.from.name.trim(), `${where}: who offered it`).not.toBe("");
        expect(offer.hourlyMinor, where).toBeGreaterThan(0);
        // The first is turned down, so both answers are the player's own.
        const take = refused ? "1" : "0";
        await ask(
          "POST",
          `/api/job/answer?offerId=${offer.offerId}&take=${take}`,
        );
        expect(await ask("GET", "/api/job/offers"), where).toEqual([]);
        if (!refused) {
          expect(player().jobId, `${where}: hired after a no`).toBeUndefined();
          refused = offer.offerId;
        } else {
          expect(player().jobId, `${where}: took it, no job`).toBeDefined();
          process.stdout.write(
            `${where}: turned down ${refused}, hired as ${offer.title}; passed over: ${passedOver.join("; ") || "none"}\n`,
          );
          return;
        }
      }
      await nextDay();
    }
    passedOver.push(`${where}: ${refused ? "one offer" : "no offer"}`);
  }
  throw new Error(`Nobody was offered two jobs: ${passedOver.join("; ")}`);
}, 900_000);

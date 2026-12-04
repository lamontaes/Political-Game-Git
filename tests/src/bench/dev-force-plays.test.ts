/**
 * A forced scene plays the way a met one does (Reader R4, the Story lead's SL5 three strikes).
 * Dev mode's force route (`POST /api/dev/scene-trace/force`) is the road's `--force` pass: it causes
 * a scene's record, then the player's own advance and resume play it. Before, the route released
 * the player's clock (`DevMode.advance`), the director left the scene's stop on a clock nobody held,
 * and `BenchPlayer.advance` refused ("Player stop clock cannot cross an unresolved stop"); a `wait`
 * kind never caused its record at all. Now each kind below is forced through the bench's own
 * handler, in a drawn life, and its scene is read as the play page reads it (`GET /api/story`).
 *
 * The kinds: the concession call (`race-lost`, the count's own result), family filing, the party
 * welcome, and `return` (a record kind the director binds the moment it is written). The mentor's
 * advice is not here: its scene is cut by the director's board ("no-room", src/director/board.ts:844:
 * rank 5 of the life's pace of 4), and its timing is `next-together`, which `registerWaiting` never
 * opens (src/director/ledger.ts:2090; pool item director-a-waiting-scene-is-never-played, fix 3).
 * A drawn place may not hold a kind's case (a player too young to file anywhere, a race the votes
 * win, a family filing in a life with no other adult at home, whom the filing's stake is read from:
 * src/director/family-stake.ts): the draw moves to the next place and names each place passed over
 * and why (a place that cannot start a life, with every adult in group quarters, is one of them).
 * Set `R4_SEED` to replay one run's places.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { benchRequest, benchWorld } from "../../../src/bench/handler";

// A family filing needs a life with another adult at home whose stake in the race the records
// give (about one place in five held it across the seeds run), so it draws on its own, further.
const KINDS = ["return", "party-welcome", "race-lost"] as const;
const FAMILY = ["family-filing"] as const;
const MOST_DRAWS = Number(process.env.R4_DRAWS ?? 14);
const MOST_FAMILY_DRAWS = Number(process.env.R4_FAMILY_DRAWS ?? 36);
const SEED = process.env.R4_SEED ?? randomBytes(8).toString("hex");

interface Packet {
  readonly kind?: string;
  readonly pauseId?: string;
  readonly stop?: {
    readonly modules?: readonly {
      readonly recordId: string;
      readonly hold?: boolean;
    }[];
  };
}
interface Body {
  readonly packet?: Packet;
  readonly opened?: boolean;
  readonly staged?: boolean;
  readonly recipe?: string;
  readonly why?: string;
  readonly error?: string;
  readonly narration?: readonly unknown[];
  readonly talk?: unknown;
  readonly speech?: unknown;
}
const ask = async (
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: Body | null }> => {
  const reply = await benchRequest(
    method,
    new URL(path, "http://bench"),
    { developer: true },
    body === undefined ? "" : JSON.stringify(body),
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return {
    status: reply.status,
    json: text ? (JSON.parse(text) as Body) : null,
  };
};
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

async function playKinds(
  kinds: readonly string[],
  mostDraws: number,
  purpose: string,
): Promise<void> {
  setBookkeeping(false);
  const played = new Map<string, string>();
  const passedOver: string[] = [];
  for (let draw = 0; draw < mostDraws && played.size < kinds.length; draw++) {
    const place = drawPlace(draw === 0 ? SEED : `${SEED}:${draw}`, purpose);
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    const born = await ask(
      "POST",
      `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
    );
    if (born.status !== 200) {
      // A place with no adult living in a household (all in group quarters, Cameron Colony, South
      // Dakota) cannot start a life: it is passed over by name, as every other missing case is.
      passedOver.push(
        `${where}: no new life: ${born.json?.error ?? `status ${born.status}`}`,
      );
      continue;
    }
    const playerId = benchWorld().core!.playerId!;
    expect(
      (await ask("POST", `/api/play?${q({ id: playerId })}`)).status,
      where,
    ).toBe(200);
    // A day lived, as the road lives its first.
    let packet = (await ask("POST", "/api/advance?mode=day")).json?.packet;
    for (let stops = 0; packet?.kind === "stop" && stops < 20; stops++)
      packet = (
        await ask(
          "POST",
          `/api/resume?${q({ kind: "stop", pauseId: packet.pauseId ?? "" })}`,
        )
      ).json?.packet;
    for (const kind of kinds) {
      if (played.has(kind)) continue;
      if (kind === "family-filing") {
        // The relative who asks is cast from the household's other adults (the stake is read from
        // their money and the filer's time); a life with none has no such scene to play.
        const core = benchWorld().core!;
        const me = core.people.get(playerId as never)!;
        const adults = [
          ...(core.households.get(me.householdId)?.memberIds ?? []),
        ]
          .map((id) => core.people.get(id))
          .filter(
            (row) =>
              row &&
              row.alive &&
              row.id !== me.id &&
              row.birthDate <=
                `${Number(core.date.slice(0, 4)) - 18}${core.date.slice(4)}`,
          );
        if (adults.length === 0) {
          passedOver.push(
            `${where}: family-filing skipped, no other adult in the player's household`,
          );
          continue;
        }
      }
      const forced = await ask("POST", "/api/dev/scene-trace/force", {
        typeKey: kind,
      });
      if (forced.status !== 200) {
        passedOver.push(
          `${where}: ${kind} refused: ${forced.json?.error ?? `status ${forced.status}`}`,
        );
        continue;
      }
      // The road's own sequence: the forced scene's stop is open, else one day on the player's own
      // advance reaches it. On main this advance refuses: the player's clock cannot cross the stop.
      let open = benchWorld().player?.packet as Packet | undefined;
      if (open?.kind !== "stop") {
        const day = await ask("POST", "/api/advance?mode=day");
        if (day.status !== 200) {
          passedOver.push(
            `${where}: ${kind} forced (${forced.json?.recipe}), then the player's advance failed: ${day.json?.error ?? `status ${day.status}`}`,
          );
          continue;
        }
        open = benchWorld().player?.packet as Packet | undefined;
      }
      if (open?.kind !== "stop") {
        passedOver.push(
          `${where}: ${kind} forced (${forced.json?.recipe}), no stop opened: ${forced.json?.why ?? "none staged"}; filed ${JSON.stringify((forced.json as { filed?: unknown })?.filed ?? null)}`,
        );
        continue;
      }
      const book = benchWorld().director!.ledger.people.get(playerId as never)!;
      const moment = (open.stop?.modules ?? []).find((stop) =>
        book.schedule.some(
          (row) =>
            row.momentId === stop.recordId &&
            row.bindings.some((bound) => bound.typeKey === kind),
        ),
      );
      expect(
        moment,
        `${where}: the open stop is not for ${kind}: ${JSON.stringify(open.stop?.modules)}`,
      ).toBeTruthy();
      // It plays: the play page's own read of the scene returns its words.
      const story = await ask(
        "GET",
        `/api/story?${q({ momentId: moment!.recordId })}`,
      );
      expect(story.status, `${where}: ${kind} scene`).toBe(200);
      expect(
        !!story.json?.talk ||
          !!story.json?.speech ||
          (story.json?.narration?.length ?? 0) > 0,
        `${where}: ${kind} scene had no words`,
      ).toBe(true);
      played.set(kind, where);
      // The road answers the stop and goes on.
      let next = (
        await ask(
          "POST",
          `/api/resume?${q({ kind: "stop", pauseId: open.pauseId ?? "" })}`,
        )
      ).json?.packet;
      for (let stops = 0; next?.kind === "stop" && stops < 20; stops++)
        next = (
          await ask(
            "POST",
            `/api/resume?${q({ kind: "stop", pauseId: next.pauseId ?? "" })}`,
          )
        ).json?.packet;
    }
  }
  process.stdout.write(
    `forced kinds played (R4_SEED=${SEED}):\n${kinds.map((kind) => `  ${kind}: ${played.get(kind) ?? "NOT PLAYED"}`).join("\n")}\npassed over:\n${passedOver.map((line) => `  ${line}`).join("\n")}\n`,
  );
  expect(
    kinds.filter((kind) => !played.has(kind)),
    `kinds never played in ${mostDraws} drawn places (R4_SEED=${SEED}); passed over:\n${passedOver.join("\n")}`,
  ).toEqual([]);
}

it("a forced kind plays through the player's own advance: the concession call and the party welcome", async () => {
  await playKinds(KINDS, MOST_DRAWS, "r4");
}, 1_800_000);

it("a forced family filing plays through the player's own advance", async () => {
  await playKinds(FAMILY, MOST_FAMILY_DRAWS, "r4-family");
}, 2_700_000);

/**
 * Opening the News page never changes who follows a paper or a station. Two
 * copies of one drawn town are lived the same way through the bench's own
 * routes: in one the player opens News before the first day and every day
 * after, in the other never. A reader of each kind of outlet dies on the first
 * evening in both, so an audience picked by whoever looks first keeps them in
 * one copy and not in the other. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { followersOf, outletsHere } from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAYS = 9;

const ask = (method: string, path: string) =>
  benchRequest(method, new URL(path, "http://bench"), { developer: true });

it("opening the News page, or never opening it, gives every outlet the same audience", async () => {
  const place = drawPlace(seed, "news-page-changes-no-audience");
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  process.stdout.write(`NEWS AND AUDIENCES ${where}\n`);
  let dying: readonly string[] | undefined;

  const live = async (openNews: boolean) => {
    const built = await ask(
      "POST",
      `/api/build?seed=${encodeURIComponent(place.seed)}&place=${place.key}`,
    );
    expect(built.status, where).toBe(200);
    const world = benchWorld();
    const core = world.core!;
    const api = coreAPI(core);
    const me = [...core.people.values()].find((p) => p.alive)!.id;
    world.player!.select(me);
    const news = async () => {
      if (!openNews) return;
      for (const page of ["home", "follows"])
        expect(
          (await ask("GET", `/api/news/${page}?id=${me}`)).status,
          where,
        ).toBe(200);
      expect((await ask("GET", `/api/news?id=${me}`)).status, where).toBe(200);
    };
    await news();
    if (!dying) {
      const staff = new Set(
        outletsHere(api).flatMap((o) => [
          o.ownerId,
          o.headId,
          ...o.reporterIds,
        ]),
      );
      dying = outletsHere(api).flatMap((o) => {
        const reader = followersOf(api, o.id).findLast(
          (id) => id !== me && !staff.has(id),
        );
        return reader ? [reader] : [];
      });
    }
    for (const id of dying) api.updatePerson(id, { alive: false });
    const lists = () =>
      Object.fromEntries(
        outletsHere(api).map((o) => [o.id, followersOf(api, o.id)]),
      );
    const seen: Record<string, ReturnType<typeof lists>> = {};
    for (let day = 1; day <= DAYS; day += 1) {
      const before = core.date;
      for (let tries = 0; core.date === before; tries += 1) {
        expect(tries, `${where}: stuck on ${before}`).toBeLessThan(20);
        const moved = await ask("POST", "/api/advance?mode=day");
        expect(moved.status, `${where}: ${String(moved.body)}`).toBe(200);
      }
      await news();
      if (day === 3 || day === DAYS) seen[core.date] = lists();
    }
    return seen;
  };

  const opened = await live(true);
  expect(dying!.length, `${where}: readers to lose`).toBeGreaterThan(0);
  const never = await live(false);
  expect(Object.keys(opened), where).toEqual(Object.keys(never));
  expect(opened, where).toEqual(never);
  // The press did settle its audiences in between: the dead are gone by then.
  const last = Object.values(never).at(-1)!;
  for (const id of dying!)
    for (const list of Object.values(last))
      expect(list, `${where}: ${id} still follows`).not.toContain(id);
}, 600_000);

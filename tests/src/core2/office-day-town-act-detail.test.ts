/**
 * O7: every town office-day act's `detail` is one short key from
 * `TOWN_ACT_DETAILS`, with no JSON and no free English like "before the start".
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { officeActsOf } from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const VALID = new Set<string>([
  "before-start",
  "0",
  "attend:items",
  "yes",
  "no",
  "abstain",
  "for",
  "against",
  "stop-off",
  "sign:yes",
  "veto:yes",
  "item-veto:yes",
]);
const OFFICE_DAY_KINDS = new Set([
  "attend",
  "vote",
  "speak",
  "absent",
  "sign",
  "veto",
  "item-veto",
]);
const MAX_DRAWS = 12;

it("writes only TOWN_ACT_DETAILS short keys with no JSON for town office-day acts in a drawn place", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "o7-town-act-detail");
    const world = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);

    const localHolders = [
      ...new Set(
        townSeats(api)
          .filter(
            (s) =>
              s.office.level !== "state" &&
              s.office.level !== "federal" &&
              s.holder?.personId,
          )
          .map((s) => s.holder!.personId!),
      ),
    ];
    if (localHolders.length === 0) {
      passedOver.push(`${place.name} (${placeSeed}): no local officeholders`);
      continue;
    }

    const checked: { kind: string; detail: string }[] = [];
    for (const holderId of localHolders) {
      for (const act of officeActsOf(api, holderId)) {
        const fromOfficeDay =
          OFFICE_DAY_KINDS.has(act.kind) ||
          act.recordId.endsWith(":before-start") ||
          act.recordId.startsWith("state-of-the-city:");
        if (!fromOfficeDay) continue;
        expect(
          act.detail,
          `${place.name} (${placeSeed}): JSON brace/bracket in ${act.kind} detail "${act.detail}"`,
        ).not.toMatch(/[{[\]}"]/);
        expect(
          VALID.has(act.detail),
          `${place.name} (${placeSeed}): unexpected town act detail "${act.detail}" for ${act.kind} (${act.recordId})`,
        ).toBe(true);
        checked.push({ kind: act.kind, detail: act.detail });
      }
    }

    if (checked.length === 0) {
      passedOver.push(`${place.name} (${placeSeed}): no town office-day acts`);
      continue;
    }

    witnessed = `${place.name} (seed ${placeSeed}): ${checked.length} town office-day acts checked across ${localHolders.length} local officials (details: ${[...new Set(checked.map((c) => c.detail))].join(", ")})`;
  }

  process.stdout.write(
    `O7 witnessed: ${witnessed ?? "none"}\n` +
      (passedOver.length
        ? `O7 passed over:\n  ${passedOver.join("\n  ")}\n`
        : ""),
  );
  expect(
    witnessed,
    `No drawn place with town office-day acts found in ${MAX_DRAWS} draws. Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 180_000);

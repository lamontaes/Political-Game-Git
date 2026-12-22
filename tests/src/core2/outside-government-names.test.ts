import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { outsideGovernment } from "../../../src/core2/outside-governments";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import type { CoreAPI } from "../../../src/core2/types";

// A government that keeps no treasury here pays people and takes taxes too, so people can say its name: a
// town's, a county's or a state's, never its key.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`every government outside the world has the name people say (seed ${seed})`, () => {
  const names: Record<string, string> = {};
  const api = {
    state: { organizations: new Map(), date: "2025-01-20" },
    stopgap: () => {},
    addOrganization: (row: { placeId: string; name: string }) => {
      names[row.placeId] = row.name;
    },
  } as unknown as CoreAPI;
  for (let draw = 0; draw < 5; draw += 1) {
    const { key } = drawPlace(seed, `outside-government:${draw}`);
    const town = corePlaceByKey(key)!;
    const state = town.stateJurisdictionKey!;
    outsideGovernment(api, `place:${key}`);
    outsideGovernment(api, state);
    expect(names[`place:${key}`]).toBe(
      town.formalName ?? town.displayName.split(",")[0],
    );
    expect(names[state]).toMatch(/^[A-Z][a-z]/);
  }
  outsideGovernment(api, "county:04003");
  expect(names["county:04003"]).toBe("Cochise County");
  process.stdout.write(`GOVERNMENTS ${JSON.stringify(names)}\n`);
  expect(() => outsideGovernment(api, "place:0000000")).toThrow(
    "No government place:0000000.",
  );
});

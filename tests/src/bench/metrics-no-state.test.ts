// A town whose state is not found fails out loud. The page once left the state unnamed and
// showed a second "United States" with the state's figures on it.
import { describe, expect, it, vi } from "vitest";
import { metricsView } from "../../../src/bench/metrics";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import type * as PlaceLookup from "../../../src/core2/place-lookup";
import type { CoreState } from "../../../src/core2/types";

vi.mock("../../../src/core2/place-lookup", async (actual) => ({
  ...(await actual<typeof PlaceLookup>()),
  corePlaceStateIdentities: () => [],
}));

describe("Metrics for a town with no state on record", () => {
  it("throws and names the town", () => {
    // Gracey, Kentucky. The lookup fails before any record is read.
    const place = corePlaceByKey("2132032")!;
    expect(() =>
      metricsView({} as CoreState, place.context.jurisdiction.id),
    ).toThrow(`No state for the place "${place.displayName}".`);
  });
});

/**
 * Three slot fills the CTO found wrong in Story's prison visit (Dec 10, 11:54
 * p.m., on #11689): a person's own bail is said to the dollar, not "about
 * $2,500"; a release this year or next is said without the year; and a town
 * said again in a scene set elsewhere (a jail, a letter) keeps its name,
 * where in town "in {place}." said again is "here.".
 */
import { describe, expect, it } from "vitest";
import { shortAfterSaid } from "../../../src/director/scene-talk";
import { spokenDateNear } from "../../../src/director/words";
import { moneyExactSaid, moneySaid } from "../../../src/english/count-words";

describe("scene fills", () => {
  it("says a person's own bail to the dollar, with cents only when there are some", () => {
    expect(moneySaid(250_000)).not.toBe("$2,500");
    expect(moneyExactSaid(250_000)).toBe("$2,500");
    expect(moneyExactSaid(250_050)).toBe("$2,500.50");
    expect(moneyExactSaid(1_234_500)).toBe("$12,345");
  });

  it("says a release this year or next without the year, and further off with it", () => {
    expect(spokenDateNear("2026-03-17", "2025-01-20")).toBe("March 17");
    expect(spokenDateNear("2025-09-01", "2025-01-20")).toBe("September 1");
    expect(spokenDateNear("2027-03-17", "2025-01-20")).toBe("March 17, 2027");
  });

  it("keeps a town's name said again where the scene is not set in it", () => {
    const town = { text: "Moapa Town", sourceRecordIds: ["3248000"] };
    const said = ["I'll wait for trial at home in Moapa Town."];
    const inTown = shortAfterSaid({ place: town }, said);
    expect(inTown.place?.tails?.length).toBeGreaterThan(0);
    const away = shortAfterSaid({ place: { ...town, elsewhere: true } }, said);
    expect(away.place?.tails).toBeUndefined();
    expect(away.place?.text).toBe("Moapa Town");
  });
});

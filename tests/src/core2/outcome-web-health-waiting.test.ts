/**
 * The health links that wait, each with the one reason it cannot reach a
 * person's records yet (web-health-waiting-links-named). Each is on the
 * unwired list under its outcome's own open row, the health engine's stopgap
 * names it, and the reason holds in the code: no engine records the outcome,
 * the link has no size (or about zero), or its cause is not recorded on the person. The
 * day an engine reads any of these outcomes, or an unsized link gets a size,
 * this test fails and says to wire the link.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import unwired from "../../../src/core2/data/outcome-web/unwired.json" with { type: "json" };
import { STOPGAPS as stopgaps } from "../../../src/core2/stopgaps";
import { WEB_LINKS } from "../../../src/core2/outcome-web-model";

const WAITING = {
  /** The outcome is no engine's record: a child's asthma, Part D spending, a birth weight. */
  "SG-EW-HEALTH-condition-record": [
    "gas-hookup-ban-to-child-asthma",
    // drug-negotiation-to-out-of-pocket is read by the medical bills now (medical-bills.ts), so it no longer waits.
    "water-violations-to-infant-health",
  ],
  /** No researched size the game can apply (a link about zero is graded not applicable and is not listed). */
  "SG-EW-HEALTH-unsized-links": [
    "congestion-to-premature-births",
    "heat-to-deaths",
    "eviction-to-hospital-visits",
  ],
  /** The cause is the person's own history, which no record keeps. */
  "SG-EW-HEALTH-person-level": [
    "coverage-to-catastrophic-bills",
    "coverage-to-depression",
    "child-food-stamps-to-adult-health",
    "eitc-to-low-birthweight",
  ],
} as const;

const link = (key: string) => WEB_LINKS.find((row) => row.key === key)!;
const rows = (unwired as { links: { link: string; stopgapId: string }[] })
  .links;

/** Engine code and data: every source file under src/core2 but tests and the web's own generated files. */
function sources(dir = "src/core2"): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return path === "src/core2/data/outcome-web" ||
        path === "src/core2/data/stopgaps"
        ? []
        : sources(path);
    return /\.(ts|json)$/.test(path) && !path.endsWith(".test.ts")
      ? [path]
      : [];
  });
}
const SOURCES = sources().map((path) => ({
  path,
  text: readFileSync(path, "utf8"),
}));

/** The engine files that name an outcome: the day one does, it reads it. */
function readersOf(
  outcome: string,
  files: readonly { path: string; text: string }[] = SOURCES,
): string[] {
  return files
    .filter((file) => file.text.includes(`"${outcome}"`))
    .map((file) => file.path);
}

describe("health links that wait, and why", () => {
  for (const [stopgapId, keys] of Object.entries(WAITING))
    for (const key of keys)
      it(`${key} waits on ${stopgapId}`, () => {
        // The unwired list files it under its outcome's own open row, which the
        // list's writer makes (scripts/outcome-web/write-unwired.ts) and which
        // names the link; the health engine's stopgap keeps the reason.
        const filed = rows.find((row) => row.link === key)?.stopgapId;
        expect(filed, `${key} in unwired.json`).toBe(
          `SG-WEB-unread-${link(key).to.replaceAll(".", "-")}`,
        );
        const rowOf = (id: string | undefined) =>
          (
            stopgaps as { id: string; status?: string; whatItFakes?: string }[]
          ).find((one) => one.id === id)!;
        expect(rowOf(filed).status, filed).toBe("open");
        expect(rowOf(filed).whatItFakes, filed).toContain(key);
        const row = rowOf(stopgapId);
        // Open, or dropped by the Nov 10 stand-in triage (the estimate stays).
        expect(["open", "resolved"], stopgapId).toContain(row.status);
        expect(row.whatItFakes, stopgapId).toContain(`(${key})`);
        const web = link(key);
        if (stopgapId === "SG-EW-HEALTH-unsized-links")
          // No size, or one the research finds about zero.
          expect(
            web.size === null || Math.abs(web.size ?? 0) < 1e-9,
            `${key}: size ${web.size}; wire it`,
          ).toBe(true);
        // For every waiting link: no engine code or data names the outcome.
        // The day one reads it, wire the link.
        expect(
          readersOf(web.to),
          `${key}: an engine reads ${web.to}; wire it`,
        ).toEqual([]);
      });

  // The medical-debt link no longer waits (health-medical-debt-record): the
  // coverage engine's bills read its outcome where the share sent to
  // collections is decided, it is off the unwired list, and the stopgap it
  // waited on is resolved.
  it("medicaid-expansion-to-medical-debt is read by the medical bills", () => {
    const outcome = link("medicaid-expansion-to-medical-debt").to;
    expect(readersOf(outcome)).toContain("src/core2/medical-bills.ts");
    expect(
      rows.find((row) => row.link === "medicaid-expansion-to-medical-debt"),
    ).toBeUndefined();
    const row = (stopgaps as { id: string; status?: string }[]).find(
      (one) => one.id === "SG-EW-HEALTH-medical-debt-reader",
    )!;
    expect(row.status).toBe("resolved");
  });

  // Break-it: the reader check trips the day an engine file names the
  // outcome, for an unsized link as for a condition-record one.
  for (const key of ["heat-to-deaths", "gas-hookup-ban-to-child-asthma"])
    it(`the reader check trips when an engine reads ${key}'s outcome`, () => {
      const outcome = link(key).to;
      const reading = [
        ...SOURCES,
        {
          path: "src/core2/modules/engine-that-reads.ts",
          text: `const measure = webReach(api, placeId, "${outcome}", subject);`,
        },
      ];
      expect(readersOf(outcome)).toEqual([]);
      expect(readersOf(outcome, reading)).toEqual([
        "src/core2/modules/engine-that-reads.ts",
      ]);
    });
});

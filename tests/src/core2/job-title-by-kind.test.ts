import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { searchCorePlaces } from "../../../src/core2/place-lookup";
import { knownCard, personCard } from "../../../src/bench/card";
import { employerIsGovernment } from "../../../src/english/journal-words";
import { jobTitleByKind, jobTitleSaid } from "../../../src/core2/person-work";

/**
 * A government's staff are listed with "City" titles whatever kind of place
 * employs them: "city clerk at the Town of Ranchester" (Words lead, Nov 14,
 * pool item words-job-title-says-city-in-a-town). A title is said by the kind
 * of the government that employs the person.
 */
describe("a job title says its employer's own kind of place", () => {
  it("takes the kind from the employer, and keeps 'city' in a city", () => {
    expect(jobTitleByKind("City clerk", "Town of Ranchester")).toBe(
      "Town clerk",
    );
    expect(jobTitleByKind("City Manager", "TOWN OF RANCHESTER treasury")).toBe(
      "Town Manager",
    );
    expect(jobTitleByKind("City planner", "Charter Township of Green")).toBe(
      "Township planner",
    );
    expect(jobTitleByKind("City Clerk", "Village of Jackson Center")).toBe(
      "Village Clerk",
    );
    expect(jobTitleByKind("City Attorney", "City of Raymond")).toBe(
      "City Attorney",
    );
    expect(jobTitleByKind("City clerk", "CITY OF RAYMOND treasury")).toBe(
      "City clerk",
    );
  });

  it("leaves a title that does not begin with city, or an unnamed kind, as stored", () => {
    expect(jobTitleByKind("County clerk", "County of Sheridan")).toBe(
      "County clerk",
    );
    expect(jobTitleByKind("Attorney", "Wilcox and Associates")).toBe(
      "Attorney",
    );
    expect(jobTitleByKind("City clerk", "Ranchester Municipal")).toBe(
      "City clerk",
    );
    expect(jobTitleByKind("City clerk", undefined)).toBe("City clerk");
    expect(jobTitleByKind("Citywide organizer", "Town of Ranchester")).toBe(
      "Citywide organizer",
    );
  });

  // Named places and seed, never a draw: a township, a town and a city.
  const PLACES = [
    ["Paris", "US-MI", "Township"],
    ["Ranchester", "US-WY", "Town"],
    ["Raymond", "US-WA", null],
  ] as const;
  for (const [name, state, kind] of PLACES) {
    it(
      `says every government job in ${name} (${state}, seed title-kind:1) by its own kind`,
      { timeout: 300_000 },
      () => {
        const place = searchCorePlaces(name, 3, {
          stateJurisdictionKey: state,
        })[0]!;
        const world = buildBenchWorld("title-kind:1", "2026-10-12", {
          twoLevel: true,
          placeKey: place.key,
        });
        const said: string[] = [];
        for (const job of world.core.jobs.values()) {
          const employer = world.core.organizations.get(job.organizationId);
          if (!/^city /i.test(job.title) || !employer) continue;
          const title = jobTitleSaid(world.core, job);
          said.push(`${title} @ ${employer.name}`);
          if (kind) {
            expect(title, `${job.id} at ${employer.name}`).not.toMatch(
              /^city /i,
            );
            expect(title).toMatch(new RegExp(`^${kind} `));
          } else expect(title).toBe(job.title);
          // The card says the employer as the journal does, never the payroll's
          // record name ("TOWN OF RANCHESTER treasury").
          const person = [...world.core.people.values()].find(
            (row) => row.jobId === job.id,
          );
          if (person) {
            const said = personCard(world.core, person.id).job?.employer ?? "";
            expect(said, `${job.id}`).not.toMatch(/treasury|[A-Z]{3,}/);
          }
        }
        expect(
          said.length,
          `government jobs titled city in ${name}`,
        ).toBeGreaterThan(0);
      },
    );
  }

  it(
    "says a person works for a government, never at it (a drawn place)",
    { timeout: 300_000 },
    () => {
      const seed =
        process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
      const tried: string[] = [];
      // A place where nobody a known card names works for a government is
      // named and passed over for the next draw.
      for (let draw = 0; draw < 5; draw += 1) {
        const place = drawPlace(seed, `job-title-by-kind:${draw}`);
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const world = buildBenchWorld(place.seed, "2026-10-12", {
          twoLevel: true,
          placeKey: place.key,
        });
        const people = [...world.core.people.values()];
        const viewer = people[0]!;
        const byJob = new Map(people.map((row) => [row.jobId, row]));
        let checked = 0;
        for (const job of world.core.jobs.values()) {
          const employer = world.core.organizations.get(job.organizationId);
          const person = byJob.get(job.id);
          if (!employer || !person || person.id === viewer.id) continue;
          if (checked >= 12) break;
          if (!employerIsGovernment(employer)) continue;
          const said = (
            knownCard(world.core, viewer.id, person.id).summary ?? []
          ).join(" ");
          // The card's work sentence ("Holds the job of a town clerk for the
          // Town of Ranchester."; it began "Works as" before Story's card
          // wording).
          if (!/^(Works as|Holds the job of) /.test(said)) continue;
          // "for the Town of Ranchester", "for Sheridan County": a county is
          // named without the article in the card's wording.
          expect(said, `${where}: ${person.id}`).toMatch(/ for /);
          expect(said, `${where}: ${person.id}`).not.toMatch(/ at the /);
          checked += 1;
        }
        if (!checked) {
          tried.push(
            `${where}: no card of a government worker says where they work`,
          );
          continue;
        }
        process.stdout.write(
          `WORKS FOR ${where}: ${checked} cards; passed over: ${tried.join("; ") || "none"}\n`,
        );
        return;
      }
      throw new Error(
        `no drawn place had a government worker's card (seed ${seed}): ${tried.join("; ")}`,
      );
    },
  );

  it("words a vote on the office screen's list of acts", () => {
    expect(controls.officeStops.votes).toEqual({
      yes: "Yes",
      no: "No",
      abstain: "Abstained",
    });
  });
});

// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { CoreAPI, CoreState } from "../../../src/core2/types";
import type {
  ContestRow,
  FilingRow,
} from "../../../src/core2/modules/elections";
import { comingUp } from "../../../src/bench/campaign-page";

// Isolate the campaign dates. Keep the real petition readers.
vi.mock("../../../src/bench/calendar", () => ({ calendarItems: () => [] }));
vi.mock("../../../src/core2/modules/press", () => ({ outletsHere: () => [] }));
vi.mock("../../../src/core2/modules/meetings", () => ({ debatesIn: () => [] }));
vi.mock("../../../src/bench/office-duties", () => ({}));
vi.mock("../../../src/bench/government", () => ({}));
vi.mock("../../../src/bench/scene", () => ({}));
vi.mock("../../../src/core2/modules/campaigns", () => ({}));

it.each([
  ["on-ballot", 0, false, "2025-05-23", false],
  ["announced", 0, false, "2025-05-23", false],
  ["announced", 6, false, "2025-05-23", true],
  ["petitioning", 6, false, "2025-07-22", true],
  ["petitioning", 6, false, "2025-07-23", false],
  ["on-ballot", 6, true, "2025-05-23", false],
  ["petitioning", 6, true, "2025-05-23", false],
] as const)(
  "lists only a live petition for %s, needed %i, checked %s on %s",
  (status, needed, checked, date, visible) => {
    const core = { date } as CoreState;
    const filing = { status, id: "filing", personId: "player" } as FilingRow;
    const contest = { id: "race", electionDate: "2025-11-04" } as ContestRow;
    const petition = {
      needed,
      due: "2025-07-22",
      check: checked ? {} : undefined,
    };
    const api = {
      state: core,
      moduleState: () => ({
        table: (name: string) => ({
          get: (id: string) => {
            if (name === "petitions" && id === "petition:filing")
              return petition;
            if (name === "filings" && id === "filing") return filing;
            throw new Error(name);
          },
        }),
      }),
    } as unknown as CoreAPI;
    expect(comingUp(core, api, filing, contest)).toEqual([
      ...(visible ? [{ kind: "petition", date: petition.due }] : []),
      { kind: "election", date: contest.electionDate },
    ]);
  },
);

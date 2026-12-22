// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calendarItems } from "../../../src/bench/calendar";
import { ordersView } from "../../../src/bench/office";
import { stateDutyLine } from "../../../src/bench/office-duties";
import {
  committeeAgendaOn,
  committeeHearingsOn,
} from "../../../src/core2/modules/legislature";
import {
  stateDaysAhead,
  waitingEntries,
  type StateDayEntry,
} from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import { spokenDesignation } from "../../../src/english/bill-names";
import { leaveAll, playAs, playDays } from "../../support/office-play";

// Nine committees met on one day and all nine cards read "Your committee
// meets" (CTO, Dec 22). A card names its committee, and the bill if one is heard.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

const isCommittee = (entry: StateDayEntry) => entry.kind.endsWith("committee");
const partsOf = (entry: StateDayEntry): [string, string] => {
  const at = entry.subject.lastIndexOf(":");
  return [entry.subject.slice(0, at), entry.subject.slice(at + 1)];
};

describe("a committee's card", () => {
  it("names its committee, and the bill the hearing is on", () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const play = playAs("legislator", `${seed}:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      // Each hearing its card said would be on a bill: the day, the committee, the bill.
      const promised: { entry: StateDayEntry; billIds: string[] }[] = [];
      const check = () => {
        const cards = new Map(ordersView(core).map((c) => [c.entryId, c]));
        for (const entry of waitingEntries(api, personId).filter(isCommittee)) {
          const [chamber, committee] = partsOf(entry);
          const bills = committeeAgendaOn(api, entry.date)
            .filter((r) => r.chamber === chamber && r.committee === committee)
            .map((r) => r.bill);
          const { title } = cards.get(entry.id)!;
          expect(title, where).toMatch(/^[A-Z][a-z ]+ committee( on .+)?$/);
          for (const bill of bills.slice(0, 3))
            expect(title, where).toContain(
              spokenDesignation(bill.number, bill.form.kind),
            );
          expect(title.includes(" committee on "), where).toBe(!!bills.length);
        }
        for (const entry of stateDaysAhead(
          api,
          personId,
          core.date,
          core.date,
        ).filter(isCommittee)) {
          const [chamber, committee] = partsOf(entry);
          const billIds = committeeAgendaOn(api, entry.date)
            .filter((r) => r.chamber === chamber && r.committee === committee)
            .map((r) => r.bill.id);
          if (!billIds.length) continue;
          expect(
            calendarItems(core, personId).map((item) => item.line),
            `${where}: the calendar on ${entry.date}`,
          ).toContain(stateDutyLine(core, personId, entry));
          promised.push({ entry, billIds });
        }
      };
      for (
        let day = 0;
        day < 40 && core.people.get(personId as never)?.alive;
        day += 1
      ) {
        check();
        playDays(play, 1, () => {
          check();
          leaveAll(play);
        });
      }
      const heard = promised.filter(({ entry, billIds }) => {
        const [chamber, committee] = partsOf(entry);
        const met = committeeHearingsOn(api, chamber, committee, entry.date);
        return billIds.some((id) => met.some((row) => row.billId === id));
      });
      if (!heard.length) {
        passed.push(`${where} (${promised.length} promised)`);
        continue;
      }
      process.stdout.write(
        `${where}: ${stateDutyLine(core, personId, heard[0]!.entry)}, ${heard[0]!.entry.date}; ${heard.length} of ${promised.length} heard that day\n`,
      );
      // A committee with no name in the data stops the test, never a plain card.
      expect(() =>
        stateDutyLine(core, personId, {
          ...heard[0]!.entry,
          subject: "nowhere:no-such-committee",
        }),
      ).toThrow(/has no committee/);
      return;
    }
    throw new Error(`No committee heard a bill: ${passed.join("; ")}`);
  }, 900_000);
});

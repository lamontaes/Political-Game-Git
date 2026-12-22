// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { stateDutyLine } from "../../../src/bench/office-duties";
import {
  committeeAgendaOn,
  committeeRecords,
} from "../../../src/core2/modules/legislature";
import {
  stateOfficeOf,
  type StateDayEntry,
} from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import { spokenDesignation } from "../../../src/english/bill-names";
import { leaveAll, playAs, playDays } from "../../support/office-play";

// Nine committees met on one day and all nine cards read "Your committee
// meets" (CTO, Dec 22). A card names its committee, and the bill if one is
// heard. A legislature this small files few bills, so the committee is one that
// has a bill that day, whoever sits on it: the card and the calendar say every
// entry through the same line.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

describe("a committee's card", () => {
  it(`names its committee, and the bill the hearing is on (draw ${seed})`, () => {
    const quiet: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const play = playAs("legislator", `${seed}:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      const { stateKey, officeId } = stateOfficeOf(api, personId)!;
      const entry = (chamber: string, committee: string) =>
        ({
          id: `${personId}:${core.date}:committee:${chamber}:${committee}`,
          holderId: personId,
          date: core.date,
          kind: "committee",
          subject: `${chamber}:${committee}`,
        }) as StateDayEntry;
      const promised: { said: string; date: string; ids: string[] }[] = [];
      const look = () => {
        const agenda = committeeAgendaOn(api, core.date).filter((row) =>
          row.chamber.includes(`:${stateKey}:legislature-`),
        );
        for (const { chamber, committee } of agenda) {
          const bills = agenda
            .filter((r) => r.chamber === chamber && r.committee === committee)
            .map((r) => r.bill);
          const said = stateDutyLine(core, personId, entry(chamber, committee));
          for (const bill of bills.slice(0, 3))
            expect(said, where).toContain(
              spokenDesignation(bill.number, bill.form.kind),
            );
          if (!promised.some((p) => p.date === core.date && p.said === said))
            promised.push({
              said,
              date: core.date,
              ids: bills.map((bill) => bill.id),
            });
        }
        // A committee with nothing before it is named alone.
        expect(stateDutyLine(core, personId, entry("nowhere", "finance"))).toBe(
          "Finance committee",
        );
      };
      for (
        let day = 0;
        day < 60 && core.people.get(personId as never)?.alive;
        day += 1
      ) {
        look();
        playDays(play, 1, () => leaveAll(play));
      }
      const heard = promised.filter(({ date, ids }) =>
        ids.some((id) =>
          committeeRecords(api, id).some((row) => row.date === date),
        ),
      );
      // The last day may still be ahead; every other promise was kept.
      for (const row of promised)
        if (row.date < core.date)
          expect(heard, `${where}: ${row.said} on ${row.date}`).toContain(row);
      if (!heard.length) {
        quiet.push(where);
        continue;
      }
      process.stdout.write(
        `${where}: ${heard.map((row) => `${row.said}, ${row.date}`).join("; ")}\n`,
      );
      expect(() =>
        stateDutyLine(core, personId, entry(officeId, "no-such-committee")),
      ).toThrow(/has no committee/);
      return;
    }
    throw new Error(`No committee heard a bill: ${quiet.join("; ")}`);
  }, 900_000);
});

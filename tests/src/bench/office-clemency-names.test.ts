// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { personName } from "../../../src/bench/legislature";
import {
  officeView,
  ordersDecide,
  ordersView,
} from "../../../src/bench/office";
import { officeTold } from "../../../src/bench/office-told";
import { noteLines } from "../../../src/bench/ui/office-note.mjs";
import { actRow } from "../../../src/bench/ui/office-screen.mjs";
import {
  clemencyAuthority,
  GOVERNOR_DECIDES_CLEMENCY,
} from "../../../src/core2/modules/executive";
import { custodyPersonOf } from "../../../src/core2/modules/justice";
import { lawChain } from "../../../src/core2/modules/laws";
import { waitingEntries } from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import {
  askFor,
  imprison,
  leaveAll,
  playAs,
  playDays,
} from "../../support/office-play";

// A governor grants clemency to one prisoner and turns another down. The day after
// each, the note and Your office both say whose it was (CTO, Dec 23).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAYS = 60;

it(`a ruling on clemency is told by the prisoner's name, in the note and on Your office (draw ${seed})`, () => {
  const passed: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const play = playAs("governor", `${seed}:${draw}`, (core) => {
      const authority = clemencyAuthority(lawChain(coreAPI(core)).stateKey);
      return !!authority && GOVERNOR_DECIDES_CLEMENCY.includes(authority);
    });
    const { core, personId, where } = play;
    const api = coreAPI(core);
    askFor(play, "clemency");
    // Three serve at once, so a wrong name is there to be said.
    const prisoners = [...core.people.values()]
      .filter(
        (row) =>
          row.alive &&
          row.id !== personId &&
          row.placeId === lawChain(api).townPlaceId,
      )
      .slice(0, 3);
    prisoners.forEach((row, at) => imprison(play, `names:${at}`, row.id));
    const answers = ["issue", "decline"];
    const said = { issue: "granted to", decline: "turned down for" } as const;
    for (let day = 0; day < DAYS && answers.length; day += 1) {
      const from = core.date;
      let ruled: { how: string; name: string } | undefined;
      playDays(play, 1, () => {
        const entry = waitingEntries(api, personId).find(
          (row) => row.kind === "clemency",
        );
        const item =
          entry && ordersView(core).find((row) => row.entryId === entry.id);
        if (item && !ruled) {
          const name = personName(core, custodyPersonOf(api, entry!.subject)!);
          expect(item.title, where).toContain(name);
          ordersDecide(core, item.entryId, answers[0]!);
          ruled = { how: answers[0]!, name };
        }
        leaveAll(play);
      });
      if (!ruled) continue;
      const line = `Clemency ${said[ruled.how as keyof typeof said]} ${ruled.name}`;
      expect(
        noteLines(officeTold(core, personId, from)).lines,
        `${where}: the note`,
      ).toContain(line);
      expect(
        (officeView(core, personId).acts as { kind: string }[])
          .filter((act) => act.kind === "clemency")
          .map((act) => actRow(act, controls.officeStops)),
        `${where}: Your office`,
      ).toContain(line);
      answers.shift();
    }
    if (!answers.length) {
      process.stdout.write(`clemency named: ${where}\n`);
      return;
    }
    passed.push(`${where}: no petition to ${answers.join(" and ")}`);
  }
  throw new Error(passed.join("; "));
}, 240_000);

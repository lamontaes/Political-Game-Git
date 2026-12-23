// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { billVotes } from "../../../src/bench/bill-votes";
import { seatView } from "../../../src/bench/legislature";
import {
  allBills,
  memberChoiceOn,
} from "../../../src/core2/modules/bodies-reads";
import {
  castMemberVote,
  draftBill,
  holdVote,
  learnStake,
  members,
  memberKey,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import { fileABill, playAs, type OfficePlay } from "../../support/office-play";

// The bill's page never said how many votes it takes or who had told the player
// what (play report, Dec 23: "Nothing said how many votes I needed").
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const LIMIT = 240_000;

/** The player's newest bill. */
const mine = ({ core, personId }: OfficePlay) =>
  (allBills(coreAPI(core)) as unknown as BillRow[])
    .filter((row) => row.sponsorId === personId && row.status === "drafted")
    .at(-1)!;

describe("the votes a bill has so far", () => {
  it(
    `on a council, are what members told the player and what it takes to pass (draw ${seed})`,
    () => {
      const play = playAs("council", `${seed}:council`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      expect(fileABill(play), where).toBe(true);
      const bill = mine(play);
      const at = () => billVotes(core, bill.id, personId).chambers[0]!;
      const colleagues = members(api, bill.bodyOfficeId)
        .map(memberKey)
        .filter((key) => key !== personId);
      process.stdout.write(
        `${where}: ${colleagues.length + 1} members, ${at().pass} to pass\n`,
      );
      // The player wrote it, so it has their yes; nobody else has said, whatever they really think.
      expect(at(), where).toMatchObject({
        members: colleagues.length + 1,
        endDebate: null,
        yes: 1,
        no: 0,
        unsaid: colleagues.length,
      });
      expect(at().roll[0], where).toMatchObject({ you: true, said: "yes" });
      // An aide's guess is not the member's word; a talk is.
      const [guessed, ...talked] = colleagues;
      learnStake(api, bill.id, guessed!, "record", personId);
      expect(at().unsaid, where).toBe(colleagues.length);
      const word = talked.map((key) => ({
        key,
        total: learnStake(api, bill.id, key, "conversation", personId).total,
      }));
      const after = at();
      expect(after.yes, where).toBe(1 + word.filter((w) => w.total > 0).length);
      expect(after.no, where).toBe(word.filter((w) => w.total < 0).length);
      expect(after.yes + after.no + after.unsaid, where).toBe(after.members);
      // The player's own choice stands over having written it.
      castMemberVote(api, bill.id, personId, "no");
      expect(memberChoiceOn(api, bill.id, personId), where).toBeDefined();
      expect(at().roll[0], where).toMatchObject({ you: true, said: "no" });
    },
    LIMIT,
  );

  it(
    `on a council, that many yes votes pass it and one fewer does not (draw ${seed})`,
    () => {
      const play = playAs("council", `${seed}:enough`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      const questions = seatView(core, personId).questions;
      for (const short of [0, 1]) {
        // A question of its own each time, so the first bill's law does not settle the second.
        const drafted = questions
          .slice(short * 10)
          .map((question) =>
            draftBill(api, {
              bodyOfficeId: seatView(core, personId).bodies.find(
                (row) => row.members.length > 1,
              )!.officeId,
              sponsorId: personId,
              provisions: [{ kind: "policy-question", question, value: 1 }],
            }),
          )
          .find((row) => row.status === "drafted");
        expect(drafted, where).toBeDefined();
        const { pass } = billVotes(core, drafted!.id, personId).chambers[0]!;
        members(api, drafted!.bodyOfficeId).forEach((term, seat) =>
          castMemberVote(
            api,
            drafted!.id,
            memberKey(term),
            seat < pass - short ? "yes" : "no",
          ),
        );
        const { status } = holdVote(api, drafted!.id, { anyDay: true });
        if (short) expect(status, `${where}: ${pass - 1}`).toBe("failed");
        else expect(status, `${where}: ${pass}`).not.toBe("failed");
      }
    },
    LIMIT,
  );

  it(
    `in a statehouse, are kept for both halves, with who can veto it (draw ${seed})`,
    () => {
      const play = playAs("legislator", `${seed}:state`);
      const { core, personId, where } = play;
      expect(fileABill(play), where).toBe(true);
      const view = billVotes(core, mine(play).id, personId);
      process.stdout.write(
        `${where}: ${view.chambers.map((c) => `${c.title} ${c.members}, ${c.pass} to pass, ${c.beatVeto} over a veto`).join("; ")}; ${view.veto?.name}, ${view.veto?.title}\n`,
      );
      expect(view.veto, where).not.toBeNull();
      expect(new Set(view.chambers.map((c) => c.title)).size, where).toBe(
        view.chambers.length,
      );
      for (const chamber of view.chambers) {
        expect(chamber.pass * 2, where).toBeGreaterThan(chamber.members);
        expect((chamber.pass - 1) * 2, where).toBeLessThanOrEqual(
          chamber.members,
        );
        expect(chamber.beatVeto, where).toBeGreaterThanOrEqual(chamber.pass);
        expect(chamber.yes + chamber.no + chamber.unsaid, where).toBe(
          chamber.members,
        );
        expect(chamber.roll, where).toHaveLength(chamber.members);
      }
      // Only the player's own half has their yes.
      expect(view.chambers.map((c) => c.yes).sort(), where).toEqual(
        view.chambers.map((_, i) => (i ? 1 : 0)).sort(),
      );
    },
    LIMIT,
  );

  it(
    `in Congress, say what it takes to end debate in the Senate alone (draw ${seed})`,
    () => {
      const { core, personId, where } = playAs("president", `${seed}:congress`);
      const bill = (allBills(coreAPI(core)) as unknown as BillRow[]).find(
        (row) => row.bodyOfficeId.startsWith("federal:"),
      );
      expect(bill, `${where}: no bill before Congress`).toBeDefined();
      const view = billVotes(core, bill!.id, personId);
      const [senate, house] = ["senate", "house"].map((half) =>
        view.chambers.find((c) => c.chamber.includes(half))!,
      );
      expect(house!.endDebate, where).toBeNull();
      expect(senate!.endDebate! * 5, where).toBeGreaterThanOrEqual(
        senate!.members * 3,
      );
      expect(senate!.endDebate!, where).toBeGreaterThan(senate!.pass);
      expect(view.veto?.you, where).toBe(true);
    },
    LIMIT,
  );
});

import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  billOf,
  bodyOf,
  castMemberVote,
  draftBill,
  executiveOf,
  holdVote,
  mayorVeto,
  memberForTheDesk,
  memberKey,
  memberPosition,
  members,
} from "../../../src/core2/modules/legislature";
import { billCatalog, provisionFor } from "../../../src/core2/bill-catalog";
import { servingTerms } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../../src/core2/types";
import {
  purposeScene,
  replyInScene,
} from "../../../src/director/purpose-scene";
import type { TreeNode } from "../../../src/director/scene-talk";
import type { ScheduleEntry } from "../../../src/director/types";
import { playAs, playDays, type OfficePlay } from "../../support/office-play";

// A member who cares about a bill comes to the player about it, not only its sponsor (Dec 22): for the
// player's vote while the bill is on the agenda, and to a mayor who can sign or veto it. Played in towns
// drawn at random. Before, only the sponsor ever came.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
/** Days played in a place before the next is drawn, and the days the answer has to hold after it. */
const MOST_DAYS = 90;
const SIX_WEEKS = 42;
const WEEK = 7;

/** What was said, for a person to read: vitest keeps a passing test's output to itself. */
const note = (text: string): void => {
  if (process.env.OUT) appendFileSync(process.env.OUT, text);
};

const directorOf = (play: OfficePlay) =>
  (play.player as unknown as { director: Parameters<typeof purposeScene>[1] })
    .director;

const entryFor = (
  play: OfficePlay,
  recordId: string,
  typeKey: string,
  otherId?: string,
): ScheduleEntry | undefined =>
  directorOf(play)
    .ledger.people.get(play.personId as PersonId)
    ?.schedule.find(
      (row) =>
        row.momentId.includes(recordId) &&
        row.bindings.some(
          (b) =>
            b.typeKey === typeKey &&
            (!otherId ||
              b.roles.some((role) =>
                role.personIds.includes(otherId as never),
              )),
        ),
    );

/** The first path of replies whose ending is one of these. */
function pathTo(tree: TreeNode, endings: readonly string[]): number[] | null {
  for (const [index, reply] of tree.replies.entries()) {
    if (!reply.next) continue;
    if (endings.includes(String(reply.next.end?.ending?.id))) return [index];
    const further = pathTo(reply.next, endings);
    if (further) return [index, ...further];
  }
  return null;
}

for (const role of ["council", "legislator"] as const)
  it(`a member who isn't the sponsor comes to a ${role} for their vote, once (seed ${seed})`, () => {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const play = playAs(role, `${seed}:${role}:${draw}`);
      const { core, personId: me, where } = play;
      const api = coreAPI(core);
      const asks = () =>
        [...core.durableLog.values()].filter(
          (event) => event.kind === "vote-ahead" && event.facts?.askedId === me,
        ) as CoreEventInput[];
      const bySomebodyElse = () =>
        asks().filter(
          (event) =>
            event.facts!.askerId !==
            billOf(api, String(event.facts!.billId)).sponsorId,
        );
      const start = core.date;
      for (
        let weeks = 0;
        !bySomebodyElse().length && weeks * WEEK < MOST_DAYS;
        weeks += 1
      )
        for (let day = 0; day < WEEK && !bySomebodyElse().length; day += 1)
          playDays(play, 1);
      const ask = bySomebodyElse()[0];
      if (!ask) {
        passed.push(`${where}: nobody but a sponsor came from ${start}`);
        continue;
      }
      const billId = String(ask.facts!.billId);
      const askerId = String(ask.facts!.askerId);
      const at = `${where}, ${core.date}, ${ask.id}`;
      expect(
        members(api, String(ask.facts!.chamber)).map(memberKey),
        at,
      ).toContain(askerId);
      expect(memberPosition(api, billId, askerId).total, at).toBeGreaterThan(0);
      const entry = entryFor(play, String(ask.id), "vote-asked", askerId);
      const composed =
        entry && purposeScene(core, directorOf(play), me as PersonId, entry);
      if (composed?.kind !== "composed") {
        passed.push(`${at}: on the record, not staged (${entry?.outcome})`);
        continue;
      }
      const no = pathTo(composed.scene.talk.tree, [
        "declined",
        "refused",
        "no",
      ]);
      note(
        `MEMBER ASKS ${at}: ${JSON.stringify([...composed.scene.talk.narration, ...composed.scene.talk.lines].map((l) => l.text))} endings ${JSON.stringify(endingsOf(composed.scene.talk.tree))}\n`,
      );
      expect(no, `${at}: a way to say no`).toBeTruthy();
      expect(
        replyInScene(core, directorOf(play), me as PersonId, entry!, no!),
        at,
      ).toBeTruthy();
      playDays(play, SIX_WEEKS);
      expect(
        asks().filter(
          (event) =>
            event.facts!.billId === billId &&
            event.facts!.askerId !== billOf(api, billId).sponsorId,
        ),
        `${at}: no other member comes about it after a no`,
      ).toHaveLength(1);
      return;
    }
    expect.fail(`seed ${seed}: ${passed.join("; ")}`);
  }, 1_700_000);

function endingsOf(tree: TreeNode): string[] {
  const found = new Set<string>();
  (function walk(node: TreeNode) {
    for (const reply of node.replies)
      if (reply.next) {
        if (reply.next.end?.ending) found.add(reply.next.end.ending.id);
        walk(reply.next);
      }
  })(tree);
  return [...found];
}

it(`a member who voted for a bill comes to the mayor who can veto it, and says nothing of two chambers (seed ${seed})`, () => {
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const play = playAs("mayor", `${seed}:mayor:${draw}`);
    const { core, personId: me, where } = play;
    const api = coreAPI(core);
    const term = servingTerms(api).find(
      (row) =>
        bodyOf(api, row.officeId) &&
        executiveOf(api, row.officeId).term?.personId === me &&
        members(api, row.officeId).length > 2,
    );
    if (!mayorVeto(api).veto || !term) {
      passed.push(`${where}: the mayor has no veto or no council`);
      continue;
    }
    playDays(play, 1);
    const council = members(api, term.officeId).map(memberKey);
    const policies = billCatalog(api, "city")
      .flatMap((s) => s.topics.flatMap((t) => t.policies))
      .filter((p) => p.kind === "policy-question" && p.authority.allowed);
    // A bill from each member, so whoever has the most reason is not always its sponsor.
    const bills = council
      .filter((id) => id !== me)
      .map((sponsorId, index) => {
        const bill = draftBill(api, {
          bodyOfficeId: term.officeId,
          sponsorId,
          provisions: [
            provisionFor({
              policyId: policies[index % policies.length]!.id,
              operation: "enact",
            }),
          ],
        });
        for (const id of council) castMemberVote(api, bill.id, id, "yes");
        return { bill, sponsorId, status: holdVote(api, bill.id).status };
      })
      .filter((row) => row.status === "awaiting-signature");
    const expected = new Map(
      bills.map(({ bill }) => [bill.id, memberForTheDesk(api, bill.id, me)]),
    );
    playDays(play, 3);
    const book = directorOf(play).ledger.people.get(me as PersonId)!;
    const others: string[] = [];
    for (const { bill, sponsorId } of bills) {
      const visits = book.schedule.filter(
        (row) =>
          row.momentId.includes(`bill-presented:${bill.id}`) &&
          row.bindings.some((b) => b.typeKey === "desk-visit"),
      );
      const at = `${where}: ${bill.number}`;
      expect(visits.length, `${at}: one visit at most`).toBeLessThan(2);
      const visitorId = visits[0]?.bindings
        .find((b) => b.typeKey === "desk-visit")!
        .roles.find((r) => r.role === "visitor")!.personIds[0] as
        string | undefined;
      if (visitorId === undefined || !council.includes(visitorId)) continue;
      expect(visitorId, at).toBe(expected.get(bill.id));
      if (visitorId === sponsorId) continue;
      others.push(visitorId);
      const composed = purposeScene(
        core,
        directorOf(play),
        me as PersonId,
        visits[0]!,
        { typeKey: "desk-visit" },
      );
      expect(composed?.kind, at).toBe("composed");
      if (composed?.kind !== "composed") continue;
      const said = [
        ...composed.scene.talk.narration,
        ...composed.scene.talk.lines,
      ].map((line) => line.text);
      note(
        `DESK ${at}: ${visitorId} for ${sponsorId}'s bill: ${JSON.stringify(said)} endings ${JSON.stringify(endingsOf(composed.scene.talk.tree))}\n`,
      );
      expect(said.join(" "), at).not.toMatch(/both chambers|the chambers/);
      expect(said.join(" "), at).not.toMatch(
        /\bI (?:carried|wrote|sponsored)\b/,
      );
    }
    if (!others.length) {
      passed.push(
        `${where}: ${bills.length} bills, each visit by its own sponsor`,
      );
      continue;
    }
    return;
  }
  expect.fail(`seed ${seed}: ${passed.join("; ")}`);
}, 1_700_000);

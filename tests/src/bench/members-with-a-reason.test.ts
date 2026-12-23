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
        "soft-no",
      ]);
      note(
        `MEMBER ASKS ${at}: ${saidIn(composed.scene.talk)} endings ${JSON.stringify(endingsOf(composed.scene.talk.tree))}\n`,
      );
      // They counted nobody and wrote nothing: no line of theirs may say so.
      const lines = JSON.stringify(composed.scene.talk);
      expect(
        composed.scene.facts.map((f) => f.key),
        at,
      ).not.toContain("counted");
      expect(lines, at).not.toMatch(
        /the whole list|list of members|counting votes|one vote short|short on|count again|cost me votes/,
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

const saidIn = (talk: {
  narration: readonly { text: string }[];
  lines: readonly { text: string }[];
}) => [...talk.narration, ...talk.lines].map((l) => l.text).join(" | ");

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

it(`the sponsor who comes to a mayor's desk says nothing of two chambers when the council is one (seed ${seed})`, () => {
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
    const policy = billCatalog(api, "city")
      .flatMap((s) => s.topics.flatMap((t) => t.policies))
      .find((p) => p.kind === "policy-question" && p.authority.allowed)!;
    const bill = draftBill(api, {
      bodyOfficeId: term.officeId,
      sponsorId: council.find((id) => id !== me)!,
      provisions: [provisionFor({ policyId: policy.id, operation: "enact" })],
    });
    for (const id of council) castMemberVote(api, bill.id, id, "yes");
    if (holdVote(api, bill.id).status !== "awaiting-signature") {
      passed.push(`${where}: ${bill.id} is ${billOf(api, bill.id).status}`);
      continue;
    }
    playDays(play, 3);
    const entry = entryFor(play, `bill-presented:${bill.id}`, "desk-visit");
    expect(entry, `${where}: the sponsor comes`).toBeTruthy();
    const composed = purposeScene(
      core,
      directorOf(play),
      me as PersonId,
      entry!,
      { typeKey: "desk-visit" },
    );
    expect(composed?.kind, where).toBe("composed");
    if (composed?.kind !== "composed") return;
    const said = JSON.stringify(composed.scene.talk);
    note(`DESK ${where}: ${saidIn(composed.scene.talk)}\n`);
    expect(said, where).not.toMatch(/both chambers|the chambers/);
    return;
  }
  expect.fail(`seed ${seed}: ${passed.join("; ")}`);
}, 1_700_000);

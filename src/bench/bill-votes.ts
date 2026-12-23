/**
 * The votes a bill has so far, for the strip along the bottom of its page:
 * what it takes in each chamber, by the engine's own rules, and what each
 * member told the player. What nobody has said is not known here: a member's
 * real position is never read (CTO, Dec 23, 2026).
 */
import { snapshotExplicitControlV1 } from "../core2/life";
import { memberChoiceOn } from "../core2/modules/bodies-reads";
import {
  billOf,
  bodyOf,
  chambersOf,
  learnedStakesOf,
  memberKey,
  members,
  vetoHolder,
  votesNeededOn,
  type VotesNeeded,
} from "../core2/modules/legislature";
import { officeById, type TermRow } from "../core2/modules/offices";
import { pairKey } from "../core2/kernel/ids";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import type { PersonFace } from "./scene";
import { facePlace, holderFace } from "./government";
import { personName } from "./legislature";

/** What a member told the player: yes, no, or nothing yet. */
export type Said = "yes" | "no" | "unsaid";

/** How many of a chamber's members come with their picture: the strip shows fewer, and the full list is names. */
const PICTURED = 8;

export interface VoteMember {
  readonly memberId: string;
  readonly cardId: string;
  readonly face: PersonFace | null;
  readonly name: string;
  readonly you: boolean;
  /** The player has met them. */
  readonly known: boolean;
  readonly said: Said;
}

export interface ChamberVotes extends VotesNeeded {
  readonly chamber: string;
  readonly title: string;
  readonly yes: number;
  readonly no: number;
  readonly unsaid: number;
  /** The player first, then who has said, then who the player knows, then the rest in seat order. */
  readonly roll: readonly VoteMember[];
}

export function billVotes(core: CoreState, billId: string, asId?: string) {
  const api = coreAPI(core);
  const bill = billOf(api, billId);
  if (!bill) throw new Error("That bill is not before any body.");
  const you =
    asId ?? snapshotExplicitControlV1(core).personId ?? core.playerId ?? "";
  const place = facePlace(core, you);
  // Only a talk is a member's own word; an aide's guess or the news is not.
  const word = new Map(
    learnedStakesOf(api, you, billId)
      .filter((stake) => stake.route === "conversation" && stake.total !== 0)
      .map(
        (stake) => [stake.memberId, stake.total > 0 ? "yes" : "no"] as const,
      ),
  );
  const chosen = (
    memberChoiceOn(api, billId, you) as { vote?: string } | undefined
  )?.vote;
  // The player's own vote is what they chose; until then, a bill they wrote has their yes.
  const own: Said =
    chosen === "yes" || chosen === "no"
      ? chosen
      : !chosen && bill.sponsorId === you
        ? "yes"
        : "unsaid";
  const said = (key: string): Said =>
    key === you ? own : (word.get(key) ?? "unsaid");
  const knows = (key: string) => core.relationships.has(pairKey(you, key));
  const rank = (key: string) =>
    key === you ? 0 : word.has(key) ? 1 : knows(key) ? 2 : 3;
  const chambers: ChamberVotes[] = chambersOf(api, bill).map((chamber) => {
    const keys = members(api, chamber).map((term: TermRow) => ({
      term,
      key: memberKey(term),
    }));
    const count = (how: Said) =>
      keys.filter(({ key }) => said(key) === how).length;
    return {
      chamber,
      title:
        bodyOf(api, chamber)?.bodyName ??
        (officeById(api, chamber) as { title?: string } | undefined)?.title ??
        "",
      ...votesNeededOn(api, bill, chamber),
      yes: count("yes"),
      no: count("no"),
      unsaid: count("unsaid"),
      roll: keys
        .map((row, seat) => ({ ...row, seat }))
        .sort((a, b) => rank(a.key) - rank(b.key) || a.seat - b.seat)
        .map(({ term, key }, at) => ({
          memberId: key,
          ...holderFace(core, term, at < PICTURED ? place : ""),
          name: personName(core, key),
          you: key === you,
          known: knows(key),
          said: said(key),
        })),
    };
  });
  const holder = vetoHolder(api, bill);
  return {
    billId,
    chambers,
    // Who can veto it, by their own title.
    veto: holder
      ? {
          ...holderFace(core, holder, place),
          name: personName(core, memberKey(holder)),
          you: memberKey(holder) === you,
          title:
            (officeById(api, holder.officeId) as { title?: string } | undefined)
              ?.title ?? "",
        }
      : null,
  };
}

import { watched } from "./household-record";
import type { PageMoment } from "./page-world";
import { coreAPI } from "../../core2/state";
import { officialsIn } from "../../core2/modules/officials";
import { termOnSeat } from "../../core2/offices-reads";
import { novemberGeneralElectionDay } from "../../core2/modules/offices";
import { partySide } from "../../core2/party-sides";
import { inauguralRaces } from "./inaugural-record";
import { addressPoints, ADDRESS_FACT } from "../opening-facts";
import { saidOf, saidFact } from "../address-render";
import { allContests } from "../../core2/modules/elections";
import { ballotOf, VOTING_MODULE_ID } from "../../core2/modules/voting";
import { town, ELECTIONS_MODULE_ID } from "../../core2/elections-reads";
import { coreStateName } from "../../core2/place-lookup";

export function geography({ core, playerId }: PageMoment) {
  if (!core.modules.has(ELECTIONS_MODULE_ID)) return;
  const geo = town(coreAPI(core));
  if (geo && geo.townPlaceId === core.people.get(playerId)?.placeId) return geo;
}
export function stateName(m: PageMoment) {
  const key = geography(m)?.stateKey;
  return key ? (coreStateName(key.slice(3)) ?? undefined) : undefined;
}
export function addressRecord({ core, opening: o, recordId, at }: PageMoment) {
  if (!o || o.id !== recordId || o.date > at.date || at.date !== core.date)
    return;
  const event = core.durableLog.get(o.id);
  if (
    event?.kind === "president.address" &&
    event.date === o.date &&
    event.facts?.[ADDRESS_FACT.president] === o.president.id
  )
    return event;
}
export function heardAddress(m: PageMoment) {
  const event = addressRecord(m);
  if (
    !event ||
    !watched(m, m.playerId) ||
    (m.themId && !event.witnessIds?.includes(m.themId))
  )
    return;
  const o = m.opening;
  if (
    !o ||
    saidFact(o.speechKind, o.address.sentences) !==
      event.facts?.[ADDRESS_FACT.said]
  )
    return;
  const said = saidOf(event.facts);
  if (said.length) return { said, points: addressPoints(m.opening!) };
}
export function inauguration(m: PageMoment) {
  const { core, opening: o } = m;
  if (!o || o.speechKind !== "inaugural" || !addressRecord(m)) return;
  const api = coreAPI(core);
  const [official, extra] = officialsIn(api, "US:president");
  if (!official?.termYears || extra || official.id !== o.president.id) return;
  const term = termOnSeat(api, official.seatId);
  if (term?.id !== official.termId || term.startDate !== o.date) return;
  const { now, before } = inauguralRaces(core, o.date, official.termYears);
  if (
    !now ||
    !before ||
    now.termStart !== o.date ||
    partySide(official.party) !== now.winnerSide
  )
    return;
  return { now, official, previous: novemberGeneralElectionDay(before.year) };
}
// Only the voter's own row for this exact contest can establish a vote.
// Opening historical totals carry no such individual record.
export function personalBallot(m: PageMoment, who: PageMoment["themId"]) {
  const result = inauguration(m);
  if (
    !result ||
    !who ||
    who !== m.playerId ||
    !m.core.modules.has(VOTING_MODULE_ID) ||
    !m.core.modules.has(ELECTIONS_MODULE_ID)
  )
    return;
  const api = coreAPI(m.core),
    date = novemberGeneralElectionDay(result.now.year);
  const [contest, extra] = allContests(api).filter(
    (c) => c.seatId === result.official.seatId && c.electionDate === date,
  );
  if (!contest || extra) return;
  const row = ballotOf(api, contest.id, who);
  if (row?.date !== date || row.voterId !== who || row.contestId !== contest.id)
    return;
  return {
    voted: row.voted,
    winner:
      row.voted && row.choice ? row.choice === result.official.id : undefined,
  };
}

import { openingHousehold } from "../director/opening-evening";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { ADDRESS_FACT } from "../director/opening-facts";
import { addressPartsOf } from "../director/address-render";
import { pendingListener } from "../director/listening";
import { stagedSpeech } from "./montage";

const audience = new WeakMap<
  CoreState,
  { id: string; player: PersonId; people: Set<PersonId> }
>();
/** Selection needs the scheduled audience. Only a completed viewing puts someone back on the event. */
export function seatAudience(core: CoreState, player: PersonId, id: string) {
  const event = core.durableLog.get(id)!;
  const room = new Set(openingHousehold(core, player));
  const people = new Set<PersonId>();
  for (const who of event.witnessIds ?? []) {
    if (event.personIds.includes(who)) continue;
    core.logByPerson.get(who)?.delete(id);
    if (who !== player && room.has(who)) people.add(who);
  }
  event.witnessIds = event.witnessIds?.filter((who) =>
    event.personIds.includes(who),
  );
  audience.set(core, { id, player, people });
}
const key = (id: string) => "broadcast:" + id + ":";
export function playback(core: CoreState, person: PersonId, id: string) {
  const event = core.durableLog.get(id);
  const selected = audience.get(core);
  const speaker = event?.facts?.[ADDRESS_FACT.speaker];
  if (
    !event ||
    !speaker ||
    (selected?.id === id ? selected.player : core.playerId) !== person ||
    !["president.address", "mayor.address", "governor.address"].includes(
      event.kind,
    ) ||
    !pendingListener(core, person, speaker as PersonId) ||
    event.date !== core.date ||
    !event.facts?.[ADDRESS_FACT.said]
  )
    return;
  const parts =
    (event.kind === "president.address"
      ? stagedSpeech(core, id).parts
      : null) ?? addressPartsOf(event.facts);
  const memory = core.knowledgeByPerson.get(person);
  const prefix = key(id);
  const heard = Number(memory?.get(prefix + "count")?.value ?? 0);
  const closed = memory?.has(prefix + "ended") ?? false;
  return { event, parts, heard, closed, prefix };
}

export function hearPart(
  core: CoreState,
  person: PersonId,
  params: URLSearchParams,
) {
  const id = params.get("id") ?? "",
    n = Number(params.get("part"));
  const current = playback(core, person, id);
  if (!current || !Number.isInteger(n) || n < 1 || n > current.parts.length)
    throw Error("Unknown broadcast part");
  const { event, parts, heard, closed, prefix } = current;
  const stop = params.get("stop") === "1";
  if (closed || (stop ? n !== heard : n !== heard + 1))
    throw Error("This part isn't playing");
  function record(person: PersonId, n: number, stop: boolean) {
    const api = coreAPI(core);
    const remember = (key: string, value: string) =>
      api.observe(person, {
        key,
        value,
        learnedAt: event.date,
        sourceId: id,
        access: "perceived",
      });
    if (!stop) {
      remember(prefix + n, parts[n - 1]!);
      remember(prefix + "count", String(n));
    }
    if (stop || n === parts.length) remember(prefix + "ended", String(n));
    if (n === parts.length && !stop) {
      event.witnessIds = [
        person,
        ...(event.witnessIds ?? []).filter((p) => p !== person),
      ];
      const ids = core.logByPerson.get(person) ?? new Set<string>();
      ids.add(id);
      core.logByPerson.set(person, ids);
      remember("event:" + id + ":experienced", id);
      for (const [k, v] of Object.entries(event.facts ?? {})) remember(k, v);
    }
  }
  record(person, n, stop);
  const seats = audience.get(core);
  if (seats?.id === id) {
    // Skip ends only the player's viewing. Finish the scheduled broadcast
    // independently for the listeners still watching at home.
    const present = new Set(openingHousehold(core, person));
    for (const who of seats.people) {
      const memory = core.knowledgeByPerson.get(who);
      const prior = memory?.get(prefix + "count");
      if (
        memory?.has(prefix + "ended") ||
        (heard && (prior?.sourceId !== id || prior.value !== String(heard)))
      ) {
        seats.people.delete(who);
        continue;
      }
      if (
        !present.has(who) ||
        core.people.get(who)?.householdId !==
          core.people.get(person)?.householdId
      ) {
        if (heard) record(who, heard, true);
        seats.people.delete(who);
        continue;
      }
      for (let part = heard + 1; part <= (stop ? parts.length : n); part++)
        record(who, part, false);
    }
    if (stop || n === parts.length) seats.people.clear();
  }
  return { heard: n, complete: n === parts.length };
}

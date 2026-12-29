import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { ADDRESS_FACT } from "../director/opening-facts";
import { addressPartsOf } from "../director/address-render";
import { pendingListener } from "../director/listening";
import { stagedSpeech } from "./montage";

const key = (id: string) => "broadcast:" + id + ":";
export function playback(core: CoreState, person: PersonId, id: string) {
  const event = core.durableLog.get(id);
  const speaker = event?.facts?.[ADDRESS_FACT.speaker];
  if (
    !event ||
    !speaker ||
    core.playerId !== person ||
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
  return { heard: n, complete: n === parts.length };
}

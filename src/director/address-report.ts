import type { CoreState, PersonId } from "../core2/types";
import { coreAPI } from "../core2/state";
import { openingTiesOf } from "../core2/opening-ties";
import { addDaysText } from "../core2/kernel/dates";
import { talksWith } from "./talks";
import type { ConversationLine } from "./conversation";
import type { JournalChapter } from "./journal";
import { saidOf, sentenceText } from "./address-render";
import { ADDRESS_FACT } from "./opening-facts";
import { pendingListener } from "./listening";

const reportKey = "heard-address:";
export function heardFrom(
  core: Readonly<CoreState>,
  listener: PersonId,
  who: PersonId,
  id: string,
) {
  const row = core.durableLog.get(id);
  if (
    !row ||
    !["mayor.address", "governor.address"].includes(row.kind) ||
    !pendingListener(core as CoreState, listener, who) ||
    addDaysText(row.date, 1) !== core.date ||
    !row.witnessIds?.includes(who) ||
    row.witnessIds.includes(listener) ||
    row.personIds.includes(listener)
  )
    return false;
  const them = core.people.get(who),
    me = core.people.get(listener);
  if (!them?.alive || !me?.alive || !talksWith(core, listener, who)?.times)
    return false;
  const facts = core.knowledgeByPerson.get(listener);
  const point = row.facts?.[ADDRESS_FACT.pointAbout];
  if (
    !point ||
    facts?.has(reportKey + id) ||
    facts?.get(ADDRESS_FACT.event)?.value === id
  )
    return false;
  // A partial viewing may already include this point, even under different wording.
  // Don't choose a missed-speech exchange in that case.
  const prefix = "broadcast:" + id + ":";
  const n = Number(facts?.get(prefix + "count")?.value ?? 0);
  if (n) {
    const source = row.facts?.["address:point-source"];
    const sentences = saidOf(row.facts!).filter(
      (s) => source && s.sources.includes(source),
    );
    if (!sentences.length) return false;
    const heard = Array.from(
      { length: n },
      (_, i) => facts?.get(prefix + (i + 1))?.value ?? "",
    ).join(" ");
    if (sentences.some((s) => heard.includes(sentenceText(s)))) return false;
  }
  const a = me.jobId && core.jobs.get(me.jobId),
    b = them.jobId && core.jobs.get(them.jobId);
  if (a && b && !a.endsAt && !b.endsAt && a.organizationId === b.organizationId)
    return true;
  const home = core.households.get(me.householdId);
  return (
    !!home && openingTiesOf(core as CoreState, me, home, true).includes(who)
  );
}
export function keepReport(
  core: CoreState,
  listener: PersonId,
  line: ConversationLine,
) {
  if (
    line.kind !== "government-news" ||
    line.act !== "tell" ||
    line.feeling ||
    !line.subjectId.startsWith("government-news:")
  )
    return;
  const id = line.subjectId.slice("government-news:".length);
  if (!heardFrom(core, listener, line.speakerId, id)) return;
  // Keep the speaker's actual line, never the whole record or the reason playback stopped.
  coreAPI(core).observe(listener, {
    key: reportKey + id,
    value: line.text,
    access: "told",
    sourceId: line.speakerId,
    learnedAt: core.date,
  });
}
export function journalReports(
  core: CoreState,
  personId: PersonId,
): JournalChapter[] {
  const result: JournalChapter[] = [];
  for (const f of core.knowledgeByPerson.get(personId)?.values() ?? []) {
    if (!f.key.startsWith(reportKey) || f.access !== "told") continue;
    const p = core.people.get(f.sourceId);
    if (!p) continue;
    result.push({
      key: f.key,
      title: p.givenName + " says",
      from: f.learnedAt,
      through: f.learnedAt,
      lines: [
        {
          id: f.key,
          date: f.learnedAt,
          text: f.value,
          momentIds: [],
          sourceRecordIds: [f.sourceId, f.key.slice(reportKey.length)],
        },
      ],
    });
  }
  return result;
}

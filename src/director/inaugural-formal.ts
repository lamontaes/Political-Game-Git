/**
 * The opening speech of a President who talks formally: the statesman, the
 * comforter, the commander and the orator. Each has its own parts and never
 * borrows. The speech builds toward one or two big questions, and says what
 * it will do about each in one sentence.
 */
import { P } from "../core2/parameters";
import { INAUGURAL_WORDS, type SpeechPart } from "../english/inaugural-words";
import { lean, speechNumber, type SpokenStand } from "./inaugural-facts";
import {
  RULES,
  answerFirst,
  best,
  clashes,
  firstTermWins,
  hasWords,
  holdsAll,
  kindFor,
  orderOf,
  rankedStands,
  saidWins,
  saying,
  type PickedSpeech,
  type Saying,
  type Speaker,
} from "./inaugural-picks";

const pointOf = (voice: string, row: SpokenStand) =>
  INAUGURAL_WORDS.bigPoints.find(
    (point) =>
      point.voice === voice &&
      point.question === row.question &&
      point.side === row.side,
  );

/** The order's places, with what this President and this month put in or take out. */
function placesOf(
  speaker: Speaker,
  kind: string,
  dropped: readonly string[],
  added: readonly string[],
): string[] {
  const { holds, traits } = speaker.facts;
  let places = [...orderOf(speaker, RULES.formalKinds[kind]!, kind)];
  const afterPoints = () => places.lastIndexOf("point") + P.one;
  for (const place of added)
    if (!places.includes(place)) places.splice(-P.one, P.zero, place);
  if (added.length && places.filter((key) => key === "point").length < P.two)
    places.splice(afterPoints(), P.zero, "point");
  // By the second term they know who this is.
  if (holds.has("term2")) places = places.filter((key) => key !== "who");
  for (const place of dropped)
    if (place === "point") {
      if (
        places.filter((key) => key === "point").length > P.one &&
        !places.includes("two-questions")
      )
        places.splice(afterPoints() - P.one, P.one);
    } else places = places.filter((key) => key !== place);
  // The first term is answered for straight after the opening, or after this month's disaster.
  if (holds.has("term2")) {
    places = places.filter((key) => key !== "state");
    places.splice(
      places[P.one] === "disaster" ? P.two : P.one,
      P.zero,
      "record",
    );
  }
  if (holds.has("dis.month") && !places.includes("disaster"))
    places.splice(P.one, P.zero, "disaster");
  if (holds.has("dis.year") && lean(traits, RULES.caresFacets) > P.zero)
    places.splice(afterPoints(), P.zero, "disaster");
  return places;
}

/** The stands a formal speech is built on: no two about the same kind of thing. */
function chosenStands(speaker: Speaker, need: number): SpokenStand[] {
  const ranked = rankedStands(speaker).filter((row) =>
    hasWords(speaker.voice, row),
  );
  const first = answerFirst(ranked, speaker.facts);
  const chosen = first ? [first] : [];
  for (const row of ranked) {
    if (chosen.length >= need) break;
    if (!chosen.length && RULES.neverOpens.includes(row.question)) continue;
    if (
      chosen.includes(row) ||
      clashes(row, chosen) ||
      chosen.some(
        (at) => RULES.groups[at.question] === RULES.groups[row.question],
      )
    )
      continue;
    chosen.push(row);
  }
  if (!chosen.length)
    throw new Error(`A ${speaker.voice} President has no stand to open on`);
  return chosen;
}

/** The speech, built once to a kind with some places dropped or added. */
export function buildFormal(
  speaker: Speaker,
  kind = kindFor(speaker, RULES.formalKinds),
  dropped: readonly string[] = [],
  added: readonly string[] = [],
): PickedSpeech {
  const { facts, voice, tie } = speaker;
  const places = placesOf(speaker, kind, dropped, added);
  const stands = chosenStands(
    speaker,
    places.filter((key) => key === "point").length,
  );
  const wins = firstTermWins(speaker, stands);
  const holds = new Set([
    ...facts.holds.keys(),
    ...(wins.length ? ["wins"] : []),
  ]);
  const [one, two] = stands.map((row) =>
    INAUGURAL_WORDS.asked.get(row.question)!,
  );
  const hard = holds.has("trouble.both")
    ? "both"
    : (facts.trouble[P.zero] ?? (holds.has("good") ? "good" : "calm"));
  const fills: Record<string, string> = {
    fwins: saidWins(wins, false),
    fWins: saidWins(wins, true),
    fhard: INAUGURAL_WORDS.hardYears[voice]![hard]!,
    // Said only of hard years (`when: trouble`): in others nothing fills it, and a part that
    // asked for it would stop the build.
    ...(facts.trouble.length
      ? { fh: INAUGURAL_WORDS.hardYearsShort[hard]! }
      : {}),
    qA: one!.asked,
    sA: one!.subject,
    ...(two ? { qB: two.asked, sB: two.subject } : {}),
  };
  const says: Saying[] = [];
  const used = new Set<string>();
  const said = new Set<string>();
  const pick = (
    want: string,
    also: (part: SpeechPart) => boolean = () => true,
  ): SpeechPart | undefined =>
    best(
      INAUGURAL_WORDS.formalParts.filter(
        (part) =>
          part.kind === want &&
          part.voices.includes(voice) &&
          holdsAll(part.when, holds) &&
          !used.has(part.id) &&
          !(part.says?.includes("last") && said.has("last")) &&
          also(part),
      ),
      (part) =>
        Math.min(
          speechNumber("mostTrue"),
          (part.when ?? []).filter((key) => !RULES.plainFacts.includes(key))
            .length,
        ),
      (part) => tie(`part/${part.id}`),
    );
  const say = (part: SpeechPart, extra?: Partial<Saying>) => {
    used.add(part.id);
    for (const key of part.says ?? []) said.add(key);
    says.push(saying(speaker, part, extra));
  };
  // Only the orator says a line again on purpose.
  const refrain =
    voice === "orator" && lean(facts.traits, RULES.refrainFacets) > P.zero
      ? best(
          RULES.refrains.filter((key) =>
            INAUGURAL_WORDS.formalParts.some(
              (part) =>
                part.kind === "refrain" &&
                part.says?.includes(key) &&
                holdsAll(part.when, holds) &&
                !(
                  key === "harder" &&
                  holds.has("term2") &&
                  !facts.trouble.length
                ),
            ),
          ),
          () => P.zero,
          (key) => tie(`refrain/${key}`),
        )
      : undefined;
  const left = [...stands];
  let points = P.zero;
  let asked = "";
  for (const place of places) {
    if (place === "point") {
      const row = left.shift();
      if (!row) continue;
      const point = pointOf(voice, row)!;
      const lead = points
        ? pick(asked === "two-questions" ? "next-question" : "next")
        : undefined;
      if (lead) used.add(lead.id);
      const policy = INAUGURAL_WORDS.policy.find(
        (entry) => entry.question === row.question && entry.side === row.side,
      )!;
      says.push(
        {
          id: point.id,
          kind: "theme",
          wording: "first",
          text: point.first,
          when: [],
          stands: [row],
          ...(lead ? { lead: { id: lead.id, text: lead.text.join(" ") } } : {}),
        },
        {
          id: point.id,
          kind: "aim",
          wording: "second",
          text: point.second,
          when: [],
          stands: [row],
          quote: point.second.findIndex((sentence) =>
            sentence.includes("{policy}"),
          ),
        },
      );
      fills[`policy:${row.question}`] =
        policy[voice === "commander" ? "commander" : "formal"];
      points += P.one;
      if (refrain && points === P.one && !dropped.includes("refrain-again")) {
        const again = pick("refrain-again", (part) =>
          (part.says ?? []).includes(refrain),
        );
        if (again) say(again);
      }
      continue;
    }
    const want =
      place === "two-questions" && stands.length < P.two
        ? "one-question"
        : place;
    // An ending that says the refrain's line only ends a speech built on it.
    const part =
      place === "end" && refrain
        ? pick(want, (row) => (row.says ?? []).includes(refrain))
        : pick(
            want,
            (row) =>
              !(row.says ?? []).some((key) => RULES.refrains.includes(key)),
          );
    if (!part) {
      // Congress is left out where the House is even: no part says so.
      if (place === "congress" && !facts.holds.has("congress.own")) continue;
      throw new Error(`Nothing a ${voice} President says fits the ${place}`);
    }
    if (want === "one-question" || want === "two-questions") asked = want;
    const late =
      place === "state" &&
      part.afterDisaster &&
      says.some((row) => row.kind === "disaster");
    say(
      part,
      late ? { wording: "afterDisaster", text: part.afterDisaster! } : {},
    );
    if ((place === "state" || place === "record") && refrain) {
      const first = pick("refrain", (row) =>
        (row.says ?? []).includes(refrain),
      );
      if (first) say(first);
    }
  }
  return {
    voice,
    kind,
    style: RULES.formalKinds[kind]!.style,
    says,
    stands,
    fills,
  };
}

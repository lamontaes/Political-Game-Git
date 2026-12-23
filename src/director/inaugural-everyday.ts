/**
 * The opening speech of a President who talks like anyone else: the explainer,
 * the blunt one, the neighbor and the fighter. The kind of speech sets an
 * order of places, and each place takes the part that is truest here and most
 * theirs, never one that says again what the speech has already said.
 */
import { P } from "../core2/parameters";
import {
  INAUGURAL_WORDS,
  joinId,
  type SpeechPart,
  type StandSide,
} from "../english/inaugural-words";
import { lean, speechNumber, type SpokenStand } from "./inaugural-facts";
import {
  RULES,
  answerFirst,
  answersTrouble,
  best,
  clashes,
  firstTermWins,
  hasOpener,
  hasWords,
  holdsAll,
  kindFor,
  orderOf,
  rankedStands,
  saidWins,
  saying,
  type KindRow,
  type PickedSpeech,
  type Saying,
  type Speaker,
} from "./inaugural-picks";

const isPoint = (place: string) => place.startsWith("aim");
/** Stands said as a no: they keep a law or keep one out. */
const isNo = (side: StandSide) => side === "wont" || side === "keep";

/** Every four-word run of a text, to hear when a part says again what another said. */
function runs(text: readonly string[]): Set<string> {
  const words =
    text
      .join(" ")
      .toLowerCase()
      .match(/[a-z']+/g) ?? [];
  const long = P.two + P.two;
  return new Set(
    words
      .slice(P.zero, words.length - long + P.one)
      .map((_, at) => words.slice(at, at + long).join(" ")),
  );
}
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Whether a part ends on a short sentence, for effect. */
const landsShort = (part: SpeechPart) =>
  wordCount((part.text.at(-P.one) ?? "").replace("{bless}", "")) <=
  speechNumber("shortTail");

/** The order's places, with what this President and this month put in or take out. */
function placesOf(
  speaker: Speaker,
  kind: string,
  row: KindRow,
  dropped: readonly string[],
  added: readonly string[],
): string[] {
  const { holds, trouble, traits } = speaker.facts;
  let places = [...orderOf(speaker, row, kind)];
  const afterPoints = () =>
    places.reduce(
      (last, key, at) => (isPoint(key) ? at + P.one : last),
      P.zero,
    );
  const second = holds.has("term2");
  // A second-term speech always answers for the first term.
  if (second && kind !== "report") {
    places = places.map((key) => (key === "trouble" ? "record" : key));
    if (!row.own || !places.includes("record")) {
      places = places.filter((key) => key !== "record");
      const person = places.indexOf("one1");
      places.splice(
        row.own && person > P.zero ? person : P.one,
        P.zero,
        "record",
      );
    }
  }
  // This month's disaster is always named; last year's by a President who dwells on people.
  const cares = lean(traits, RULES.caresFacets) > P.zero;
  if (holds.has("dis.month") && kind !== "storm") {
    places = places.map((key) => (key.includes("disaster") ? "disaster" : key));
    if (!places.includes("disaster"))
      places.splice(afterPoints(), P.zero, "disaster");
  } else if (holds.has("dis.year")) {
    if (cares && row.own && kind !== "light")
      places.splice(afterPoints(), P.zero, "disaster");
    if (!cares)
      places = places.flatMap((key) => {
        const rest = key
          .split("|")
          .filter((at) => at !== "disaster")
          .join("|");
        return rest ? [rest] : [];
      });
  }
  // Bad news is never left out.
  if (
    trouble.length &&
    kind !== "bad" &&
    !places.includes("record") &&
    !places.includes("trouble")
  )
    places.splice(P.one, P.zero, "trouble");
  // These three argue their stands inside them.
  if (speaker.voice !== "explainer")
    places = places.filter((key) => key !== "case1");
  for (const place of added) {
    if (
      places.join(" ").includes(place.split("|")[P.zero]!) &&
      place !== "vp" &&
      place !== "aim3"
    )
      continue;
    const firstPoint = places.findIndex(isPoint);
    const person = places.some((key) => key.startsWith("one"));
    const beforeEnd = places.findIndex(
      (key, at) =>
        at >= afterPoints() &&
        (key.startsWith("ask") ||
          (kind !== "floor" && key.startsWith("congress"))),
    );
    const at = place.startsWith("who")
      ? person
        ? P.one
        : firstPoint
      : place === "aim3" || place === "toyou"
        ? afterPoints()
        : beforeEnd < P.zero
          ? places.length - P.one
          : beforeEnd;
    places.splice(at, P.zero, place);
  }
  for (const place of dropped) {
    const again = /^(doubt|rail)2$/.exec(place)?.[P.one];
    const key = again ?? place;
    if (again && places.filter((row_) => row_ === again).length < P.two)
      continue;
    const at = places.lastIndexOf(key);
    if (at >= P.zero) places.splice(at, P.one);
  }
  return places;
}

/** The stands in the order they're spoken on: like beside like, and never opening on the debt, the capital or Congress's stocks. */
function inOrder(
  chosen: readonly SpokenStand[],
  answered: boolean,
): SpokenStand[] {
  const groupOf = (row: SpokenStand) => RULES.groups[row.question]!;
  const near = (a: string, b: string) =>
    a === b
      ? P.zero
      : RULES.nearGroups.some(
            ([x, y]) => (x === a && y === b) || (x === b && y === a),
          )
        ? P.one
        : P.two;
  const left = [...chosen];
  const out = left.splice(P.zero, P.one);
  while (left.length) {
    const last = groupOf(out.at(-P.one)!);
    left.sort((a, b) => near(last, groupOf(a)) - near(last, groupOf(b)));
    out.push(left.shift()!);
  }
  return out.length > P.one &&
    RULES.neverOpens.includes(out[P.zero]!.question) &&
    !answered
    ? [...out.slice(P.one), out[P.zero]!]
    : out;
}

/** The speech, built once to a kind with some places dropped or added. */
export function buildEveryday(
  speaker: Speaker,
  kind = kindFor(
    speaker,
    RULES.kinds,
    (key) =>
      RULES.voices[speaker.voice].kinds!.includes(key) &&
      // A speech about one thing needs one it may open on.
      (key !== "one" || hasOpener(speaker.voice, speaker.facts)),
  ),
  dropped: readonly string[] = [],
  added: readonly string[] = [],
): PickedSpeech {
  const { facts, voice, tie } = speaker;
  const row = RULES.kinds[kind]!;
  const mood = row.mood ?? (row.own ? kind : undefined);
  const places = placesOf(speaker, kind, row, dropped, added);
  const holds = new Set(facts.holds.keys());
  if (kind === "doubt") holds.add("doubtful");

  const ranked = rankedStands(speaker).filter((row) => hasWords(voice, row));
  const need = places.filter(isPoint).length;
  const first = answerFirst(ranked, facts);
  const chosen = first ? [first] : [];
  for (const stand of ranked) {
    if (chosen.length >= need) break;
    if (
      kind === "one" &&
      !chosen.length &&
      RULES.neverOpens.includes(stand.question)
    )
      continue;
    if (!chosen.includes(stand) && !clashes(stand, chosen)) chosen.push(stand);
  }
  if (first && !isNo(first.side)) holds.add("answer");
  const answered = holds.has("answer");
  const left = chosen.length ? inOrder(chosen, answered) : [];
  if (left.length && isNo(left[P.zero]!.side)) holds.add("firstno");
  const wins = firstTermWins(speaker, chosen);
  if (wins.length) holds.add("wins");
  if (wins.length > P.one) holds.add("wins2");

  const says: { row: Saying; part: SpeechPart }[] = [];
  const used = new Set<string>();
  const times = new Map<string, number>();
  const heard = new Set<string>();
  const tics = new Map<string, number>();
  let shortEnds = P.zero;
  let points = P.zero;
  let paired = false;
  let person: string | undefined;
  /** The bad news is told as one person living it, so it isn't said twice. */
  let livesIt = false;
  const saidKind = (key: string) => says.some((at) => at.part.kind === key);

  const fits = (part: SpeechPart, borrowed: boolean): boolean => {
    if (!(borrowed ? part.borrows : part.fits)?.includes(voice)) return false;
    if (used.has(part.id) || !holdsAll(part.when, holds)) return false;
    if (part.moods && !(mood && part.moods.includes(mood))) return false;
    if (part.person) {
      if (person && !part.person.includes(person)) return false;
      if (part.kind === "one1") {
        // Talking to someone in trouble leads to something that would help them.
        const lead = part.person[P.zero]!;
        const hurt = ["job", "price", "both"].includes(lead);
        if (hurt && !(answered && points === P.zero)) return false;
        if (livesIt && !hurt) return false;
        if (
          ["leftout", "novote"].includes(lead) &&
          (!left.length || isNo(left[P.zero]!.side))
        )
          return false;
      }
    }
    // These kinds open with a part written for them.
    if (
      part.kind === "open" &&
      !part.moods &&
      row.own &&
      kind !== "person" &&
      (!part.own || ["bad", "storm", "last"].includes(kind))
    )
      return false;
    if (part.kind === "end" && kind === "storm" && !part.moods) return false;
    if (
      part.says?.some(
        (key) =>
          (times.get(key) ?? P.zero) >= (RULES.mostTimesSaid[key] ?? P.one),
      )
    )
      return false;
    if (part.kind === "turn" && says.at(-P.one)?.part.kind !== "doubt")
      return false;
    if (part.place === "lead" && saidKind(part.kind)) return false;
    if (part.place === "follow" && !saidKind(part.kind)) return false;
    if (part.place === "late" && !points) return false;
    return true;
  };
  const score = (part: SpeechPart): number => {
    const low = part.text.join(" ").toLowerCase();
    const again =
      [...runs(part.text)].filter((run) => heard.has(run)).length +
      Object.entries(RULES.tics).filter(
        ([words, most]) =>
          (tics.get(words) ?? P.zero) + low.split(words).length - P.one > most,
      ).length +
      (landsShort(part) ? shortEnds * P.two : P.zero);
    const true_ = (part.when ?? []).filter(
      (key) => !RULES.plainFacts.includes(key),
    ).length;
    return (
      (part.own ? speechNumber("ownWeight") : P.zero) +
      (part.voices.includes(voice) ? speechNumber("voiceWeight") : P.zero) +
      (mood && part.moods?.includes(mood)
        ? speechNumber("moodWeight")
        : P.zero) +
      speechNumber("trueWeight") * Math.min(speechNumber("mostTrue"), true_) -
      speechNumber("repeatWeight") * again
    );
  };
  const choose = (rows: readonly SpeechPart[]) =>
    // The seed's number is added to the score, so it can put a part ahead of one that scores
    // up to a point higher, not only settle a tie.
    best(
      rows,
      (part) => score(part) + tie(`part/${part.id}`),
      () => P.zero,
    );
  const pick = (
    want: string,
    also: (part: SpeechPart) => boolean = () => true,
  ): SpeechPart | undefined => {
    for (const borrowed of [false, true]) {
      const rows = INAUGURAL_WORDS.parts.filter(
        (part) => part.kind === want && fits(part, borrowed) && also(part),
      );
      // A voice with words of its own uses them.
      const own =
        voice === "explainer"
          ? []
          : rows.filter(
              (part) =>
                part.own ||
                (part.voices.length === P.one && part.voices[P.zero] === voice),
            );
      const found = choose(own.length ? own : rows);
      if (found) return found;
    }
    return undefined;
  };
  const say = (part: SpeechPart, stands: readonly SpokenStand[] = []) => {
    says.push({ part, row: saying(speaker, part, { stands }) });
    used.add(part.id);
    if (part.kind === "one1") person = part.person?.[P.zero];
    if (!["open", "end"].includes(part.kind) && landsShort(part))
      shortEnds += P.one;
    for (const key of part.says ?? [])
      times.set(key, (times.get(key) ?? P.zero) + P.one);
    for (const run of runs(part.text)) heard.add(run);
    const low = part.text.join(" ").toLowerCase();
    for (const words of Object.keys(RULES.tics))
      tics.set(
        words,
        (tics.get(words) ?? P.zero) + low.split(words).length - P.one,
      );
  };

  const sayPoint = () => {
    const opens = points === P.zero;
    if (!left.length) {
      if (!opens) return;
      // A President with nothing to ask for says so, once, where the first stand goes.
      const part = pick("nolist");
      if (!part)
        throw new Error(`The ${voice} has no words for having no stand`);
      say(part);
      points += P.one;
      return;
    }
    const pair =
      paired || left.length < P.two
        ? undefined
        : choose(
            INAUGURAL_WORDS.parts.filter(
              (part) =>
                part.kind === "pair" &&
                fits(part, false) &&
                !(part.order === "notfirst" && opens) &&
                part.stands![left[P.zero]!.question] !== undefined &&
                Object.entries(part.stands!).every(([question, side]) =>
                  left.some(
                    (at) => at.question === question && at.side === side,
                  ),
                ),
            ),
          );
    if (pair) {
      const both = left.filter((at) => pair.stands![at.question] !== undefined);
      say(pair, both);
      for (const at of both) left.splice(left.indexOf(at), P.one);
      paired = true;
    } else {
      const stand = left.shift()!;
      const answers = opens && answered && answersTrouble(stand, facts.trouble);
      const part = pick(
        "aim",
        (at) =>
          at.question === stand.question &&
          at.side === stand.side &&
          !at.notWhenTrouble?.some((key) => facts.trouble.includes(key)) &&
          !(
            at.order === "first" && !(opens && facts.trouble.includes("jobs"))
          ) &&
          !(at.order === "notfirst" && opens) &&
          !(answers && !at.answers?.some((key) => facts.trouble.includes(key))),
      );
      if (!part)
        throw new Error(
          `The ${voice} has no words for ${stand.side} ${stand.question}`,
        );
      say(part, [stand]);
    }
    points += P.one;
  };

  /** Places a speech may go without when nothing true fits. */
  const REQUIRED = ["open", "record", "trouble", "end"];
  places.forEach((place, at) => {
    const next = places[at + P.one];
    if (
      kind === "person" &&
      answered &&
      holds.has("term1") &&
      next === "one1" &&
      place === "trouble"
    ) {
      livesIt = true;
      return;
    }
    if (isPoint(place)) return sayPoint();
    if (place === "case1") {
      const last = says.at(-P.one);
      if (last?.part.kind !== "aim") return;
      const stand = last.row.stands[P.zero]!;
      const part = pick(
        "case",
        (row_) =>
          row_.question === stand.question &&
          !!row_.sides?.includes(stand.side),
      );
      if (part) say(part, [stand]);
      return;
    }
    const leadsRight = (part: SpeechPart) =>
      !(
        (kind === "storm" &&
          part.kind === "ask" &&
          !part.says?.includes("help-disaster")) ||
        (part.id === "storm.same-time" && next === "ask") ||
        (part.leadsTo === "aim" && !(next === "aim1" && answered)) ||
        (part.leadsTo === "record" && next !== "record") ||
        (part.leadsTo === "trouble" && next !== "trouble" && next !== "rail")
      );
    for (const want of place.split("|")) {
      if (want === "disaster" && !holds.has("disaster")) continue;
      const part = pick(want, leadsRight);
      if (part) return say(part);
    }
    if (REQUIRED.includes(place))
      throw new Error(`Nothing the ${voice} says fits the ${place}`);
  });

  return {
    voice,
    kind,
    style: row.style,
    stands: chosen,
    fills: { wins: saidWins(wins, false), Wins: saidWins(wins, true) },
    says: withLeads(speaker, says, { kind, answered, chosen }),
  };
}

/** Each part with the line that leads into it, where the part before doesn't. */
function withLeads(
  speaker: Speaker,
  says: readonly { row: Saying; part: SpeechPart }[],
  at: {
    readonly kind: string;
    readonly answered: boolean;
    readonly chosen: readonly SpokenStand[];
  },
): Saying[] {
  const { facts, voice, tie } = speaker;
  const used = new Set<string>();
  const lead = (wants: readonly string[], side?: StandSide) => {
    for (const want of wants) {
      // The debt is led into only beside something the President would spend on.
      if (
        want === RULES.debtClash.question &&
        !at.chosen.some(
          (row) =>
            RULES.debtClash.against.includes(row.question) &&
            row.side === "want",
        )
      )
        continue;
      const line = best(
        INAUGURAL_WORDS.joins.filter(
          (row) =>
            row.before === want &&
            row.fits.includes(voice) &&
            (!row.sides || (side && row.sides.includes(side))) &&
            !used.has(row.text) &&
            // A second step is only named right after the first.
            !(
              row.rightAfter &&
              !(used.size === P.one && used.has(row.rightAfter))
            ),
        ),
        (row) => (row.voices.includes(voice) ? P.one : P.zero),
        (row) => tie(`join/${row.text}`),
      );
      if (line) {
        used.add(line.text);
        return { id: joinId(line), text: line.text };
      }
    }
    return undefined;
  };
  let first = true;
  return says.map(({ row, part }, place) => {
    const before = says[place - P.one];
    if (!before) return row;
    const from = before.part;
    const pointed = ["aim", "pair", "case"].includes(from.kind);
    let found: Saying["lead"];
    if (part.kind === "aim" || part.kind === "pair") {
      const stand = row.stands[P.zero]!;
      const no = row.stands.every((entry) => isNo(entry.side));
      if (first) {
        if (from.leadsTo !== "aim" && !RULES.joins.leadsOn.includes(from.id))
          found =
            from.kind === "congress" && !no
              ? lead(["first-after-congress"])
              : (["trouble", "record"].includes(from.kind) ||
                    at.kind === "bad") &&
                  facts.trouble.length &&
                  !at.answered
                ? lead([no ? "first-still-hard-no" : "first-still-hard"])
                : lead([no ? "first-no" : "first"]);
        first = false;
      } else if (from.kind === "one3") {
        if (!RULES.joins.leadsOn.includes(from.id)) found = lead(["after-one"]);
      } else if (part.order !== "notfirst") {
        const last = before.row.stands[P.zero];
        const same =
          last && RULES.groups[last.question] === RULES.groups[stand.question];
        found =
          part.kind === "pair" || same
            ? lead(["next"])
            : lead([stand.question, "next"], stand.side);
      }
      return found ? { ...row, lead: found } : row;
    }
    const special = RULES.joins.leadFor[part.id];
    if (RULES.joins.noLead.includes(part.id)) return row;
    if (special) {
      if (from.kind !== "disaster" && from.kind !== "open")
        found = lead([special]);
    } else if (part.kind === "who") {
      if (from.kind !== "open" && !from.kind.startsWith("one"))
        found = lead(["who"]);
    } else if (part.kind === "trouble") {
      if (from.kind === "congress" && at.kind === "floor")
        found = lead(["trouble-after-congress"]);
      else if (pointed || from.kind === "congress")
        found = lead(["trouble-late"]);
    } else if (part.kind === "record") {
      found =
        at.kind === "straight"
          ? lead(["record-late"])
          : at.kind === "storm"
            ? lead(["record-after-storm"])
            : ["who", "vp", "country", "others"].includes(from.kind)
              ? lead(["record-mid"])
              : from.kind === "open" &&
                  from.leadsTo !== "record" &&
                  RULES.joins.recordFirst.includes(part.id)
                ? lead(["record-first"])
                : undefined;
    } else if (part.kind === "country") {
      if (pointed) found = lead(["country"]);
      else if (
        ["congress", "disaster", "others", "vp", "toyou"].includes(from.kind)
      )
        found = lead(["country-late"]);
    } else if (part.kind === "others") {
      if (pointed) found = lead(["others-aim"]);
      else if (["disaster", "ask", "country"].includes(from.kind))
        found = lead(["others-late"]);
    } else if (part.kind === "congress" && at.kind !== "floor") {
      if (from.kind === "disaster")
        found = lead([
          facts.holds.has("dis.month")
            ? "congress-after-disaster"
            : "congress-no",
        ]);
      else if (pointed)
        found = lead([
          at.chosen.some((entry) => !isNo(entry.side))
            ? "congress"
            : "congress-no",
        ]);
    }
    return found ? { ...row, lead: found } : row;
  });
}

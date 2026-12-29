import h from "../../../data/english/pages/H002.json" with { type: "json" };
import { P } from "../../core2/parameters";
import type { PageTalk, PageLine } from "./page-format";
import {
  answerTalk,
  viewTalk,
  silentTalk,
  type PageWorld,
  type Meanings,
} from "./page-talk";

// H002's numbered lists are notes in the import. Map only reviewed paragraphs
// to PageTalk. A revised source needs a new check before reusing these numbers.
const notes = new Map(
  h.parts.flatMap((p) => p.notes.map((n) => [n.at, n.text] as const)),
);
function source(at: number) {
  const text = notes.get(at);
  if (!text) throw new Error(`H002 paragraph ${at} missing`);
  return text.replace(/^- /, "");
}
const directions = [13, 27, 40, 90, 92, 107, 146, 162];
const meaning: Meanings = (_s, at) =>
  directions.includes(at) ? { shown: true } : undefined;
function line(at: number): PageLine {
  // H002 444–462: use the writer's own short variants when a detail
  // isn't established. Keep the paragraph of the words actually delivered.
  const safe: Record<number, [number, number]> = {
    8: [448, 1],
    9: [447, 1],
    17: [450, 2],
    18: [453, 1],
    42: [451, 1],
    94: [455, 1],
    102: [462, 2],
    103: [462, 3],
    109: [461, 3],
  };
  const alt = safe[at];
  if (alt) {
    const [paragraph, index] = alt;
    const words = Array.from(source(paragraph).matchAll(/"([^"]+)"/g))[
      index
    ]?.[1];
    if (!words) throw new Error(`Missing H002 alternative ${paragraph}`);
    return { at: paragraph, who: "Them", bits: [{ say: words }] };
  }
  // 15 gives the exact omission. No assertion about the weather.
  if (at === 15) {
    const [sentence, instruction] = source(at).split(" [");
    const omit = instruction?.split('"')[1];
    if (!sentence || !omit || !sentence.includes(omit))
      throw new Error("Check H002 15");
    return {
      at,
      who: "Them",
      bits: [{ say: sentence.replace(" " + omit, ".") }],
    };
  }
  const text = source(at);
  if (text.includes("[")) throw new Error(`Unresolved H002 condition ${at}`);
  const bits = text
    .split(/(\([^()]+\))/)
    .filter(Boolean)
    .map((s) =>
      s.startsWith("(")
        ? { note: s.slice(1, -1), mark: "(" as const }
        : { say: s },
    );
  return { at, who: "Them", bits };
}
function pick(at: number, reply: number) {
  const words = source(at).match(/^"[^"]+"/)?.[0];
  if (!words) throw new Error(`H002 pick ${at} missing`);
  return { at, bits: [{ say: words }], then: [line(reply)] };
}

export function h002(world: PageWorld, voice: number, minute: number) {
  if (
    h.text !== "30a985e5141aeabb" ||
    ![1, 2, 4, 6, 7, 8, 10, 11].includes(voice)
  )
    return null;
  const again = world.fact("talk.came-back");
  if (
    again === undefined ||
    (!again && world.fact("talk.know-each-other") !== false)
  )
    return null;
  if (
    !again &&
    voice === 11 &&
    minute >= (P.hoursPerDay / P.two) * P.minutesPerHour
  )
    return null;
  const third = world.fact("talk.third-in-a-row");
  if (again && third === undefined) return null;
  const talk: PageTalk = {
    opens: [line((again ? (third ? 140 : 101) : 7) + voice)],
    // 41 requires a real closing time. 73 is spoken departure, never silent Leave.
    picks: again
      ? [pick(154, 73 + voice), pick(156, 156 + voice)]
      : [
          pick(21, 21 + voice),
          ...(voice === 7 ? [] : [pick(34, 34 + voice)]),
          pick(73, 73 + voice),
        ],
    silence: [line(86 + voice)],
  };
  const view = viewTalk(talk, meaning, world);
  if (!view) return null;
  return {
    view,
    answer: (at: number) => answerTalk(talk, at, meaning, world),
    silence: () => silentTalk(talk, meaning, world),
  };
}

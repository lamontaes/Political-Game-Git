/**
 * The sentences over a town area's numbers on Metrics, filled from the same
 * years the table shows (data/english/metrics-report.json). Nothing here
 * reads the world: the view hands over each figure's years and how the screen
 * says a value, so a sentence can never disagree with the table.
 */
import bank from "../../data/english/metrics-report.json" with { type: "json" };

export interface ReportLine {
  readonly key: string;
  readonly history: readonly { year: number; value: number }[];
  /** A value as the screen shows it. */
  readonly say: (value: number) => string;
  /** A value as the number that shown words stand for, so moves compare as shown. */
  readonly shown: (value: number) => number;
}

const SUBJECTS: Readonly<Record<string, string>> = bank.subjects;

function fill(template: string, words: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const word = words[name];
    if (word === undefined) throw new Error(`No "${name}" for a sentence.`);
    return word;
  });
}

function sentence(line: ReportLine): { text: string; flat: boolean } | null {
  const points = line.history;
  if (points.length < 2) return null;
  const who = SUBJECTS[line.key];
  if (!who) throw new Error(`Metrics has no subject for "${line.key}".`);
  const first = points[0]!;
  const last = points.at(-1)!;
  const year = (n: number) => String(n);
  if (points.every((p) => line.say(p.value) === line.say(first.value)))
    return {
      flat: true,
      text: fill(bank.flat, {
        who,
        value: line.say(first.value),
        fromYear: year(first.year),
        toYear: year(last.year),
      }),
    };
  const values = points.map((p) => line.shown(p.value));
  const range = Math.max(...values) - Math.min(...values);
  let best: number | undefined;
  const move = (i: number) => Math.abs(values[i]! - values[i - 1]!);
  for (let i = 1; i < points.length; i += 1) {
    if (points[i]!.year - points[i - 1]!.year !== 1) continue;
    if (best === undefined || move(i) > move(best)) best = i;
  }
  const moved = (from: typeof first, to: typeof first, template: string) =>
    fill(template, {
      who,
      verb:
        line.shown(to.value) > line.shown(from.value) ? bank.rose : bank.fell,
      from: line.say(from.value),
      fromYear: year(from.year),
      to: line.say(to.value),
      toYear: year(to.year),
      now: line.say(last.value),
      nowYear: year(last.year),
    });
  if (
    best !== undefined &&
    move(best) > 0 &&
    move(best) >= bank.dominantMoveShare * range
  ) {
    const from = points[best - 1]!;
    const to = points[best]!;
    const held = points
      .slice(best + 1)
      .every((p) => line.say(p.value) === line.say(to.value));
    const template =
      to.year === last.year
        ? bank.moved
        : held
          ? bank.movedThenHeld
          : bank.movedThenStood;
    return { flat: false, text: moved(from, to, template) };
  }
  if (line.say(first.value) === line.say(last.value)) return null;
  return { flat: false, text: moved(first, last, bank.moved) };
}

/** Up to two sentences: the figures that moved, then one that never did. "" when the years hold nothing to say. */
export function metricsReport(lines: readonly ReportLine[]): string {
  const moving: string[] = [];
  const flat: string[] = [];
  for (const line of lines) {
    const made = sentence(line);
    if (made) (made.flat ? flat : moving).push(made.text);
  }
  const out = moving.slice(0, bank.sentenceLimit);
  if (out.length < bank.sentenceLimit && flat.length) out.push(flat[0]!);
  return out.join(" ");
}

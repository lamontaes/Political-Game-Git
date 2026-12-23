/**
 * The loading screen's lines (owner, Dec 1 and Dec 23, 2026: "I want them all
 * to be the quips and stuff", and never the location). The words are the
 * loading-steps bank. Lines that share a move are one run ("Printing money.",
 * "Printing more money."): a run shows together and in order, and the runs are
 * shuffled for each load. Nothing is filled in, so no line can name the place.
 */
import loadingStepsBank from "../../data/english/parts/loading-steps.json" with { type: "json" };
import { admittedParts } from "./bank-parts";

interface LinePart {
  readonly key: string;
  readonly move: string;
  readonly text: string;
}

/** Every line, in one load's order. `draw` answers from 0 up to 1. */
export function loadingLines(draw: () => number): string[] {
  const runs = new Map<string, string[]>();
  for (const part of admittedParts(loadingStepsBank.parts as LinePart[])) {
    const run = runs.get(part.move);
    if (run) run.push(part.text);
    else runs.set(part.move, [part.text]);
  }
  const order = [...runs.values()];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(draw() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order.flat();
}

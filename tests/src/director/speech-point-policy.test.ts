import type { EntityId } from "../../../src/core2/kernel/brands";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import { officialsIn } from "../../../src/core2/modules/officials";
import { townSeats } from "../../../src/core2/offices-reads";
import {
  type AddressTelling,
  addressTelling,
  presidentSpeaker,
  tellingOfPlan,
} from "../../../src/director/address-telling";
import {
  localAddressTelling,
  localSpeaker,
} from "../../../src/director/local-address";
import { planSpeech } from "../../../src/director/speech-outline";
import {
  leadSectionFacts,
  pointSectionFacts,
  withPolicyFacts,
} from "../../../src/english/outline-planner";

// Every kind the one speech planner plans (the CTO, Dec 11, 8:28 PM, on
// #10703): in a section said on a further point, the only policy a line can
// be gated on is that point's own question, never the lead's or the one
// before it, which the point's turn, theme name and figures also cite
// (Woodland, Pennsylvania: a stump's second point played a lead-question line
// beside its own side and law); and the text's own sections, the opening
// story and a response's turn among them, are gated on the lead's question
// alone (9:35 PM). A floor speech says one question and has no
// further point. Drawn places, a seed the builder did not choose; each place
// passed over is named with the kinds it gave no further point.
const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const TRIES = 4;
const FURTHER = [
  "state-of-the-union",
  "state-of-the-state",
  "town-address",
  "campaign-speech",
] as const;

/** The policy facts a fact set adds for one question cited as `question:<key>`. */
function policyOf(question: string): string {
  return Object.keys(
    withPolicyFacts({
      q: { text: "yes", sourceRecordIds: [question as EntityId] },
    }),
  ).find((key) => key.startsWith("policy:"))!;
}

function tellings(seed: string, n: number) {
  const place = drawPlace(`${seed}:${n}`, "speech-point-policy");
  const where = `${place.name} (${place.key}), seed ${seed}:${n}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const out = new Map<string, AddressTelling | null>();
  const official = officialsIn(api, "US:president")[0];
  const president = official ? core.people.get(official.id) : undefined;
  for (const kind of ["state-of-the-union"] as const)
    out.set(
      kind,
      official && president
        ? addressTelling(
            core,
            kind,
            presidentSpeaker(president, official),
            `test:${kind}:${core.date}`,
          )
        : null,
    );
  out.set("state-of-the-state", localAddressTelling(core, "state"));
  out.set("town-address", localAddressTelling(core, "town"));
  const seats = townSeats(api).filter((row) => row.holder);
  const stump = seats[0];
  out.set(
    "campaign-speech",
    stump
      ? addressTelling(
          core,
          "campaign-speech",
          {
            person: core.people.get(stump.holder!.personId!)!,
            jurisdiction: stump.office.jurisdiction,
            serviceStart: stump.holder!.serviceStart ?? stump.holder!.startDate,
            local: localSpeaker(core, stump.holder!, stump.office, null),
          },
          stump.office.id,
        )
      : null,
  );
  // A member's floor speech on a measure of two of the questions their body
  // decides, planned as composeFloorSpeech plans it.
  const member = seats.at(-1);
  if (member) {
    const local = localSpeaker(core, member.holder!, member.office, null);
    const speaker = {
      person: core.people.get(member.holder!.personId!)!,
      jurisdiction: member.office.jurisdiction,
      serviceStart: member.holder!.serviceStart ?? member.holder!.startDate,
      local: { ...local, questions: local.questions.slice(0, 2) },
    };
    out.set(
      "floor-speech",
      tellingOfPlan(
        core,
        "floor-speech",
        speaker,
        planSpeech(core, "floor-speech", speaker),
        `test:floor:${core.date}`,
      ),
    );
  }
  return { where, out };
}

describe("a speech's further point", () => {
  it(
    "is said with its own question's policy alone, in every kind the planner plans",
    { timeout: TRIES * 240_000 },
    () => {
      const was = setBookkeeping(false);
      try {
        const covered = new Map<string, string>();
        const passed: string[] = [];
        let draws = 0;
        for (let n = 0; n < TRIES && covered.size < FURTHER.length; n += 1) {
          draws = n + 1;
          const { where, out } = tellings(SEED, n);
          const missing: string[] = [];
          for (const [kind, telling] of out) {
            const points = telling?.input.points ?? [];
            if (kind === "floor-speech") {
              // One question, said in the text's own sections.
              expect(points, `${kind}, ${where}`).toEqual([]);
              continue;
            }
            if (!points.length) {
              if (!covered.has(kind)) missing.push(kind);
              continue;
            }
            const text = withPolicyFacts(telling!.input.facts);
            // The text's own sections are said with the lead's question's
            // policy alone, though its turn, theme name and asks cite the
            // further points' questions too (the CTO, Dec 11, 9:35 PM).
            const lead = (
              telling!.input.facts.about?.sourceRecordIds ?? []
            ).filter((id) => id.startsWith("question:"));
            expect(lead, `${kind} lead, ${where}`).toHaveLength(1);
            expect(
              Object.keys(leadSectionFacts(text, points))
                .filter((key) => key.startsWith("policy:"))
                .sort(),
              `${kind} lead, ${where}`,
            ).toEqual([policyOf(lead[0]!)]);
            for (const [at, point] of points.entries()) {
              const own = (point.about?.sourceRecordIds ?? []).filter((id) =>
                id.startsWith("question:"),
              );
              expect(own, `${kind} point ${at + 2}, ${where}`).toHaveLength(1);
              const policies = Object.keys(pointSectionFacts(text, point))
                .filter((key) => key.startsWith("policy:"))
                .sort();
              expect(policies, `${kind} point ${at + 2}, ${where}`).toEqual([
                policyOf(own[0]!),
              ]);
            }
            covered.set(kind, where);
          }
          if (missing.length)
            passed.push(`${where}: no further point in ${missing.join(", ")}`);
        }
        const left = FURTHER.filter((kind) => !covered.has(kind));
        expect(
          left,
          `no further point found; places passed over: ${passed.join("; ")}`,
        ).toEqual([]);
        console.log(
          `draws: ${draws}; places passed over: ${passed.join("; ") || "none"}`,
        );
      } finally {
        setBookkeeping(was);
      }
    },
  );
});

import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { officialsIn } from "../../../src/core2/modules/officials";
import { coreAPI } from "../../../src/core2/state";
import { partsOf } from "../../../src/director/address-render";
import {
  inauguralFacts,
  lean,
  type InauguralFacts,
  type SpokenStand,
} from "../../../src/director/inaugural-facts";
import {
  canSpeak,
  RULES,
  tieOf,
  voiceOf,
} from "../../../src/director/inaugural-picks";
import {
  fitted,
  inauguralSpeech,
} from "../../../src/director/inaugural-speech";
import { composeOpeningStory } from "../../../src/director/opening-story";
import { standsAt } from "../../../src/director/speech-outline";
import {
  INAUGURAL_WORDS,
  type StandSide,
  type Trouble,
  type Voice,
} from "../../../src/english/inaugural-words";

// The President's opening speech, over drawn worlds and drawn temperaments:
// it is whole, it never argues against the President's own record, and it
// never leaves out the bad news.
const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const WORLDS = 2;
const PEOPLE = 150;
setBookkeeping(false);

interface Heard {
  readonly where: string;
  readonly speech: ReturnType<typeof inauguralSpeech>;
  readonly parts: readonly string[];
}
const heard: Heard[] = [];
/** The same worlds' facts, with a President who holds no view on any law. */
const quiet: { where: string; stands: number; parts: readonly string[] }[] = [];
const opened: { where: string; ok: boolean; kind: string | undefined }[] = [];
/** A President on record and the words this world's own records fill, for the made-up ones below. */
let drawn:
  | {
      official: Parameters<typeof fitted>[1];
      fills: InauguralFacts["fills"];
    }
  | undefined;
const recorded = new Map<string, ReadonlyMap<string, number>>();

beforeAll(() => {
  for (let at = 0; at < WORLDS; at += 1) {
    const place = drawPlace(`${SEED}:${at}`, "inaugural-speech");
    const town = `${place.name} (${place.key}), seed ${SEED}:${at}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core } = world;
    const official = officialsIn(coreAPI(core), "US:president")[0]!;
    const president = core.people.get(official.id)!;
    const story = composeOpeningStory(core, world.playerId!);
    opened.push({
      where: town,
      kind: story?.speechKind,
      ok: !!story?.address.rememberedLine.stand,
    });
    recorded.set(
      town,
      new Map(
        standsAt(coreAPI(core), official, "federal", "US").map((row) => [
          row.question,
          row.stance,
        ]),
      ),
    );
    const facts = inauguralFacts(core, president, official);
    drawn ??= { official, fills: facts.fills };
    const none = {
      ...facts,
      stands: [],
      firstTerm: [],
    };
    for (const voice of Object.keys(RULES.voices) as Voice[]) {
      if (!canSpeak(voice, none)) continue;
      const speaker = {
        facts: none,
        voice,
        tie: (key: string) => tieOf(core.seed, key),
      };
      const { speech, sentences } = fitted(speaker, official);
      quiet.push({
        where: `${town}, no views, ${voice}/${speech.kind}`,
        stands: speech.stands.length,
        parts: partsOf(sentences, true),
      });
    }
    for (let n = 0; n < PEOPLE; n += 1) {
      const traits = Object.fromEntries(
        Object.keys(president.traits).map((facet) => [
          facet,
          Math.floor(tieOf(`${SEED}:${at}:${n}`, facet) * 5) - 2,
        ]),
      );
      const speech = inauguralSpeech(core, { ...president, traits }, official);
      heard.push({
        where: `${town}, temperament ${n}, ${speech.speech.voice}/${speech.speech.kind}`,
        speech,
        parts: partsOf(speech.sentences, true),
      });
    }
  }
}, 180_000);
afterAll(() => setBookkeeping(true));

/** Things only the picture of the inaugural stand shows, which the first box plays over. */
const FIRST_PICTURE =
  /these steps|the band|this (?:stage|platform|podium|dome|building|Capitol|crowd)/i;
/** What is wrong with a speech's words as said, sentence by sentence. */
function wordFaults(
  sentences: readonly { part: number; text: string }[],
): string[] {
  return sentences.flatMap(({ part, text }) => [
    ...(/[{}]|undefined|\s{2}|\s[.,]|^\s|\s$/.test(text)
      ? [`badly filled: "${text}"`]
      : []),
    ...(part > 0 && FIRST_PICTURE.test(text)
      ? [`names what only the first picture shows: "${text}"`]
      : []),
  ]);
}

const place = (row: Heard, kind: string) =>
  row.speech.speech.says.findIndex((says) => says.kind === kind);

describe("the President's opening speech", () => {
  it("is the one the game opens on, and is remembered by a stand it takes", () => {
    for (const row of opened) {
      expect(row.kind, row.where).toBe("inaugural");
      expect(row.ok, row.where).toBe(true);
    }
  });

  it("is whole when the President holds no view on any law", () => {
    // The four everyday voices; a formal speech is built around a stand.
    expect(quiet).toHaveLength(WORLDS * 4);
    for (const { where, stands, parts } of quiet) {
      expect(stands, where).toBe(0);
      const text = parts.join(" ");
      expect(text, where).toContain("I'm not going to read you a list of laws");
      expect(text, where).not.toMatch(/[{}]|undefined|\s{2}|\s[.,]/);
      expect(parts.length, where).toBeGreaterThan(5);
    }
  });

  it("is said whole, with every slot filled, in no more boxes than the most", () => {
    for (const { where, parts, speech } of heard) {
      const text = parts.join(" ");
      expect(wordFaults(speech.sentences), where).toEqual([]);
      expect(text, where).not.toMatch(/[{}]|undefined|\s{2}|\s[.,]/);
      expect(text, `${where} ends on the blessing`).toMatch(
        /(?:God|bless|Thank)[^.]*\.$/,
      );
      expect(parts.length, where).toBeLessThanOrEqual(
        RULES.numbers.mostBoxes.value,
      );
      expect(parts.length, where).toBeGreaterThan(5);
    }
  });

  it("takes every stand on the side the President's record has it", () => {
    for (const { where, speech } of heard) {
      expect(speech.points.length, where).toBeGreaterThan(0);
      const stands = recorded.get(where.split(", temperament")[0]!)!;
      for (const row of speech.speech.stands) {
        const stance = stands.get(row.question);
        expect(stance, `${where}: ${row.question}`).toBeDefined();
        const inForce = row.stand.law.inForce;
        const side =
          stance! > 0 ? (inForce ? "keep" : "want") : inForce ? "undo" : "wont";
        expect(row.side, `${where}: ${row.question}`).toBe(side);
      }
      // The words chosen are the ones written for that side.
      for (const says of speech.speech.says)
        for (const stand of says.stands) {
          const part = INAUGURAL_WORDS.parts.find((p) => p.id === says.id);
          const point = INAUGURAL_WORDS.bigPoints.find((p) => p.id === says.id);
          const written = part
            ? (part.stands?.[stand.question] ?? part.side)
            : point!.side;
          if (part?.kind === "case")
            expect(part.sides, where).toContain(stand.side);
          else expect(written, `${where}: ${says.id}`).toBe(stand.side);
        }
    }
  });

  it("says hard years are hard, and answers for a first term straight away", () => {
    for (const row of heard) {
      const { facts } = row.speech;
      const says = row.speech.speech.says.map((at) => at.kind);
      const told = row.speech.speech.says.some(
        (at) =>
          ["trouble", "record", "state"].includes(at.kind) ||
          at.when.some((key) => key.startsWith("trouble")),
      );
      if (facts.trouble.length)
        expect(told, `${row.where}: ${says.join(" ")}`).toBe(true);
      if (facts.holds.has("term2")) {
        expect(place(row, "record"), row.where).toBeGreaterThan(0);
        // A kind with an order written for it keeps its own place for it.
        if (!RULES.kinds[row.speech.speech.kind]?.own)
          expect(place(row, "record"), row.where).toBeLessThan(
            says.findIndex((kind) => kind === "aim" || kind === "pair"),
          );
      } else expect(says, row.where).not.toContain("record");
    }
  });

  it("says nothing twice, and follows a comeback only from a doubt", () => {
    for (const { where, speech } of heard) {
      const { says } = speech.speech;
      const ids = says.map((row) => `${row.id}/${row.wording}`);
      expect(new Set(ids).size, where).toBe(ids.length);
      const leads = says.flatMap((row) => row.lead?.text ?? []);
      expect(new Set(leads).size, where).toBe(leads.length);
      says.forEach((row, at) => {
        if (row.kind === "turn" && !RULES.voices[speech.speech.voice].formal)
          expect(says[at - 1]?.kind, where).toBe("doubt");
      });
    }
  });

  it("gives every temperament's voice, and different people different speeches", () => {
    const voices = new Set(heard.map((row) => row.speech.speech.voice));
    // A voice a world's facts bar is not given there; the rest in use are all
    // heard, and none that is not in use.
    const able = RULES.voicesInUse.filter((voice) =>
      heard.some((row) => canSpeak(voice, row.speech.facts)),
    );
    expect([...voices].sort(), SEED).toEqual([...able].sort());
    const texts = new Set(heard.map((row) => row.parts.join(" ")));
    // One President in one world with only the personality changed, so this is
    // how much personality does on its own, not how often two new games sound
    // alike (the made-up Presidents below count that). With five voices in use
    // three seeds gave 148, 154 and 156 of 300; with all eight, 186, 183 and
    // 192. It goes back to half when the three voices come back.
    expect(texts.size, SEED).toBeGreaterThan(heard.length * 0.4);
  });

  it("lets only an orator who dwells on a line say it again", () => {
    for (const { where, speech } of heard)
      if (speech.speech.says.some((row) => row.kind.startsWith("refrain")))
        expect(speech.speech.voice, where).toBe("orator");
    expect(lean({}, RULES.refrainFacets)).toBe(0);
  });
});

const HAZARDS = ["floods", "storms", "wildfires"] as const;
/** The words a disaster fills, worded as inaugural-facts.ts words them. */
function disasterFills(
  hazard: (typeof HAZARDS)[number] | null,
): Record<string, string | undefined> {
  const { fills, disasters } = INAUGURAL_WORDS;
  const where = "Ohio and Texas";
  const said = (text: string) =>
    text.replace("{where}", where).replace("{disaster}", hazard!);
  return {
    where: hazard ? where : undefined,
    hit: hazard ? said(fills.hit) : undefined,
    "home-hit": hazard ? disasters[hazard].home : undefined,
    scene: hazard ? disasters[hazard].scene : undefined,
    "this-months": hazard ? said(fills["this-months"]) : undefined,
    "last-years": hazard ? said(fills["last-years"]) : undefined,
    "Last-years": hazard ? said(fills["Last-years"]) : undefined,
  };
}

describe("every President there could be", () => {
  it("names nothing the first picture shows once the first box is past", () => {
    // Owner, Dec 22: "None of that works because it's not being shown on
    // screen." Only an opening plays over the inaugural stand.
    const written = [
      ...[...INAUGURAL_WORDS.parts, ...INAUGURAL_WORDS.formalParts]
        .filter((part) => part.kind !== "open")
        .flatMap((part) => [...part.text, ...(part.plainer ?? [])]),
      ...INAUGURAL_WORDS.bigPoints.flatMap((point) => [
        ...point.first,
        ...point.second,
      ]),
      ...INAUGURAL_WORDS.joins.map((join) => join.text),
    ];
    expect(written.length).toBeGreaterThan(1000);
    expect(written.filter((text) => FIRST_PICTURE.test(text))).toEqual([]);
  });

  // The drawn worlds hold only a few of the ways an election, a Congress and
  // four years can go. A second-term fighter with nothing passed had no words,
  // and that stopped a new game (Petal, Mississippi, seed feb74ade1d4d71e3).
  it("has words that read whole in every voice, whatever the years held", () => {
    const TRIES = 2500;
    const { official, fills } = drawn!;
    const draw = (key: string) => tieOf(SEED, `possible/${key}`);
    const one = <T>(key: string, of: readonly T[]): T =>
      of[Math.floor(draw(key) * of.length)]!;
    const facets = [
      ...new Set([
        ...Object.values(RULES.voices).flatMap((row) => row.facets),
        ...Object.values(RULES.kinds).flatMap((row) => row.pull),
        ...RULES.caresFacets,
        ...RULES.refrainFacets,
      ]),
    ];
    const silent = new Map<string, string>();
    let spoken = 0;
    const given = new Map<string, number>();
    const wholes: string[] = [];
    const openings: string[] = [];
    for (let n = 0; n < TRIES; n += 1) {
      const at = (key: string) => `${n}/${key}`;
      const year = one(at("year"), ["jobs", "prices", "both", "good", "calm"]);
      const trouble: Trouble[] =
        year === "both"
          ? ["jobs", "prices"]
          : year === "jobs" || year === "prices"
            ? [year]
            : [];
      const second = draw(at("term")) < 0.5;
      const congress = one(at("congress"), [
        "own",
        "other",
        "split",
        "tied",
        null,
      ]);
      const disaster = one(at("disaster"), [null, null, "month", "year"]);
      const hazard = one(at("hazard"), HAZARDS);
      const keys = [
        second ? "term2" : "term1",
        one(at("votes"), ["now.more", "now.fewer"]),
        second
          ? one(at("before"), ["then.more", "then.fewer"])
          : one(at("seat"), ["beat", "open.same", "open.other"]),
        ...(second ? [] : ["former"]),
        `prior.${one(at("prior"), ["vp", "governor", "senate", "cabinet", "none"])}`,
        one(at("vice"), ["vp.same", "vp.new"]),
        ...(congress ? [`congress.${congress}`] : []),
        ...(trouble.length ? ["trouble", `trouble.${year}`] : [year]),
        ...(disaster ? ["disaster", `dis.${disaster}`, `hz.${hazard}`] : []),
      ];
      const stands = [...INAUGURAL_WORDS.named].map((question): SpokenStand => {
        const side = one<StandSide>(at(question), [
          "want",
          "wont",
          "keep",
          "undo",
        ]);
        const inForce = side === "keep" || side === "undo";
        const pro = side === "want" || side === "keep";
        return {
          question,
          side,
          stand: {
            stance: (pro ? 1 : -1) * (0.2 + draw(at(`${question}/much`))),
            law: { inForce, id: "law" },
          },
        } as SpokenStand;
      });
      // Some want everything changed, so nothing was kept or held off.
      const restless = draw(at("restless")) < 0.3;
      const facts = {
        traits: Object.fromEntries(
          facets.map((facet) => [facet, Math.floor(draw(at(facet)) * 5) - 2]),
        ),
        holds: new Map(keys.map((key) => [key, ["record"]])),
        trouble,
        // Every seed also tries a President with no cause at all, and one whose
        // only causes are too small to open on (seed 34a4d5ec43fd87fd).
        stands:
          n % 50 === 0
            ? []
            : n % 50 === 1
              ? stands.filter((row) => RULES.neverOpens.includes(row.question))
              : restless
                ? stands.filter(
                    (row) => row.side === "want" || row.side === "undo",
                  )
                : stands,
        pull: new Map(),
        firstTerm: [],
        // The words an office, a Vice President and a policy fill are the drawn
        // world's; a disaster's are its own, and are missing without one.
        fills: {
          ...fills,
          // The drawn world's President may be in a second term, so has none.
          former: "Delacroix",
          ...disasterFills(disaster ? hazard : null),
        },
        hazard: disaster ? hazard : null,
      } as unknown as InauguralFacts;
      const voices = Object.entries(RULES.voices).filter(([voice]) =>
        canSpeak(voice as Voice, facts),
      );
      // The voices held back are read here too, so one put back in use is whole.
      const inUse = RULES.voicesInUse.filter((voice) => canSpeak(voice, facts));
      if (!inUse.length) silent.set("no voice can speak", keys.join(" "));
      else {
        const voice = voiceOf(facts, String(n));
        given.set(voice, (given.get(voice) ?? 0) + 1);
        const said = fitted(
          { facts, voice, tie: (key: string) => tieOf(String(n), key) },
          official,
        ).sentences.map((row) => row.text);
        wholes.push(said.join(" "));
        openings.push(said.slice(0, 3).join(" "));
        // A formal speech is built around a stand; without one, only the
        // explainer can speak.
        if (!inUse.some((name) => RULES.voices[name].formal))
          expect(voice, `${SEED}: ${keys.join(" ")}`).toBe("explainer");
      }
      spoken += inUse.length;
      for (const [voice] of voices) {
        const speaker = {
          facts,
          voice: voice as Voice,
          tie: (key: string) => tieOf(String(n), key),
        };
        try {
          for (const fault of wordFaults(fitted(speaker, official).sentences))
            silent.set(`${voice}: ${fault}`, keys.join(" "));
        } catch (error) {
          silent.set((error as Error).message, keys.join(" "));
        }
      }
    }
    expect(Object.fromEntries(silent), SEED).toEqual({});
    expect(
      Object.values(Object.fromEntries(given)).reduce((a, b) => a + b, 0),
    ).toBe(TRIES);
    // Every voice in use is some President's, and no other voice is.
    expect([...given.keys()].sort(), SEED).toEqual(
      [...RULES.voicesInUse].sort(),
    );
    // Hardly anyone loses a voice this way: of the five in use, only the orator
    // is often barred (a President who held no elected office before).
    process.stdout.write(
      `voices in use per President: ${spoken / TRIES}; given: ${JSON.stringify(Object.fromEntries(given))}\n`,
    );
    expect(spoken / TRIES, SEED).toBeGreaterThan(4.3);
    // What two New Games would sound like: each President's years, stands and
    // disasters are their own, and the speech is the one their voice gives.
    const whole = new Set(wholes).size;
    const times = new Map<string, number>();
    for (const at of openings) times.set(at, (times.get(at) ?? 0) + 1);
    const shared = openings.filter((at) => times.get(at)! > 1).length;
    process.stdout.write(
      `different whole speeches: ${whole} of ${TRIES}; share their first three sentences with another President: ${shared}; different openings: ${times.size}\n`,
    );
    // Three seeds gave 2,499, 2,500 and 2,500.
    expect(whole, SEED).toBeGreaterThan(TRIES * 0.99);
  }, 180_000);
});

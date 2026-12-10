/**
 * Every story the press prints in play reaches News in the English engine's
 * words (words-live-news-worded): a headline or a first sentence composed
 * from the record it was printed from, citing that record, never a record
 * kind or a field. Two played worlds (buildBenchWorld, every module): a place
 * drawn from all 56 run for a year, and a drawn place whose state changes its
 * minimum wage in play. Seed from GOLDEN_PATH_SEED (random when unset),
 * printed with the place.
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { CRIME_MODULE_ID } from "../../../src/core2/modules/crime";
import {
  enactLaw,
  lawChain,
  lawInForce,
} from "../../../src/core2/modules/laws";
import {
  LEGISLATURE_MODULE_ID,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { BUSINESS_MODULE_ID } from "../../../src/core2/modules/business";
import { storiesHeard } from "../../../src/core2/modules/news";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import {
  outletsHere,
  PRESS_MODULE_ID,
  schoolResultKind,
} from "../../../src/core2/modules/press";
import pressBriefs from "../../../src/core2/data/press/briefs.json" with { type: "json" };
import { minimumWageTarget } from "../../../src/core2/question-wages";
import {
  SCHOOL_MODULE_ID,
  type SchoolMeasureRow,
} from "../../../src/core2/school-measures";
import { familyFactsOf } from "../../../src/core2/closeness";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { wordPrintedStory } from "../../../src/bench/archive-words";
import { printedFacts } from "../../../src/bench/printed-words";
import { heardItems } from "../../../src/bench/calendar";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED || randomBytes(20).toString("hex");

/** Words a player must never read in a story: a record id, a key, a raw slot. */
const DEVELOPER = /[{}_]|\b[a-z]+:[a-z]|\b(?:press|printed|record)\.[a-z]/;

describe("printed stories in News", () => {
  it("words every story the press prints in a year, and a resident hears them worded", () => {
    setBookkeeping(false);
    const place = drawPlace(seed, "printed-words");
    const where = `${place.name} (${place.key}), seed ${seed}`;
    process.stdout.write(`printed-words draw: ${where}\n`);
    console.log(`printed-words: ${where}`);
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    advanceCore(core, addDays(makeIsoDate(core.date), 365));
    const printed = (
      api.moduleState("news").table("stories").rows() as unknown as {
        id: string;
        kind: string;
        date: string;
        topic?: string;
        facts: Record<string, unknown>;
      }[]
    ).filter((story) => story.kind === "press.printed");
    expect(printed.length, where).toBeGreaterThan(0);
    const unworded: string[] = [];
    const withBody: string[] = [];
    for (const story of printed) {
      const worded = wordPrintedStory(core, story);
      if (!worded) {
        unworded.push(String(story.facts.sourceRecordId));
        continue;
      }
      // Cited by the story it words and the record that story was printed from.
      expect(worded.sourceRecordIds, where).toContain(story.id);
      expect(worded.sourceRecordIds, where).toContain(
        String(story.facts.sourceRecordId),
      );
      for (const text of [worded.headline, worded.lede])
        if (text)
          expect(text, `${story.id} in ${where}`).not.toMatch(DEVELOPER);
      // A brief is a headline and one line; only a school honor opens into a body (owner, Nov 14).
      if (
        worded.brief &&
        ![
          "school.honor",
          "organization.founded",
          "retirement",
          "police-log",
        ].some((kind) => story.id.includes(kind))
      )
        expect(worded.paragraphs, story.id).toBeUndefined();
      // A story with a body prints the lede first, then sentences that each
      // say something new.
      if (worded.paragraphs) {
        withBody.push(worded.paragraphs.join(" "));
        expect(worded.paragraphs[0], `${story.id} in ${where}`).toBe(
          worded.lede,
        );
        expect(new Set(worded.paragraphs).size).toBe(worded.paragraphs.length);
        for (const text of worded.paragraphs)
          expect(text, `${story.id} in ${where}`).not.toMatch(DEVELOPER);
      }
    }
    // A sitting prints for what the body did, not that it sat (CTO, Nov 1):
    // one that took up nothing is never a story of its own, only a name in
    // the week's meetings brief; and an oath or a vacancy prints only on a
    // seat the town's records hold, never another state's.
    const source = (story: (typeof printed)[number]) =>
      String(story.facts.sourceRecordId);
    const sat = printed.filter((story) =>
      source(story).startsWith("meeting-held:"),
    );
    for (const story of sat)
      expect(
        Number(story.facts.items),
        `${story.id} in ${where}`,
      ).toBeGreaterThan(0);
    const weekly = printed.filter((story) =>
      source(story).startsWith("meetings-week:"),
    );
    for (const story of weekly)
      expect(wordPrintedStory(core, story)?.brief, story.id).toBe(true);
    const seats = api.moduleState(OFFICES_MODULE_ID).table("seats");
    const oaths = printed.filter((story) =>
      /^(?:took-office|seat-vacated):/.test(source(story)),
    );
    for (const story of oaths)
      expect(
        seats.get(String(story.facts.seatId)),
        `${story.id} in ${where}`,
      ).toBeDefined();
    const example = weekly[0] && wordPrintedStory(core, weekly[0]);
    console.log(
      `printed-words meetings: ${sat.length} sittings with business, ${weekly.length} weekly briefs, ${oaths.length} oaths and vacancies; e.g. ${example ? `${example.headline} / ${example.lede}` : "none"}`,
    );
    // A reader's letter to the editor, from the stance a story of the same
    // newspaper last moved: each worded (the check above), cited by its
    // writer, and about the bill or law that story reported.
    const letters = printed.filter((story) =>
      source(story).startsWith("letter:"),
    );
    const newspapers = new Set(
      outletsHere(coreAPI(core))
        .filter((row) => row.kind === "newspaper")
        .map((row) => row.id),
    );
    // A person's id can hold colons (an outlet's owner), so match the prefix.
    for (const story of letters) {
      const outlet = String(story.facts.outletId);
      expect(newspapers.has(outlet), `${story.id} in ${where}`).toBe(true);
      expect(
        Boolean(story.facts.billId ?? story.facts.lawId),
        `${story.id} names no bill or law`,
      ).toBe(true);
      expect(["for", "against"]).toContain(story.facts.side);
      expect(
        source(story).startsWith(`letter:${String(story.facts.personId)}:`),
        `${story.id} in ${where}`,
      ).toBe(true);
      // Printed by the outlet whose story moved the writer, and only there.
      expect(story.id.startsWith(`printed:${outlet}:`), story.id).toBe(true);
      expect(
        String(story.facts.storyId).startsWith(`printed:${outlet}:`),
        `${story.id} cites ${String(story.facts.storyId)}`,
      ).toBe(true);
    }
    const firstLetter = letters[0] && wordPrintedStory(core, letters[0]);
    process.stdout.write(
      `printed-words letters: ${letters.length} in the year; e.g. ${firstLetter ? `${firstLetter.headline} / ${firstLetter.lede}` : "none"}\n`,
    );
    // News prints stories, not only briefs: some of the year's stories carry a body.
    console.log(
      `printed-words bodies: ${withBody.length} of ${printed.length}; e.g. ${withBody.slice(0, 3).join(" || ")}`,
    );
    expect(
      withBody.length,
      `${where}: no printed story has a body`,
    ).toBeGreaterThan(0);
    // Which records went unworded, so a new kind of story is named at once.
    if (unworded.length)
      console.log(
        `printed-words unworded: ${[...new Set(unworded)].join(", ")}`,
      );
    expect(unworded, where).toEqual([]);
    // What News lists for the resident who heard the most printed stories.
    const heard = new Map<string, number>();
    for (const person of core.people.values())
      if (person.alive)
        heard.set(
          person.id,
          storiesHeard(api, person.id as PersonId).filter(
            (story) => story.kind === "press.printed",
          ).length,
        );
    const [reader] = [...heard].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]!;
    const rows = heardItems(core, reader).filter(
      (row) => row.kind === "press.printed",
    );
    console.log(
      `printed-words: ${printed.length} printed stories worded; ${reader} heard ${heard.get(reader)}, News lists ${rows.length}, first: ${rows[0] && "headline" in rows[0] ? rows[0].headline : ""}`,
    );
    expect(rows.length, where).toBeGreaterThan(0);
    for (const row of rows)
      expect(
        ("headline" in row && row.headline) || ("lede" in row && row.lede),
        `${row.id} in ${where}`,
      ).toBeTruthy();
  }, 900_000);

  it("words the side briefs the town's records hold, and a member carrying a bill", () => {
    setBookkeeping(false);
    const place = drawPlace(seed, "printed-words-briefs");
    const where = `${place.name} (${place.key}), seed ${seed}`;
    process.stdout.write(`printed-words draw: ${where}\n`);
    console.log(`printed-words briefs: ${where}`);
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    const start = core.date;
    advanceCore(core, addDays(makeIsoDate(core.date), 365));
    const printedAs = (
      sourceRecordId: string,
      date: string,
      facts: Record<string, string> = {},
    ) => ({
      id: `printed:test:${sourceRecordId}`,
      kind: "press.printed",
      date,
      facts: { ...facts, sourceRecordId },
    });
    const told: string[] = [];
    // The school year's graduation and spring tests, each measure row the
    // press puts on the wire by its own rule (`schoolResultKind`): a headline
    // and one line each. A result that is one student's own is no story
    // (Reserve, Montana, seed 8101: one senior, who did not graduate), and a
    // town that tested no students keeps no test measure (West Louisville,
    // Kentucky, seed chk2-a: four students, none in a tested grade).
    const town = lawChain(api).townPlaceId;
    const done = (
      api
        .moduleState(SCHOOL_MODULE_ID)
        .table("measures")
        .query("byPlace", [town]) as unknown as SchoolMeasureRow[]
    ).flatMap((row) => {
      const kind = row.date < start ? null : schoolResultKind(row);
      return kind ? [{ id: `${kind}:${row.startYear}`, date: row.date }] : [];
    });
    for (const row of done) {
      const worded = wordPrintedStory(core, printedAs(row.id, row.date));
      expect(worded, `${row.id} in ${where}`).not.toBeNull();
      expect(worded!.brief, row.id).toBe(true);
      expect(worded!.paragraphs, row.id).toBeUndefined();
      expect(worded!.headline, row.id).toBeTruthy();
      expect(worded!.lede, row.id).toBeTruthy();
      expect(`${worded!.headline} ${worded!.lede}`, row.id).not.toMatch(
        DEVELOPER,
      );
      told.push(`${worded!.headline} / ${worded!.lede}`);
    }
    // A household's victimization the crime engine listed this year, each
    // told as a line; "the fourth" is claimed only for the fourth record of
    // its kind in that month's list.
    const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];
    const months = (
      api.moduleState(CRIME_MODULE_ID).table("months").rows() as unknown as {
        placeId: string;
        date: string;
        victims: { type: string; eventId: string }[];
      }[]
    ).filter((month) => month.placeId === lawChain(api).townPlaceId);
    let crimes = 0;
    for (const month of months)
      for (const victim of month.victims.slice(0, 6)) {
        const worded = wordPrintedStory(
          core,
          printedAs(victim.eventId, month.date),
        );
        expect(worded, `${victim.eventId} in ${where}`).not.toBeNull();
        expect(worded!.brief, victim.eventId).toBe(true);
        expect(worded!.paragraphs, victim.eventId).toBeUndefined();
        expect(worded!.lede, victim.eventId).not.toMatch(DEVELOPER);
        const said = ORDINALS.findIndex((word) =>
          new RegExp(`the ${word}\\b`).test(worded!.lede ?? ""),
        );
        if (said >= 0)
          expect(
            month.victims
              .filter((v) => v.type === victim.type)
              .findIndex((v) => v.eventId === victim.eventId),
            `${victim.eventId} in ${where}`,
          ).toBe(said);
        crimes += 1;
        told.push(`${worded!.headline} / ${worded!.lede}`);
      }
    console.log(
      `printed-words briefs: ${crimes} crime lines and ${done.length} school lines; e.g. ${told.slice(0, 3).join(" || ")}`,
    );
    // A member agreeing to carry a bill a citizen asked for: told from the
    // bill's own row; an ask turned down is never a story.
    const bill = (
      api
        .moduleState(LEGISLATURE_MODULE_ID)
        .table("bills")
        .rows() as unknown as BillRow[]
    ).find((row) => row.sponsorId && row.number);
    expect(bill, where).toBeDefined();
    const asker = [...core.people.values()].find(
      (person) => person.id !== bill!.sponsorId && person.alive,
    )!;
    const ask = {
      askerId: asker.id,
      memberId: bill!.sponsorId,
      carried: "yes",
      byExecutive: "no",
      direction: "enact",
      billId: bill!.id,
      number: bill!.number,
    };
    const carried = wordPrintedStory(
      core,
      printedAs(`carry-asked:carry:test:${core.date}`, core.date, ask),
    );
    expect(carried, where).not.toBeNull();
    console.log(
      `printed-words carry: ${carried!.headline} / ${carried!.paragraphs?.join(" ") ?? carried!.lede}`,
    );
    expect(carried!.headline, where).toBeTruthy();
    expect(carried!.lede, where).toContain(
      `${asker.givenName} ${asker.familyName}`,
    );
    expect(
      wordPrintedStory(
        core,
        printedAs(`carry-asked:carry:test:${core.date}`, core.date, {
          ...ask,
          carried: "no",
        }),
      ),
      where,
    ).toBeNull();
    // An obituary tells the life's facts the records hold: each death the
    // paper prints (the town's and its state's), worded, and every life fact
    // its record holds (where they were born, the office they served in,
    // where they worked, who survives them) said in it
    // (words-paper-and-journal-everyday-life).
    const LIFE = ["born", "office", "employer", "government", "survivors"];
    const deaths = [...core.durableLog.values()].filter(
      (row) =>
        row.kind === "life.death" &&
        row.date >= start &&
        (row.placeId === town || row.placeId === lawChain(api).stateKey) &&
        core.people.has(row.personIds[0] as PersonId),
    );
    const obituaries = deaths.map((row) => {
      const story = printedAs(row.id, row.date);
      return {
        row,
        read: printedFacts(core, story),
        worded: wordPrintedStory(core, story),
      };
    });
    for (const { row, read, worded } of obituaries) {
      expect(worded, `${row.id} in ${where}`).not.toBeNull();
      const text = (worded!.paragraphs ?? [worded!.lede ?? ""]).join(" ");
      expect(text, `${row.id} in ${where}`).not.toMatch(DEVELOPER);
      for (const key of LIFE)
        if (read?.facts[key])
          expect(text, `${key} in ${row.id} in ${where}`).toContain(
            read.facts[key]!.text,
          );
    }
    const lived = obituaries.filter(({ read }) =>
      LIFE.some((key) => read?.facts[key]),
    );
    process.stdout.write(
      `printed-words obituaries: ${lived.length} of ${deaths.length} tell a life fact; e.g. ${lived
        .slice(0, 2)
        .map(
          ({ worded }) =>
            `${worded!.headline} / ${(worded!.paragraphs ?? []).join(" ")}`,
        )
        .join(" || ")}\n`,
    );
    // Anyone who leaves a living partner or child on record, theirs or the
    // relative's own (a child's record names them a parent), is survived by
    // them in print (Oakland, Nebraska, seed 132a864497c0d342507e: a man of
    // 56 whose own records held no family facts, only his children's did).
    for (const { row, read } of obituaries) {
      const who = core.people.get(row.personIds[0] as PersonId)!;
      const own = familyFactsOf(who);
      const left = [...who.familyIds].filter((id) => {
        const kin = core.people.get(id);
        const relation =
          own.get(id)?.relation ?? familyFactsOf(kin).get(who.id)?.relation;
        return (
          kin?.alive &&
          kin.givenName &&
          (own.has(id)
            ? relation === "partner" || relation === "child"
            : relation === "partner" || relation === "parent")
        );
      });
      for (const id of left)
        expect(
          read?.facts.survivors?.text ?? "",
          `${id} survives ${row.id} in ${where}`,
        ).toContain(core.people.get(id)!.givenName);
    }
    // A round birthday and a business's round year, each a brief from its
    // own record: a living resident, and a business the town keeps open.
    const resident = [...(core.peopleByPlace.get(town) ?? [])]
      .map((id) => core.people.get(id)!)
      .find((person) => person.alive);
    const birthday = wordPrintedStory(
      core,
      printedAs(`birthday:${resident!.id}:${core.date}`, core.date, {
        personId: resident!.id,
        age: "90",
      }),
    );
    expect(birthday?.brief, where).toBe(true);
    // A retirement, from a resident's own work record: the employer named.
    const worker = [...(core.peopleByPlace.get(town) ?? [])]
      .map((id) => core.people.get(id)!)
      .find(
        (person) =>
          person.alive &&
          person.jobId &&
          core.jobs.get(person.jobId) &&
          core.organizations.get(core.jobs.get(person.jobId)!.organizationId)
            ?.outsideFlow === undefined,
      );
    if (worker) {
      const job = core.jobs.get(worker.jobId!)!;
      const retired = wordPrintedStory(
        core,
        printedAs(`retirement:${worker.id}:${core.date}`, core.date, {
          personId: worker.id,
          organizationId: job.organizationId,
          jobId: job.id,
          since: "2001-03-01",
        }),
      );
      expect(retired?.brief, where).toBe(true);
      expect(`${retired!.headline} ${retired!.lede}`, where).toContain(
        worker.givenName,
      );
      process.stdout.write(
        `printed-words retirement: ${retired!.headline} / ${retired!.lede}\n`,
      );
    }
    expect(`${birthday!.headline} ${birthday!.lede}`, where).toContain(
      resident!.givenName,
    );
    const firm = (
      api.moduleState(BUSINESS_MODULE_ID).table("ages").rows() as unknown as {
        id: string;
        foundedAt: string;
      }[]
    ).find(
      (row) =>
        core.organizations.get(row.id)?.placeId === town &&
        !core.finance.businesses.get(row.id)?.closedAt,
    );
    if (firm) {
      const marked = wordPrintedStory(
        core,
        printedAs(`anniversary:${firm.id}:${core.date}`, core.date, {
          organizationId: firm.id,
          years: "25",
          since: firm.foundedAt,
        }),
      );
      expect(marked?.brief, where).toBe(true);
      expect(`${marked!.headline} ${marked!.lede}`, where).toContain(
        core.organizations.get(firm.id)!.name,
      );
      process.stdout.write(
        `printed-words milestones: ${birthday!.headline} / ${birthday!.lede} || ${marked!.headline} / ${marked!.lede}\n`,
      );
    }
  }, 900_000);

  it("words a state's minimum wage change from the law in force before and after", () => {
    setBookkeeping(false);
    const hash = createHash("sha256").update(`${seed}:wage`).digest("hex");
    const town = drawPlace(hash, "printed-words-wage");
    const where = `${town.name} (${town.key}), seed ${town.seed}`;
    process.stdout.write(`printed-words draw: ${where}\n`);
    console.log(`printed-words wage: ${where}`);
    const world = buildBenchWorld(town.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: town.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    const stateKey = lawChain(api).stateKey;
    // The state raises its wage in play, a week out, from whatever its own
    // history left in force. Where its history left no wage, the state first
    // sets one at the raise's standard, so the story read is a change from one
    // amount to another.
    const inForce = lawInForce(api, "minimum-wage").value as number | null;
    const floor = inForce ?? minimumWageTarget(api, "state");
    if (inForce === null)
      enactLaw(api, {
        jurisdiction: stateKey,
        level: "state",
        series: "minimum-wage",
        value: floor,
        unit: "minor/hour",
        effectiveDate: addDays(makeIsoDate(core.date), 3),
        measureId: "PRINTED-WORDS-WAGE-FIRST",
        citation: "A state's first wage for the wording test",
      });
    enactLaw(api, {
      jurisdiction: stateKey,
      level: "state",
      series: "minimum-wage",
      value: Math.round(floor * 1.25),
      unit: "minor/hour",
      effectiveDate: addDays(makeIsoDate(core.date), 7),
      measureId: "PRINTED-WORDS-WAGE",
      citation: "A state wage change for the wording test",
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 9));
    const changes = [...core.durableLog.values()].filter(
      (row) =>
        row.kind === "law-took-effect" &&
        (row as { facts?: Record<string, string> }).facts?.series ===
          "minimum-wage" &&
        (row as { facts?: Record<string, string> }).facts?.jurisdiction ===
          stateKey &&
        row.id.endsWith(":PRINTED-WORDS-WAGE"),
    ) as unknown as {
      id: string;
      date: string;
      facts: Record<string, string>;
    }[];
    // The raise enacted above takes effect in play.
    expect(changes.length, where).toBeGreaterThan(0);
    const dollars = (minor: number) => `$${(minor / 100).toFixed(2)}`;
    for (const change of changes) {
      // The story as an outlet would print it: the press keeps the source
      // record's facts and its id.
      const story = {
        id: `printed:test:${change.id}`,
        kind: "press.printed",
        date: change.date,
        topic: "minimum-wage",
        facts: { ...change.facts, sourceRecordId: change.id },
      };
      const worded = wordPrintedStory(core, story);
      const before = lawInForce(
        api,
        "minimum-wage",
        addDays(makeIsoDate(change.date), -1),
      ).value as number;
      const after = lawInForce(api, "minimum-wage", change.date)
        .value as number;
      console.log(
        `printed-words wage: ${change.id} (${dollars(before)} to ${dollars(after)}): ${worded?.headline} / ${worded?.lede}`,
      );
      expect(worded?.sourceRecordIds, where).toContain(change.id as EntityId);
      const text = `${worded?.headline ?? ""} ${worded?.lede ?? ""}`;
      expect(text, where).toContain(dollars(after));
      expect(text, where).toMatch(/minimum wage/);
      if (before !== after)
        expect(worded?.lede ?? "", where).toContain(dollars(before));
    }
  }, 900_000);
  it("prints a brief for every brief kind the wire held in a played year, and a brief in each month its records reached the wire", () => {
    setBookkeeping(false);
    const place = drawPlace(seed, "printed-words-briefs-print");
    const where = `${place.name} (${place.key}), seed ${seed}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    const kinds = new Set<string>(pressBriefs.kinds);
    // What reached the wire, by record id and the month it first stood there.
    const onWire = new Map<string, { kind: string; month: string }>();
    for (let day = 0; day < 365; day += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      for (const row of api
        .moduleState(PRESS_MODULE_ID)
        .table("wire")
        .rows() as unknown as { id: string; kind: string }[])
        if (kinds.has(row.kind) && !onWire.has(row.id))
          onWire.set(row.id, { kind: row.kind, month: core.date.slice(0, 7) });
    }
    const printed = new Map<string, string>();
    for (const story of api
      .moduleState("news")
      .table("stories")
      .rows() as unknown as {
      date: string;
      facts?: Record<string, string>;
    }[])
      if (onWire.has(String(story.facts?.sourceRecordId)))
        printed.set(String(story.facts?.sourceRecordId), story.date);
    expect(
      onWire.size,
      `${where}: no brief kind reached the wire`,
    ).toBeGreaterThan(0);
    // Each kind the wire held is printed at least once: the desk had space
    // (briefsPerOutletWeek) and a kind never printed is a column that skips it.
    const wireKinds = new Set([...onWire.values()].map((row) => row.kind));
    for (const kind of wireKinds)
      expect(
        [...onWire].some(([id, row]) => row.kind === kind && printed.has(id)),
        `${where}: ${kind} was on the wire and nothing of it printed`,
      ).toBe(true);
    // And a month whose records reached the wire has a brief printed that month or the next.
    const printedMonths = new Set(
      [...printed.values()].map((date) => date.slice(0, 7)),
    );
    const next = (month: string) =>
      addDays(makeIsoDate(`${month}-01`), 31).slice(0, 7);
    for (const { month } of onWire.values())
      expect(
        printedMonths.has(month) || printedMonths.has(next(month)),
        `${where}: records on the wire in ${month}, no brief printed in ${month} or after`,
      ).toBe(true);
    console.log(
      `printed-words briefs on the wire: ${where}; ${onWire.size} records, ${printed.size} printed, kinds ${[...wireKinds].join(", ")}`,
    );
  }, 900_000);
});

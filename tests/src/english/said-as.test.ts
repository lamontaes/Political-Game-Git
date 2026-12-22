import { describe, expect, it } from "vitest";
import {
  employerSaidAs,
  jobSaidAs,
  saidAs,
  personSlot,
  wordPersonSlots,
  sentenceStarts,
  nameOnceThen,
  ownGovernmentSaid,
  type SaidPerson,
} from "../../../src/english/said-as";
import {
  clockOf,
  heardBefore,
  noteSaid,
  tellingOf,
} from "../../../src/english/telling";

const vice: SaidPerson = {
  id: "p:vice",
  givenName: "Kathryn",
  familyName: "Hansen",
  gender: "female",
  officeKind: "vice-president",
};
const president: SaidPerson = {
  id: "p:pres",
  givenName: "Robert",
  familyName: "Lowe",
  pronouns: "he-him",
  officeKind: "president",
};
const sister: SaidPerson = {
  id: "p:maya",
  givenName: "Maya",
  familyName: "Ortiz",
  gender: "female",
  toListener: "sibling",
};

describe("said-as", () => {
  it("says a chamber's presiding officer by that role, and a pronoun in the case its slot asks for", () => {
    const telling = tellingOf({ speakerId: "p:a", listenerId: "p:b" });
    const speaker: SaidPerson = {
      id: "p:speaker",
      givenName: "Beverly",
      familyName: "McClain",
      gender: "female",
      officeKind: "us-house:presiding",
    };
    expect(saidAs(telling, speaker)).toBe("Speaker Beverly McClain");
    expect(saidAs(telling, speaker, { case: "object" })).toBe("her");
    expect(saidAs(telling, speaker, { case: "possessive" })).toBe("her");
    expect(saidAs(telling, vice)).toBe("Vice President Kathryn Hansen");
    expect(saidAs(telling, speaker)).toBe("the Speaker");
  });

  it("says an official by role and name once, then the pronoun or the role", () => {
    const telling = tellingOf({ speakerId: "p:a", listenerId: "p:b" });
    expect(saidAs(telling, president)).toBe("President Robert Lowe");
    expect(saidAs(telling, president, { start: true })).toBe("He");
    expect(saidAs(telling, vice)).toBe("Vice President Kathryn Hansen");
    expect(saidAs(telling, president)).toBe("the President");
    expect(saidAs(telling, president, { case: "object" })).toBe("him");
    // Never a full name twice in one text.
    const fulls = [...telling.text.fullNamed];
    expect(fulls.sort()).toEqual(["p:pres", "p:vice"]);
  });

  it("says a relative of the listener by relation and first name, then the first name", () => {
    const telling = tellingOf({ speakerId: "p:a", listenerId: "p:b" });
    expect(saidAs(telling, sister)).toBe("your sister Maya");
    saidAs(telling, president);
    expect(saidAs(telling, sister)).toBe("Maya");
    expect(saidAs(telling, sister, { case: "possessive" })).toBe("her");
  });

  it("says someone present by first name and the listener by what the speaker calls them", () => {
    const telling = tellingOf({
      speakerId: "p:a",
      listenerId: "p:b",
      presentIds: ["p:maya"],
    });
    expect(saidAs(telling, sister)).toBe("Maya");
    expect(
      saidAs(telling, {
        id: "p:b",
        givenName: "Sam",
        familyName: "Ortiz",
        calledBySpeaker: "Mom",
      }),
    ).toBe("Mom");
  });

  it("never prints a bare full name for someone the listener was not told about", () => {
    const telling = tellingOf({ speakerId: "p:a", listenerId: "p:b" });
    const stranger = { id: "p:x", givenName: "Lee", familyName: "Park" };
    expect(saidAs(telling, stranger)).toBe("Lee");
    const known = { ...stranger, id: "p:y", knownToListener: true };
    expect(saidAs(telling, known)).toBe("Lee Park");
    saidAs(telling, stranger);
    expect(saidAs(telling, known)).toBe("Lee");
  });

  it("says a friend of the speaker by first name and someone the speaker knows by title and surname (owner, Dec 2)", () => {
    const sam: SaidPerson = {
      id: "p:sam",
      givenName: "Sam",
      familyName: "Ortiz",
      pronouns: "he-him",
      knownToListener: true,
    };
    expect(
      saidAs(tellingOf({ speakerId: "p:a", listenerId: "p:b" }), {
        ...sam,
        speakerKnows: "friend",
      }),
    ).toBe("Sam");
    expect(
      saidAs(tellingOf({ speakerId: "p:a", listenerId: "p:b" }), {
        ...sam,
        speakerKnows: "known",
      }),
    ).toBe("Mr. Ortiz");
    // An official is said by the office, whatever the speaker's tie.
    expect(
      saidAs(tellingOf({ speakerId: "p:a", listenerId: "p:b" }), {
        ...sam,
        officeKind: "president",
        speakerKnows: "known",
      }),
    ).toBe("President Sam Ortiz");
    // No he or she on record: no title to say, so the rule before stands.
    expect(
      saidAs(tellingOf({ speakerId: "p:a", listenerId: "p:b" }), {
        ...sam,
        pronouns: "they-them",
        speakerKnows: "known",
      }),
    ).toBe("Sam Ortiz");
  });

  it("never says the outside market as an employer or its title as a job", () => {
    expect(
      employerSaidAs({
        name: "Outside market",
        kind: "business",
        outside: true,
      }),
    ).toBeNull();
    expect(
      employerSaidAs({ name: "Arizona treasury", kind: "government-treasury" }),
    ).toBe("the government of Arizona");
    expect(jobSaidAs("Works outside the town", undefined)).toEqual({
      kind: "outside",
      does: "works outside the town",
      job: "a job out of town",
    });
    expect(jobSaidAs("Stocker", { outside: true })?.kind).toBe("outside");
    expect(jobSaidAs("Electrician", {})).toEqual({
      kind: "title",
      title: "Electrician",
      asJob: "an electrician",
    });
    expect(jobSaidAs("Clerk (part time)", {})).toBeNull();
  });
});

describe("the telling", () => {
  it("reads the clock: what is left of the day looks ahead to tomorrow at night", () => {
    expect(clockOf(7 * 60)).toEqual({ dayPart: "morning", dayLeft: "later" });
    expect(clockOf(13 * 60)).toEqual({
      dayPart: "afternoon",
      dayLeft: "later",
    });
    expect(clockOf(20 * 60 + 30)).toEqual({
      dayPart: "evening",
      dayLeft: "tomorrow",
    });
    expect(clockOf(undefined)).toEqual({});
  });

  it("keeps the room without the speaker or listener, and what was heard before", () => {
    const telling = tellingOf({
      speakerId: "a",
      listenerId: "b",
      presentIds: ["a", "b", "c", "c"],
      before: { today: (key) => key === "t", thisWeek: (key) => key === "w" },
    });
    expect(telling.presentIds).toEqual(["c"]);
    expect(heardBefore(telling, "t")).toBe(true);
    expect(heardBefore(telling, "w")).toBe(true);
    expect(heardBefore(telling, "x")).toBe(false);
    noteSaid(telling, "x");
    expect(heardBefore(telling, "x")).toBe(true);
  });
});

describe("sentence starts", () => {
  it("capitalizes a sentence a filled slot opens", () => {
    expect(sentenceStarts("the President said it. he meant it.")).toBe(
      "The President said it. He meant it.",
    );
  });
});

describe("person slots", () => {
  const people = new Map([
    ["p", { role: "the President", person: { gender: "female" } }],
  ]);
  it("words each slot in its own case: the role once, then the pronoun", () => {
    const a = personSlot("p", "subject");
    const o = personSlot("p", "object");
    const s = personSlot("p", "possessive");
    expect(
      wordPersonSlots(
        `${a} spent time on pay. Nothing here looks like what ${a} described.`,
        people,
      ),
    ).toBe(
      "The President spent time on pay. Nothing here looks like what she described.",
    );
    expect(
      wordPersonSlots(`Same as ${o}, honestly.`, people, new Set(["p"])),
    ).toBe("Same as her, honestly.");
    expect(wordPersonSlots(`I wouldn't take ${s} word.`, people)).toBe(
      "I wouldn't take the President's word.",
    );
    // Mequon, Wisconsin (5551150), seed 0fc675ce4beb9bf6f3c8, Nov 12: a guess
    // from the next word said "and neither does her"; the slot's case says she.
    expect(
      wordPersonSlots(
        `I heard the President on carbon. I don't think we should limit it, and neither does ${a}.`,
        people,
      ),
    ).toBe(
      "I heard the President on carbon. I don't think we should limit it, and neither does she.",
    );
    // The role already in the text counts as the first mention.
    expect(
      wordPersonSlots(`The President spoke. Whatever ${a} says, fine.`, people),
    ).toBe("The President spoke. Whatever she says, fine.");
  });
  // Lubec, Maine (2341575), seed 57625996fa1f34b2ceb4, Nov 12: a President
  // with no he or she on record was said by role twice in one line.
  it("says they for someone with no he or she on record, with plural verbs", () => {
    const them = new Map([["p", { role: "the President", person: {} }]]);
    const a = personSlot("p", "subject");
    expect(
      wordPersonSlots(
        `The President spoke. Nobody needs it, and ${a} knows it. ${a}'s right, and neither does ${a}.`,
        them,
      ),
    ).toBe(
      "The President spoke. Nobody needs it, and they know it. They're right, and neither do they.",
    );
    expect(wordPersonSlots(`I heard ${a}. ${a} should act.`, them)).toBe(
      "I heard the President. They should act.",
    );
  });
});

describe("the employer said again by a worker", () => {
  const name = "Marsh Fitness";
  it("is 'work' in a frame that does not already say it, 'there' in one that does", () => {
    const again = (text: string) =>
      nameOnceThen([text], name, "worker", true).texts[0];
    expect(again("I'm at Marsh Fitness.")).toBe("I'm at work.");
    expect(again("At Marsh Fitness.")).toBe("At work.");
    expect(again("I work over at Marsh Fitness.")).toBe("I work there.");
    expect(again("I work for Marsh Fitness.")).toBe("I work there.");
    expect(again("I'm with Marsh Fitness.")).toBe("I'm there.");
  });
  it("says the place once in a turn, not 'there' in two sentences", () => {
    expect(
      nameOnceThen(
        ["I work over at Marsh Fitness. I'm just a sales associate there."],
        name,
        "worker",
        true,
      ).texts[0],
    ).toBe("I work there. I'm just a sales associate.");
  });
  it("names it in full the first time, in any frame", () => {
    expect(
      nameOnceThen(["I work for Marsh Fitness."], name, "worker", false)
        .texts[0],
    ).toBe("I work for Marsh Fitness.");
  });
});

describe("an employer's name inside a job's title", () => {
  it("stays, while the same words on their own become 'there' or 'work'", () => {
    const said = nameOnceThen(
      [
        "I'm with the state.",
        "Mostly I'm the state auditor.",
        "The state is a big place.",
      ],
      "the state",
      "worker",
      false,
      ["the state auditor"],
    );
    expect(said.texts).toEqual([
      "I'm with the state.",
      "Mostly I'm the state auditor.",
      "Work is a big place.",
    ]);
  });
});

describe("a state's own government said in talk", () => {
  const said = (level: string, key: string) =>
    ownGovernmentSaid({ kind: "state", level, key });
  it("says every state 'the state', Kentucky, Massachusetts, Pennsylvania and Virginia included", () => {
    expect(said("State", "US-NV")).toBe("the state");
    for (const key of ["US-KY", "US-MA", "US-PA", "US-VA"])
      expect(said("Commonwealth", key)).toBe("the state");
  });
  it("says the commonwealths that are not states, the territories and the District their own way", () => {
    expect(said("Commonwealth", "US-PR")).toBe("the commonwealth");
    expect(said("Commonwealth", "US-MP")).toBe("the commonwealth");
    expect(said("Territory", "US-GU")).toBe("the territory");
    expect(said("District", "US-DC")).toBe("the District");
  });
});

describe("an employer named at the start of a sentence", () => {
  it("counts as named, so the later mention is 'there' however it is capitalized", () => {
    const said = nameOnceThen(
      ["The township for me, 3 years now.", "I'm with the township."],
      "the township",
      "worker",
      false,
    );
    expect(said.texts[0]).toBe("The township for me, 3 years now.");
    expect(said.texts[1]).toBe("I'm there.");
  });
});

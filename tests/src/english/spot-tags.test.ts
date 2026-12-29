import { describe, expect, it } from "vitest";
import {
  spotTags,
  spotTagsOf,
  typesByPurpose,
} from "../../../scripts/english/spot-tags";

const TYPES = [
  {
    key: "family-absence",
    purpose: "family-absence",
    asker: "relative",
    asked: "you",
    roles: [
      { key: "relative", fill: "household" },
      { key: "you", fill: "subject" },
    ],
    setting: ["home"],
    stakes: ["office", "absence"],
  },
  {
    key: "door-ask",
    purpose: "ask-support",
    asker: "resident",
    asked: "you",
    playerAsks: true,
    roles: [
      { key: "resident", fill: "counterpart" },
      { key: "you", fill: "subject" },
    ],
    setting: ["other-home"],
    stakes: ["race"],
  },
];
const VARIANTS = {
  families: {
    "family-absence": {
      variants: { hurt: { purpose: "family-absence.hurt" } },
    },
  },
};
const PLAYED = typesByPurpose(TYPES, VARIANTS);

describe("who says a line, to whom and where", () => {
  it("reads the speaker and listener from the role the use words", () => {
    expect(
      spotTagsOf({ purpose: "family-absence", role: "asker" }, PLAYED),
    ).toEqual({
      situation: ["family-absence"],
      setting: ["home"],
      stakes: ["office", "absence"],
      speaker: ["relative"],
      speakerFill: ["household"],
      listener: ["you"],
      listenerFill: ["subject"],
      tie: ["household"],
    });
    const reply = spotTagsOf(
      { purpose: "family-absence", role: "asked" },
      PLAYED,
    );
    expect(reply.speaker).toEqual(["you"]);
    expect(reply.listener).toEqual(["relative"]);
  });

  it("where the player asks, the asker's lines are the player's", () => {
    const ask = spotTagsOf({ purpose: "ask-support", role: "asker" }, PLAYED);
    expect(ask.speaker).toEqual(["you"]);
    expect(ask.listener).toEqual(["resident"]);
    const answer = spotTagsOf(
      { purpose: "ask-support", role: "asked" },
      PLAYED,
    );
    expect(answer.speaker).toEqual(["resident"]);
    expect(answer.tie).toBeUndefined();
  });

  it("an arc variant is played by its family's types", () => {
    expect(
      spotTagsOf({ purpose: "family-absence.hurt", role: "asker" }, PLAYED)
        .speaker,
    ).toEqual(["relative"]);
  });

  it("names the tie in the conversation engine's fact names, and nothing it does not know", () => {
    expect(
      spotTagsOf(
        { subject: "greet", requiresFacts: ["stranger", "about"] },
        PLAYED,
      ),
    ).toEqual({ tie: ["stranger"] });
    expect(spotTagsOf({ subject: "greet" }, PLAYED)).toEqual({});
    expect(
      spotTagsOf({ purpose: "none-plays-this", role: "asker" }, PLAYED),
    ).toEqual({});
  });

  it("reads the game’s family roles and setting", () => {
    expect(
      spotTags({ purpose: "family-absence", role: "asker" }),
    ).toMatchObject({
      speaker: ["relative"],
      listener: ["you"],
      setting: ["home"],
      tie: ["household"],
    });
  });
});

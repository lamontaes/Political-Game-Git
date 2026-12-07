import { expect, it } from "vitest";
import playerAsks from "../../../src/core2/data/candidacy/player-asks.json" with { type: "json" };
import situationTypes from "../../../src/director/data/situation-types.json" with { type: "json" };
import {
  GROUP_ASKED_EVENT,
  PARTY_ASKED_EVENT,
  SUCCESSOR_ASKED_EVENT,
} from "../../../src/core2/modules/candidacy";

// An ask to run reaches the player only when the player answers it in a scene
// of its own (CTO, Dec 3, on the Story lead's SL14: "Nothing happens to the
// player off screen"). The candidacy engine reads which asks those are from
// its own data; this keeps that list the same as the director's situation
// types that are caused by an ask, so a scene added for an ask lets the ask
// reach the player, and an ask with no scene never does.
it("the asks that reach the player are the asks with a scene", () => {
  const asks = new Set<string>([
    PARTY_ASKED_EVENT,
    GROUP_ASKED_EVENT,
    SUCCESSOR_ASKED_EVENT,
  ]);
  const staged = new Set<string>();
  for (const type of situationTypes.types as {
    causes?: { causeRecord?: string }[];
  }[])
    for (const cause of type.causes ?? [])
      if (cause.causeRecord && asks.has(cause.causeRecord))
        staged.add(cause.causeRecord);
  expect([...playerAsks.seenByPlayer].sort()).toEqual([...staged].sort());
});

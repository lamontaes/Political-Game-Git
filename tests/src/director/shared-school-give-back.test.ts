import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { sharedHistory } from "../../../src/core2/shared-history";
import type { PersonId } from "../../../src/core2/types";

// Schoolmates on the record were together: one stage of the school in the same years, not only the
// same district. A new life made in the creator at 45 (born May 12, 1979), at a seed that opens in
// Golden Valley, North Dakota.
const SEED = "f574fd270912a678";
const PLAYER = {
  givenName: "Dana",
  familyName: "Reyes",
  gender: "female",
  birthYear: 1979,
  birthMonth: 5,
  birthDay: 12,
};
/**
 * Levi (born Jul 13, 1989), in the district's elementary school from 1994 to
 * 1999 while the player was in its high school: never schoolmates.
 */
const NEVER_TOGETHER = "person_16f6ccc1fba7ca03" as PersonId;

const ask = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: true,
  });
  return {
    status: reply.status,
    json: reply.body ? JSON.parse(String(reply.body)) : null,
  };
};

describe("a school two people both went to", () => {
  // Read tracing is a debug switch (AGENTS.md): play runs without it.
  let was = false;
  let built: { status: number; json: { placeName: string } };
  beforeAll(async () => {
    was = setBookkeeping(false);
    const person = encodeURIComponent(JSON.stringify(PLAYER));
    built = await ask("POST", `/api/newlife?seed=${SEED}&person=${person}`);
  }, 150_000);
  afterAll(() => {
    setBookkeeping(was);
  });

  // A check of the record: together means one stage of the school in the
  // same years, not the same district (Account lead, Nov 15).
  it("counts no schoolmates who were at different stages", () => {
    const world = benchWorld();
    const core = world.core!;
    const me = world.player!.personId! as PersonId;
    const where = `${built.json.placeName}, seed ${SEED}`;
    expect(
      sharedHistory(core, me, NEVER_TOGETHER).some(
        (row) => row.kind === "schoolmate",
      ),
      `${where}: Levi in elementary school, the player in high school`,
    ).toBe(false);
  });
});

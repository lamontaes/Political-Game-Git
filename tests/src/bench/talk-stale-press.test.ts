/**
 * A press of a reply the talk has already moved past (a second press that was
 * in flight with the first; pool item words-talk-reply-not-offered-after-one-engine)
 * is answered with the talk as it stands, never an error and never a second
 * line. Use the Luther household that listens together. A fresh room alone
 * does not establish that anyone heard the address or has a reply.
 */
import { expect, it } from "vitest";
import { benchRequest } from "../../../src/bench/handler";

interface Talk {
  lines: { kind: string; text: string }[];
  choices: { key: string }[];
}

const call = async (method: string, path: string) => {
  const reply = await benchRequest(method, new URL(path, "http://bench"), {
    developer: false,
  });
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body).toString("utf8");
  expect(reply.status, `${method} ${path}: ${text.slice(0, 200)}`).toBe(200);
  return JSON.parse(text) as unknown;
};

it("answers a second press of the same reply with the talk as it stands", async () => {
  const person = {
    givenName: "Justin",
    familyName: "Yoder",
    gender: "male",
    birthYear: 1958,
    birthMonth: 7,
    birthDay: 24,
    recipe: {
      person: "man-slim",
      shape: "square",
      hair: "manbun",
      hairColor: "darkbrown",
      face: "beard",
      shirt: "cream",
      tie: "forestgreen",
      jacket: "navy",
      top: "hoodie",
      topColor: "gray",
    },
  };
  const query = new URLSearchParams({
    seed: "0de1508a-bdfa-42b0-a76e-81cd36dfb234",
    date: "2025-01-20",
    placeKey: "2649740",
    person: JSON.stringify(person),
    listening: "1",
  });
  const life = (await call("POST", "/api/newlife?" + query)) as {
    personId: string;
  };
  for (let part = 1; part <= 14; part++) {
    await call(
      "POST",
      "/api/broadcast?" +
        new URLSearchParams({
          id: "president.address:2025-01-20",
          part: String(part),
        }),
    );
  }
  const room = (await call(
    "GET",
    `/api/scene?id=${encodeURIComponent(life.personId)}`,
  )) as { people?: { personId: string }[] };
  let proved = 0;
  for (const person of room.people ?? []) {
    const opened = (await call(
      "POST",
      `/api/talk/open?otherId=${encodeURIComponent(person.personId)}`,
    )) as Talk | null;
    const first = opened?.choices[0];
    if (!first) {
      if (opened) await call("POST", "/api/talk/leave");
      continue;
    }
    const say = `/api/talk/say?key=${encodeURIComponent(first.key)}`;
    const after = (await call("POST", say)) as Talk;
    const again = (await call("POST", say)) as Talk;
    expect(again.lines.map((line) => line.text)).toEqual(
      after.lines.map((line) => line.text),
    );
    expect(again.choices.map((choice) => choice.key)).toEqual(
      after.choices.map((choice) => choice.key),
    );
    proved += 1;
    await call("POST", "/api/talk/leave");
    break;
  }
  expect(proved, "a talk with a reply in the room").toBeGreaterThan(0);
}, 180_000);

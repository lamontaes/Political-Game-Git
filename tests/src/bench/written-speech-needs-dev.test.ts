import { afterAll, expect, it } from "vitest";
import { benchRequest } from "../../../src/bench/handler";
import { WRITTEN_SPEECHES } from "../../../src/english/written-pieces";

// A written speech opens a game in dev mode only: the server refuses it
// whatever a page sends (CTO, Dec 22).
const newLife = () =>
  benchRequest(
    "POST",
    new URL(
      `/api/newlife?${new URLSearchParams({
        seed: "written-speech-needs-dev",
        // No such place: past the refusal, the build stops here.
        placeKey: "nowhere",
        settings: JSON.stringify({ writtenSpeech: WRITTEN_SPEECHES[0]!.id }),
      })}`,
      "http://bench",
    ),
    { developer: true },
  );
const devMode = (on: number) =>
  benchRequest("POST", new URL(`/api/devmode?on=${on}`, "http://bench"), {
    developer: true,
  });
afterAll(() => devMode(0));

it("refuses a written speech while dev mode is off, and not while it is on", async () => {
  await devMode(0);
  expect((await newLife()).status).toBe(403);
  await devMode(1);
  const reply = await newLife();
  expect(reply.status).not.toBe(403);
  expect(String(reply.body)).toContain("nowhere");
});

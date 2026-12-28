/* global URLSearchParams */
// A new life played to the morning of an election day, and from there to the ballot itself.
import assert from "node:assert/strict";

const person = JSON.stringify({
  givenName: "Pat",
  familyName: "Voter",
  gender: "female",
  birthYear: 1985,
  birthMonth: 6,
  birthDay: 1,
});

/** A POST to the bench, its body read whatever the status. */
const post = async (page, base, path, query) => {
  const res = await page.request.post(
    `${base}${path}?${new URLSearchParams(query)}`,
    { timeout: 900000 },
  );
  return { ok: res.ok(), body: await res.json().catch(() => ({})) };
};

/** Plays through each stop the day brings, keeping the polling scene the server sends. */
const settle = async (page, base, packet, got) => {
  let at = packet;
  for (let k = 0; k < 60 && at?.kind === "stop"; k += 1) {
    const { body } = await post(page, base, "/api/resume", {
      pauseId: at.pauseId,
    });
    if (body.pollingPlace) got.scene = body.pollingPlace;
    at = body.packet;
  }
};

/** A life to the morning of election day; the polling scene, or null where the day brings none. */
export const toElectionDay = async (page, { base, place, seed, target }) => {
  const made = await post(page, base, "/api/newlife", {
    seed,
    placeKey: place,
    person,
  });
  const life = made.body;
  const got = { scene: null };
  for (let hop = 0; hop < 80 && !got.scene; hop += 1) {
    const now = await post(page, base, "/api/play", { id: life.personId });
    await settle(page, base, now.body.packet, got);
    const res = await post(page, base, "/api/advance", {
      mode: "calendar",
      date: target,
    });
    if (res.body.pollingPlace) got.scene = res.body.pollingPlace;
    if (res.ok && res.body.packet?.kind === "stop") {
      await settle(page, base, res.body.packet, got);
      continue;
    }
    if (res.ok || /can.t go backward/.test(JSON.stringify(res.body))) break;
    if (/polling place first/.test(JSON.stringify(res.body))) {
      if (got.scene) break;
      await post(page, base, "/api/polling-place/leave", { id: life.personId });
      continue;
    }
    assert.fail(
      `${place} (${seed}): ${JSON.stringify(res.body).slice(0, 160)}`,
    );
  }
  return { scene: got.scene, personId: life.personId };
};

/** On the page, from that morning: the clock runs until the polls open and the player goes to vote. */
export async function toThePolls(page) {
  await page.reload();
  await page.locator("#front-continue").click();
  const goVote = page.locator("#election-day button", { hasText: "Go vote" });
  for (let hour = 0; hour < 24 && !(await goVote.isVisible()); hour += 1) {
    await page.getByRole("button", { name: "Hour", exact: true }).click();
    await goVote.waitFor({ timeout: 5000 }).catch(() => {});
  }
  await goVote.click();
  await page.locator("#ballot .ballot-choice").first().waitFor();
}

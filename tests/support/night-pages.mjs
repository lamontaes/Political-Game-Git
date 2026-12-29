/* global document, innerHeight, innerWidth, getComputedStyle */
import assert from "node:assert/strict";

/** What does not fit on the page of election night on the screen, or cannot be read whole. */
export const nightFit = (page) =>
  page.evaluate(() => {
    const panel = document.getElementById("returns").getBoundingClientRect();
    const past = (box, edge) =>
      box.bottom > edge.bottom + 0.5 ||
      box.right > edge.right + 0.5 ||
      box.top < edge.top - 0.5 ||
      box.left < edge.left - 0.5;
    const window = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    const parts = [
      ...document.querySelectorAll(
        "#returns :is(h2, h3, b, strong, p, button, .gold, .night-row, .night-row > span, .night-name, td, th)",
      ),
    ].filter((node) => node.getClientRects().length);
    const words = (node) => node.textContent.trim().slice(0, 40);
    return {
      ...(past(panel, window) ? { panel: Math.round(panel.bottom) } : {}),
      // Taking focus must not slide the whole game sideways and leave the page off center.
      ...(document.body.scrollWidth > innerWidth + 1
        ? { slides: document.body.scrollWidth - innerWidth }
        : {}),
      outside: parts
        .filter((node) => past(node.getBoundingClientRect(), panel))
        .map(words),
      cut: parts
        .filter(
          (node) => node.scrollWidth > node.clientWidth + 1 && node.clientWidth,
        )
        .map(words),
      // One line each, but for what is read aloud.
      wrapped: parts
        .filter((node) => {
          if (!node.matches("h2, h3, b, .gold, .night-name, td, th, .action"))
            return false;
          const range = document.createRange();
          range.selectNodeContents(node);
          return (
            new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
              .size > 1
          );
        })
        .map(words),
      scrolls: [...document.querySelectorAll("#returns, #returns *")]
        .filter(
          (node) =>
            node.scrollHeight > node.clientHeight + 2 &&
            node.clientHeight &&
            ["auto", "scroll"].includes(getComputedStyle(node).overflowY),
        )
        .map((node) => node.className || node.id),
    };
  });

/**
 * Election night, page by page to its end: each page fits with nothing to scroll, no button says
 * Back or Continue (owner, Oct 29), whoever reads the count is a person, and pressing a person
 * opens their card. No race is told twice, nobody stands half behind the page, and whoever
 * reads the count in the room, or is offered to talk to, is one of the people it says are here.
 * `onPage(number)` runs on each. Stops on the last page and returns how many.
 */
export async function walkNight(page, onPage = async () => {}) {
  await page.locator("#returns .night-board").waitFor();
  const here = new Set();
  const races = [];
  for (let number = 1; ; number += 1) {
    assert.ok(number <= 200, "election night never ends");
    assert.deepEqual(
      await nightFit(page),
      { outside: [], cut: [], wrapped: [], scrolls: [] },
      `election night's page ${number} does not fit`,
    );
    assert.equal(
      await page
        .locator("#returns button", {
          hasText: /^\s*(Continue|Back|Close)\s*$/,
        })
        .count(),
      0,
      `election night's page ${number} shows Continue, Back or Close`,
    );
    assert.equal(
      await page.locator("#returns .night-said").count(),
      await page.locator("#returns .night-reader").count(),
      `page ${number}: a line nobody is there to say`,
    );
    assert.equal(
      await page.locator("#here").isVisible(),
      false,
      `page ${number}: the people here stand behind the page`,
    );
    const seen = await page.evaluate(() => ({
      reader: document
        .querySelector("#returns .night-reader")
        ?.getAttribute("aria-label"),
      calls: Boolean(
        document.querySelector("#returns .night-said .gold")?.textContent,
      ),
      people: [
        ...document.querySelectorAll(
          "#returns :is(.night-here, .night-with) .night-who",
        ),
      ].map((node) => node.getAttribute("aria-label")),
      here: [
        ...document.querySelectorAll(
          "#returns :is(.night-here, .night-with) .night-who",
        ),
      ].map((node) => node.getAttribute("aria-label").split(" ")[0]),
      races: [
        ...(document.querySelector("#returns .night-foot .night-said") &&
        !document.querySelector("#returns .night-places")
          ? document.querySelectorAll("#returns h2")
          : []),
        ...document.querySelectorAll("#returns .night-rows h3"),
      ].map((node) => node.textContent),
    }));
    seen.here.forEach((name) => here.add(name));
    if (seen.reader && !seen.calls && seen.here.length)
      assert.ok(
        seen.people.includes(seen.reader),
        `page ${number}: ${seen.reader} reads the count and isn't among ${seen.people.join(", ")}`,
      );
    races.push(...seen.races);
    await onPage(number);
    const next = page.locator("#returns-next");
    if (!(await next.isVisible())) {
      assert.deepEqual(
        races.filter((race, at) => races.indexOf(race) !== at),
        [],
        "a race is told twice on election night",
      );
      const talk = page.locator("#returns-talk");
      if (await talk.isVisible()) {
        const asked = await talk.textContent();
        assert.ok(
          [...here].some((name) => asked.endsWith(name)),
          `"${asked}", and only ${[...here].join(", ")} here`,
        );
      }
      return number;
    }
    assert.ok((await next.innerText()).trim());
    const board = await page.locator("#returns .night-board").elementHandle();
    await next.click();
    await board.waitForElementState("hidden");
    await board.dispose();
  }
}

/** Pressing the first candidate opens their card in front of the page, and closing it leaves the night up. */
export async function openSomeone(page) {
  const who = page.locator("#returns button.night-who[data-person]").first();
  const name = await who.getAttribute("aria-label");
  await who.click();
  await page.locator("#person-name", { hasText: name }).waitFor();
  await page.waitForTimeout(400);
  const front = await page.locator("#person-name").evaluate((node) => {
    const box = node.getBoundingClientRect();
    const top = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    return Boolean(top?.closest("#person"));
  });
  assert.ok(front, `${name}'s card is behind election night`);
  await page.keyboard.press("Escape");
  await page.locator("#person").waitFor({ state: "hidden" });
  assert.ok(await page.locator("#returns").isVisible(), "the night closed");
}

import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { orgPlace } from "../../../src/bench/scene";
import type { PersonId } from "../../../src/core2/types";
import page from "../../../data/english/pages/H002.json" with { type: "json" };

// At a store's checkout the cashier speaks from the written page. Say nothing
// plays what the page has the cashier say to a silence, and the talk goes no
// further. A place drawn from all 56.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const MAX_DRAWS = 6;
const MAX_STORES = 12;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(method: string, route: string): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: false },
    "",
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, ...(text ? JSON.parse(text) : {}) };
}

/** The first open store whose cashier the page can speak for, and what they open with. */
async function cashierTalk(): Promise<Json | undefined> {
  const world = benchWorld()!;
  const me = world.player!.personId as PersonId;
  const core = world.core!;
  const stores = [...core.organizations.keys()].filter(
    (id) => orgPlace(core, id) === "grocery-store",
  );
  for (const store of stores.slice(0, MAX_STORES)) {
    const visit = await ask("POST", `/api/goto/visit?org=${store}`);
    for (const person of (visit.people ?? []) as Json[]) {
      const employee = core.people.get(person.personId);
      if (
        !employee?.jobId ||
        core.jobs.get(employee.jobId)?.occupationClassification !==
          "occupation:cashier" ||
        employee.id === me
      )
        continue;
      const talk = await ask(
        "POST",
        `/api/talk/open?otherId=${person.personId}`,
      );
      if (talk.status === 200 && talk.choices?.[0]?.key.startsWith("H002:"))
        return talk;
    }
  }
  return undefined;
}

it("a cashier met with silence says what the page has them say", async () => {
  const passedOver: string[] = [];
  const written = page.parts
    .find((part) => part.at === 6)!
    .lists!.find((list) => list.at === 86)!.lines;
  for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
    const place = drawPlace(`${seed}-${draw}`, "checkout-silence");
    const where = `${place.name}, ${place.state} (${place.key}), seed ${place.seed}`;
    const life = await ask(
      "POST",
      `/api/newlife?${new URLSearchParams({ seed: place.seed, placeKey: place.key })}`,
    );
    if (life.status !== 200) throw new Error(where + ": could not start life");
    await ask("POST", "/api/advance?mode=day");
    await ask("POST", "/api/wait?hours=3");
    const talk = await cashierTalk();
    if (!talk) {
      passedOver.push(where);
      continue;
    }
    process.stdout.write(`${where}\n`);
    const after = await ask("POST", "/api/talk/silent");
    expect(after.status, where).toBe(200);
    const said = (after.lines as Json[]).slice(talk.lines.length);
    expect(
      said.length,
      `${where}: the silence went unanswered`,
    ).toBeGreaterThan(0);
    expect(after.choices, `${where}: the talk went on`).toEqual([]);
    for (const line of said)
      expect(
        written.some(
          (row) =>
            line.sourceRecordIds.includes("H002:" + row.at) &&
            row.bits.some(
              (bit) =>
                ("say" in bit
                  ? bit.say
                  : "note" in bit
                    ? bit.note
                    : undefined) === line.text,
            ),
        ),
        `${where}: not on the page: ${line.text}`,
      ).toBe(true);
    return;
  }
  throw new Error(`No cashier spoke in: ${passedOver.join("; ")}`);
}, 900000);

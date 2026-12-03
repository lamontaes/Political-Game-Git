import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { ELECTIONS_MODULE_ID } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { campaignAnswer } from "../../../src/director/campaign-answer";
import { officeSaid } from "../../../src/director/cause-facts";

// A person's answer to a campaign ask knows the race it is for: with the
// asker's filing, the answer can name the office and the other candidate
// (the door's reads, door-facts.ts, do the same). The owner, Dec 1: "the
// 3-word answers and the nothing and the no".
// Places are drawn (drawn-place-tests): a place is passed over, and named,
// when no one has filed by the end of the search.
interface Filing {
  id: string;
  personId: string;
  contestId: string;
  status: string;
}

it("names the office or the other candidate in some answers once a filing is given", () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`campaign-answer-race:${draw}`, "campaign-asks");
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core } = world;
    const api = coreAPI(core);
    const filings = () =>
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("filings")
        .rows() as unknown as Filing[];
    for (let week = 0; week < 40 && !filings().length; week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const one = filings()
      .filter((row) => row.status !== "withdrawn")
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!one) {
      tried.push(`${place.name}: no filing`);
      continue;
    }
    const asker = one.personId as PersonId;
    const speakers = [...core.people.values()]
      .filter((p) => p.alive && p.id !== asker)
      .slice(0, 40);
    const said = speakers.flatMap((speaker) =>
      (["volunteer", "endorse"] as const).flatMap((ask) =>
        [true, false].map(
          (yes) =>
            campaignAnswer(core, {
              speakerId: speaker.id,
              playerId: asker,
              ask,
              yes,
              momentKey: `race|${speaker.id}`,
              filingId: one.id,
            })?.text ?? "",
        ),
      ),
    );
    for (const text of said) expect(text, place.name).not.toMatch(/[{}]/);
    const office = officeSaid(core, { contestId: one.contestId })?.text;
    expect(office, place.name).toBeTruthy();
    expect(
      said.filter((text) => text.includes(office!)).length,
      `${place.name}: no answer names ${office}`,
    ).toBeGreaterThan(0);
    const longer = said.filter((text) => text.split(/\s+/).length > 6);
    expect(longer.length, place.name).toBeGreaterThan(0);
    return;
  }
  throw new Error(`no drawn place had a filing: ${tried.join("; ")}`);
}, 600_000);

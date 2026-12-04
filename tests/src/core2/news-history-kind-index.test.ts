import { expect, it } from "vitest";
import { createLifeCore } from "../../../src/core2/life";
import { newsModule, newsStories } from "../../../src/core2/modules/news";
import { viewsModule } from "../../../src/core2/modules/views";
import { historyOf } from "../../../src/core2/past-history";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import { buildPopulation } from "../../../src/core2/population";

/**
 * A by-kind read of the one history reader takes the printed stories of each
 * asked kind from the stories table's by-kind index instead of walking every
 * story (a year's election work asked this thousands of times). It must tell
 * the same stories a walk of the table does, for one kind, several kinds, a
 * repeated kind, a kind nobody printed, and a story printed after an earlier
 * read.
 */
const input = buildPopulation({
  seed: "news-kind-index",
  startedAt: "2021-01-01",
  minimumPeople: 80,
});
const core = createLifeCore(input, { modules: [viewsModule, newsModule] });
const api = coreAPI(core);
const person = [...core.people.values()].find(
  (row) => row.tier !== "husk" && row.alive,
)!;

function print(id: string, kind: string): void {
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind,
    personIds: [person.id],
    placeId: person.placeId,
    publicRecord: true,
    facts: {},
    source: { tag: "SOURCED", citation: "Fixture.", asOf: core.date },
  });
}

const told = (kinds: string[], from?: "played") =>
  historyOf(core, { nation: true }, { kinds, ...(from ? { from } : {}) })
    .filter((event) => newsStories(api).some((row) => row.id === event.id))
    .map((event) => event.id)
    .filter((id, at, all) => all.indexOf(id) === at)
    .sort();
const walked = (kinds: string[]) =>
  newsStories(api)
    .filter((row) => kinds.includes(row.kind))
    .map((row) => row.id)
    .sort();

it("tells the stories of the asked kinds as a walk of the table does", () => {
  print("fixture-a-1", "fixture.alpha");
  print("fixture-a-2", "fixture.alpha");
  print("fixture-b-1", "fixture.beta");
  print("fixture-c-1", "fixture.gamma");
  expect(walked(["fixture.alpha"])).toHaveLength(2);
  expect(told(["fixture.alpha"])).toEqual(walked(["fixture.alpha"]));
  expect(told(["fixture.alpha", "fixture.beta"])).toEqual(
    walked(["fixture.alpha", "fixture.beta"]),
  );
  expect(told(["fixture.beta", "fixture.beta"])).toEqual(
    walked(["fixture.beta"]),
  );
  expect(told(["fixture.nobody-printed"])).toEqual([]);
  expect(told(["fixture.alpha", "fixture.beta"], "played")).toEqual(
    walked(["fixture.alpha", "fixture.beta"]),
  );
  // A story printed after an earlier read is read at once.
  print("fixture-a-3", "fixture.alpha");
  expect(told(["fixture.alpha"])).toEqual(walked(["fixture.alpha"]));
  expect(told(["fixture.alpha"])).toHaveLength(3);
});

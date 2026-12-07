import { afterEach, describe, expect, it, vi } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { piecesInput, piecesSource } from "../../support/core-pieces-fixture";
import { createLifeCore } from "../../../src/core2/life";
import {
  pastRowsOf,
  preStartHistory,
  preStartWindow,
  recordPreStartLater,
  runPreStart,
  type HistoryRecord,
  type PreStartModule,
} from "../../../src/core2/pre-start";

/** A history row of a kind, dated inside the run. */
const row = (
  id: string,
  kind: string,
  date: string,
): Omit<HistoryRecord, "moduleId"> => ({
  id,
  date: date as HistoryRecord["date"],
  kind,
  facts: {},
  publicRecord: true,
  source: piecesSource,
});

function world() {
  const fixture: PreStartModule = {
    id: "fixture-kinds",
    preStart: {
      phase: "economy",
      run(_api, _window, history) {
        for (const [i, kind] of ["a", "b", "a", "c", "a"].entries())
          history.record(row(`run-${i}`, `kind.${kind}`, `2023-0${i + 1}-01`));
      },
    },
  };
  const core = createLifeCore(piecesInput(), { modules: [fixture] });
  runPreStart(core, preStartWindow(core, "2022-01-01", "quarter"));
  return core;
}

describe("a read of the pre-start history by kind", () => {
  // Play runs with bookkeeping off; on, a read also walks the history to check its answer.
  let was: boolean | undefined;
  const play = () => {
    was = setBookkeeping(false);
  };
  afterEach(() => {
    if (was !== undefined) setBookkeeping(was);
    was = undefined;
  });

  it("lists a kind's rows in history order, as a scan of the whole history does", () => {
    const core = world();
    for (const kind of ["kind.a", "kind.b", "kind.c", "kind.none"])
      expect(preStartHistory(core, { kind })).toEqual(
        preStartHistory(core).filter((each) => each.kind === kind),
      );
    expect(preStartHistory(core, { kind: "kind.a" })).toHaveLength(3);
  });

  it("walks the history once for a kind however often it is read", () => {
    const core = world();
    play();
    const walk = vi.spyOn(pastRowsOf(core) as HistoryRecord[], "filter");
    for (let n = 0; n < 5; n += 1) preStartHistory(core, { kind: "kind.a" });
    // Bills asked about every law, and each ask walked every row of the past.
    expect(walk).toHaveBeenCalledTimes(1);
  });

  it("reads again after a write of that kind, and only that kind", () => {
    const core = world();
    play();
    // The first write sorts the whole history and builds its index, so it drops every list;
    // the writes after it insert in order and touch only their own kinds.
    recordPreStartLater(core, "fixture-later", [
      row("later-0", "kind.a", "2023-01-10"),
    ]);
    const before = preStartHistory(core, { kind: "kind.a" }).length;
    preStartHistory(core, { kind: "kind.b" });
    const walk = vi.spyOn(pastRowsOf(core) as HistoryRecord[], "filter");
    recordPreStartLater(core, "fixture-later", [
      row("later-1", "kind.a", "2023-02-15"),
      row("later-2", "kind.a", "2022-06-01"),
    ]);
    const after = preStartHistory(core, { kind: "kind.a" });
    expect(after).toHaveLength(before + 2);
    expect(after.map((each) => each.id)).toEqual(
      preStartHistory(core)
        .filter((each) => each.kind === "kind.a")
        .map((each) => each.id),
    );
    // Kind b is listed already and the write did not touch it.
    walk.mockClear();
    preStartHistory(core, { kind: "kind.b" });
    expect(walk).not.toHaveBeenCalled();
  });

  it("does not keep a row a refused write left appended and unsorted out of the next read", () => {
    const core = world();
    preStartHistory(core, { kind: "kind.a" });
    expect(() =>
      recordPreStartLater(core, "fixture-later", [
        row("later-z", "kind.a", "2022-02-01"),
        row("run-0", "kind.a", "2022-03-01"),
      ]),
    ).toThrow();
    expect(preStartHistory(core, { kind: "kind.a" })).toEqual(
      preStartHistory(core).filter((each) => each.kind === "kind.a"),
    );
  });

  it("reads a kind as a scan does after a refused write and a later write of another kind", () => {
    const core = world();
    expect(() =>
      recordPreStartLater(core, "fixture-later", [
        row("later-z", "kind.a", "2022-02-01"),
        row("run-0", "kind.a", "2022-03-01"),
      ]),
    ).toThrow();
    // Read after the refusal (the history is unsorted), then write only another kind.
    preStartHistory(core, { kind: "kind.a" });
    recordPreStartLater(core, "fixture-later", [
      row("later-b", "kind.b", "2022-01-15"),
    ]);
    expect(preStartHistory(core, { kind: "kind.a" })).toEqual(
      preStartHistory(core).filter((each) => each.kind === "kind.a"),
    );
  });
});

// A pager of member cards cuts its rows to the card's own height. A card taller than its row
// overflows the box by the difference, so the box scrolls by a few pixels with room beside it
// (ui-look: "scroll with free space" on Government and Parties).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/bench/play.css", "utf8");
const play = readFileSync("src/bench/play.mjs", "utf8");

describe("member card pagers", () => {
  const cardHeight = Number(
    /#sheet-body \.member-card \{[^}]*?\n\s*height: (\d+)px;/.exec(css)?.[1],
  );
  const rowConstant = Number(/const MEMBER_CARD_ROW = (\d+);/.exec(play)?.[1]);

  it("reads the card's height from the stylesheet", () => {
    expect(cardHeight).toBeGreaterThan(0);
  });

  it("cuts its rows to that height", () => {
    expect(rowConstant).toBe(cardHeight);
  });

  it("every pager of member cards uses the one row height", () => {
    // The members pager and the party's holders pager hold member cards; neither types a row height.
    const holders = /className: "members-pager"/.exec(play);
    expect(holders).not.toBeNull();
    expect(play).not.toMatch(
      /rowHeight: 64,\n\s+gap: 8,\n\s+className: "members-pager"/,
    );
    expect(play.match(/rowHeight: MEMBER_CARD_ROW/g)?.length).toBe(2);
  });
});

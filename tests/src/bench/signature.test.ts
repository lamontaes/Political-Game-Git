import { describe, expect, it } from "vitest";
// @ts-expect-error a page module, plain JavaScript
import { HANDS, signatureShape } from "../../../src/bench/ui/signature.mjs";

const person = (i: number) => ({ id: `person_${i}`, name: "Rae Ortiz" });

describe("how a person signs", () => {
  it("is the same every time, and differs between people of one name", () => {
    expect(signatureShape(person(1))).toEqual(signatureShape(person(1)));
    const drawn = new Set(
      Array.from({ length: 40 }, (_, i) =>
        JSON.stringify(signatureShape(person(i))),
      ),
    );
    expect(drawn.size).toBe(40);
  });

  it("uses all six hands and stays inside its box", () => {
    const shapes = Array.from({ length: 200 }, (_, i) =>
      signatureShape({
        id: `person_${i}`,
        name: "Maximiliana Featherstonehaugh",
      }),
    );
    expect(new Set(shapes.map((s) => s.hand))).toEqual(new Set(HANDS));
    for (const shape of shapes)
      for (const text of shape.texts)
        expect(text.x + text.width).toBeLessThanOrEqual(240);
  });
});

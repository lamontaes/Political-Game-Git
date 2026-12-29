import { expect, it } from "vitest";
import { CIRCUMSTANCES } from "../../../src/director/circumstance";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";

it("gives every circumstance a situation type cause and a scene-web row", () => {
  const labels = new Set(
    SITUATION_LIBRARY.types.flatMap((type) =>
      type.causes.flatMap((cause) =>
        cause.match?.label ? [`${type.key}|${cause.match.label}`] : [],
      ),
    ),
  );
  for (const row of CIRCUMSTANCES.rows)
    expect(labels.has(`${row.typeKey}|circumstance:${row.id}`), row.id).toBe(
      true,
    );
});

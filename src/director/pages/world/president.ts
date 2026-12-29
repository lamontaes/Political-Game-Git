import type { ReaderGroup } from "../page-world";
import { addressPoints } from "../../opening-facts";
export const president: ReaderGroup = {
  facts: {},
  fills: {
    "president.one-thing-said": ({ opening, recordId }) =>
      opening && opening.id === recordId
        ? addressPoints(opening)[0]?.about
        : undefined,
  },
};

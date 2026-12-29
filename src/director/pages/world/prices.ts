import { inaugural } from "../inaugural-record";
import type { ReaderGroup } from "../page-world";
import { macroHistory } from "../../speech-outline";
export const prices: ReaderGroup = {
  facts: {
    "prices.outran-pay": (moment) =>
      inaugural(moment).facts["prices.outran-pay"],
    "prices.up-over-year": ({ core, at }) => {
      const history = macroHistory(core).filter(
        (r) => r.month < at.date.slice(0, 7),
      );
      const last = history.at(-1);
      if (!last) return;
      const month =
        String(Number(last.month.slice(0, 4)) - 1) + last.month.slice(4);
      const before = history.find((r) => r.month === month);
      if (
        before &&
        Number.isFinite(before.priceIndex) &&
        Number.isFinite(last.priceIndex)
      )
        return last.priceIndex > before.priceIndex;
    },
  },
  fills: {},
};

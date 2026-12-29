import { inaugural } from "../inaugural-record";
import type { ReaderGroup } from "../page-world";

export const pay: ReaderGroup = {
  facts: {
    "pay.outran-prices": (moment) =>
      inaugural(moment).facts["pay.outran-prices"],
  },
  fills: {},
};

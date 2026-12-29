import type { ReaderGroup } from "../page-world";
import { addressRecord, heardAddress, stateName } from "../home-record";
import { ADDRESS_FACT } from "../../opening-facts";
import { sentenceText } from "../../address-render";
import { P } from "../../../core2/parameters";
export const address: ReaderGroup = {
  facts: {
    "address.before-evening": (m) => {
      const minute = addressRecord(m)?.facts?.[ADDRESS_FACT.airsAtMinute];
      if (
        typeof minute === "string" &&
        /^\d+$/.test(minute) &&
        Number(minute) < P.hoursPerDay * P.minutesPerHour
      )
        return Number(minute) < 18 * P.minutesPerHour;
    },
    "address.spoke-of-prices": (m) =>
      heardAddress(m)?.points.some((p) => p.claim?.startsWith("prices-")),
    "address.spoke-of-storm": (m) => {
      const state = stateName(m);
      if (!state) return;
      const name = new RegExp("\\b" + state + "\\b");
      return heardAddress(m)?.said.some(
        (s) =>
          /\bstorms?\b/i.test(sentenceText(s)) && name.test(sentenceText(s)),
      );
    },
  },
  fills: {},
};

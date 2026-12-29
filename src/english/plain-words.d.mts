export declare const MONTH_NAMES: readonly string[];
export declare function dateWords(
  iso: string,
  options?: {
    weekday?: boolean;
    month?: "long" | "short";
    year?: boolean | string;
  },
): string;
export declare function monthWords(iso: string): string;
export declare function monthName(iso: string): string;
export declare function capitalized(text: string): string;
export declare function timeWords(minuteOfDay: number): string;
export declare function moneyWords(
  minor: number,
  options?: { rounded?: boolean },
): string;
/** The player's choice in Options: "2/3" in place of "February 3". */
export declare function setNumericDates(on: boolean): void;
export declare function numericDatesOn(): boolean;

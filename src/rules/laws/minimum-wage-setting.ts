export interface MinimumWageSettingFact {
  readonly hourlyMinor: number;
  readonly level: "federal" | "state" | "local";
  readonly measureId: string | null;
  readonly designation: string | null;
  readonly effectiveAt: string | null;
}

/**
 * Select the higher state/federal floor, then a local floor only if it exceeds both. A world's
 * century may leave a level with no floor of its own, so a missing level is skipped; with no
 * floor at any level there is none.
 */
export function minimumWageSettingFromFacts(
  federal: MinimumWageSettingFact | null,
  state: MinimumWageSettingFact | null,
  local: MinimumWageSettingFact | null,
): MinimumWageSettingFact | null {
  const base =
    federal !== null &&
    (state === null || federal.hourlyMinor > state.hourlyMinor)
      ? federal
      : state;
  if (base === null) return local;
  return local !== null && local.hourlyMinor > base.hourlyMinor ? local : base;
}

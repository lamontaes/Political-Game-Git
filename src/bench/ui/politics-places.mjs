// The governments a Politics page can be read at, nearest the player first:
// the town or city, the county, the state and the country, each by its name.
export function places(gov, bodies, levels) {
  const names = new Map(
    gov.law.flatMap((law) =>
      law.levels
        .filter((l) => l.government)
        .map((l) => [l.level, l.government]),
    ),
  );
  for (const body of bodies) {
    if (body.level === "federal" || body.level === "state") continue;
    if (body.government) names.set(body.level, body.government);
  }
  for (const seat of gov.seats)
    if (!names.has(seat.level) && seat.government)
      names.set(seat.level, seat.government);
  const rank = (k) =>
    k === "federal" ? 3 : k === "state" ? 2 : k === "county" ? 1 : 0;
  return [...names]
    .filter(([k]) => levels.includes(k))
    .sort(([a], [b]) => rank(a) - rank(b));
}

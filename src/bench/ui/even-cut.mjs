/** Where to cut a list in two, in its order, so its halves come out most even: the second's start. */
export function evenCut(heights) {
  const sum = (part) => part.reduce((total, n) => total + n, 0);
  const taller = (at) =>
    Math.max(sum(heights.slice(0, at)), sum(heights.slice(at)));
  return heights
    .map((_, at) => at)
    .slice(1)
    .sort((a, b) => taller(a) - taller(b) || b - a)[0];
}

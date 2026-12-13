// Short labels for a row of tabs whose names share their opening words: a town's papers are
// all "{town} {masthead word}", so a tab cut to fit its row showed the town and lost the word
// that tells the papers apart. Each name drops the longest run of whole opening words it shares
// with another name, as long as a word is left; the full name stays the tab's hover title and
// the masthead's. A label that would match another's keeps its full name.
export function tabLabels(names) {
  const words = names.map((name) => name.split(" "));
  const shared = (a, b) => {
    let count = 0;
    while (count < a.length && count < b.length && a[count] === b[count])
      count += 1;
    return count;
  };
  const labels = words.map((own, index) => {
    let drop = 0;
    words.forEach((other, at) => {
      if (at !== index) drop = Math.max(drop, shared(own, other));
    });
    return drop > 0 && drop < own.length
      ? own.slice(drop).join(" ")
      : names[index];
  });
  return labels.map((label, index) =>
    labels.some((other, at) => at !== index && other === label)
      ? names[index]
      : label,
  );
}

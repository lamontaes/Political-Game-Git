/**
 * The words of every open Story pull request in one scratch tree, for the
 * playable export and the read loop (CTO, Dec 2: "main plus every open Story
 * PR, merged in a scratch tree ... Mark each line with its piece key and the
 * PR it came from"). Development tooling; nothing here ships.
 *
 *   node --import tsx scripts/story/scratch-tree.ts <sparse copy dir> [--skip 11285,11286] [--out <keys.json>]
 *
 * In the copy (scripts/storage/helper-checkout.sh), from origin/main: each
 * open pull request whose branch starts "story-" is merged in, stacked ones
 * after their base. The bank keys a pull request's own diff adds or changes
 * (against its own base, so a stacked one is credited only with its lines)
 * are written to the keys file as key -> PR. A conflict in data/english is
 * resolved by key (both sides' parts kept, the pull request's own keys from
 * its side); a conflict anywhere else skips that pull request, and the report
 * names it. `words:rules` runs at the end, so the pulled list is the merged
 * tree's.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const [dir, ...rest] = process.argv.slice(2);
if (!dir)
  throw new Error(
    "usage: scratch-tree.mjs <copy dir> [--skip n,n] [--out file]",
  );
/** How many times a pull request's fetch is tried before the run stops. */
const FETCH_TRIES = 3;
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const flag = (name: string) => {
  const at = rest.indexOf(name);
  return at >= 0 ? rest[at + 1] : undefined;
};
const skip = new Set(
  (flag("--skip") ?? "").split(",").filter(Boolean).map(Number),
);
const out = flag("--out") ?? path.join(dir, ".scratch-keys.json");
const git = (...args: string[]): string =>
  execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  }).trim();
const tryGit = (...args: string[]): { ok: boolean; out: string } => {
  try {
    return { ok: true, out: git(...args) };
  } catch (error) {
    return { ok: false, out: String((error as Json).stdout ?? error) };
  }
};
const gh = (route: string): Json =>
  JSON.parse(
    execFileSync("gh", ["api", route], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
    }),
  );

/** A bank file's parts by key, at a revision; empty where the file is not there. */
function partsAt(rev: string, file: string): Map<string, string> {
  const shown = tryGit("show", `${rev}:${file}`);
  if (!shown.ok) return new Map();
  try {
    const json = JSON.parse(shown.out);
    return new Map(
      ((json.parts ?? []) as Json[]).map((part) => [
        String(part.key),
        JSON.stringify(part),
      ]),
    );
  } catch {
    return new Map();
  }
}

/** Two JSON values made one: objects key by key, arrays as a union (by `key` where items have one), else theirs. */
function union(ours: Json, theirs: Json, own: ReadonlySet<string>): Json {
  if (Array.isArray(ours) && Array.isArray(theirs)) {
    const keyOf = (item: Json): string =>
      item && typeof item === "object" && "key" in item
        ? `key:${item.key}`
        : JSON.stringify(item);
    const at = new Map(ours.map((item, index) => [keyOf(item), index]));
    const merged = [...ours];
    for (const item of theirs) {
      const key = keyOf(item);
      if (!at.has(key)) {
        at.set(key, merged.length);
        merged.push(item);
      } else if (item && typeof item === "object" && own.has(item.key))
        merged[at.get(key)!] = item;
    }
    return merged;
  }
  if (
    ours &&
    theirs &&
    typeof ours === "object" &&
    typeof theirs === "object"
  ) {
    const merged = { ...ours };
    for (const [key, value] of Object.entries(theirs))
      merged[key] = key in ours ? union(ours[key], value, own) : value;
    return merged;
  }
  return theirs;
}

git("fetch", "-q", "origin", "main");
git("checkout", "-q", "-f", "--detach", "origin/main");
const open: Json[] = [];
for (let page = 1; ; page += 1) {
  const rows = gh(
    `repos/lamontaes/Political-Game-Git/pulls?state=open&per_page=100&page=${page}`,
  );
  open.push(...rows);
  if (rows.length < 100) break;
}
const story = open
  .filter((pr) => pr.head.ref.startsWith("story-") && !skip.has(pr.number))
  .sort((a, b) => a.number - b.number);
const byRef = new Map(story.map((pr) => [pr.head.ref, pr]));
// Stacked pull requests after the one they stand on.
const ordered: Json[] = [];
const placed = new Set<number>();
const place = (pr: Json) => {
  if (placed.has(pr.number)) return;
  const base = byRef.get(pr.base.ref);
  if (base) place(base);
  placed.add(pr.number);
  ordered.push(pr);
};
story.forEach(place);

const keys: Record<string, number> = {};
const merged: { pr: number; ref: string; keys: number }[] = [];
const skipped: { pr: number; ref: string; conflicts: string[] }[] = [];
for (const pr of ordered) {
  const head = `refs/scratch/${pr.number}`;
  // A fetch through the proxy can drop a pack: try it again, three times.
  for (let tries = 1; ; tries += 1) {
    // The last try asks for every object afresh: a thin pack can lean on a
    // base this copy's shared store lacks ("unresolved deltas").
    const fetched = tryGit(
      "fetch",
      "-q",
      ...(tries === FETCH_TRIES ? ["--refetch"] : []),
      "origin",
      `+refs/pull/${pr.number}/head:${head}`,
    );
    if (fetched.ok) break;
    if (tries >= FETCH_TRIES) throw new Error(fetched.out);
  }
  const baseRef = byRef.has(pr.base.ref)
    ? `refs/scratch/${byRef.get(pr.base.ref).number}`
    : "origin/main";
  const from = git("merge-base", baseRef, head);
  const own = new Set<string>();
  for (const file of git("diff", "--name-only", from, head).split("\n"))
    if (/^data\/english\/parts\/.+\.json$/.test(file)) {
      const before = partsAt(from, file);
      for (const [key, text] of partsAt(head, file))
        if (before.get(key) !== text) {
          own.add(key);
          keys[key] = pr.number;
        }
    }
  const merge = tryGit("merge", "-q", "--no-edit", head);
  if (!merge.ok) {
    const conflicted = git("diff", "--name-only", "--diff-filter=U")
      .split("\n")
      .filter(Boolean);
    const outside = conflicted.filter(
      (file) => !file.startsWith("data/english/"),
    );
    // Refused before it began (a file in the way), or a conflict in code:
    // that pull request is left out and named.
    if (!conflicted.length || outside.length) {
      tryGit("merge", "--abort");
      skipped.push({
        pr: pr.number,
        ref: pr.head.ref,
        conflicts: outside.length
          ? outside
          : [merge.out.split("\n")[0] ?? "refused"],
      });
      for (const key of own) if (keys[key] === pr.number) delete keys[key];
      continue;
    }
    for (const file of conflicted) {
      const ours = tryGit("show", `:2:${file}`);
      const theirs = tryGit("show", `:3:${file}`);
      let text;
      if (file.endsWith(".json")) {
        const parse = (side: { ok: boolean; out: string }) =>
          side.ok ? JSON.parse(side.out) : undefined;
        text = `${JSON.stringify(union(parse(ours), parse(theirs), own), null, 2)}\n`;
      } else {
        const lines = [
          ...new Set([
            ...(ours.ok ? ours.out.split("\n") : []),
            ...(theirs.ok ? theirs.out.split("\n") : []),
          ]),
        ];
        text = `${lines.join("\n")}\n`;
      }
      writeFileSync(path.join(dir, file), text);
      git("add", file);
    }
    git("commit", "-q", "--no-edit");
  }
  merged.push({ pr: pr.number, ref: pr.head.ref, keys: own.size });
}
execFileSync("npm", ["run", "-s", "words:rules"], {
  cwd: dir,
  stdio: "ignore",
  env: {
    ...process.env,
    OCD_STORAGE_OVERRIDE: "cloud session, owner approved Oct 14",
  },
});
writeFileSync(out, `${JSON.stringify(keys, null, 1)}\n`);
const report = {
  main: git("rev-parse", "origin/main"),
  merged,
  skipped,
};
writeFileSync(
  path.join(dir, ".scratch-report.json"),
  `${JSON.stringify(report, null, 1)}\n`,
);
process.stdout.write(
  `${merged.length} merged, ${skipped.length} skipped (${skipped.map((row) => `#${row.pr}: ${row.conflicts.join(" ")}`).join("; ") || "none"}); ${Object.keys(keys).length} keys -> ${out}\n`,
);

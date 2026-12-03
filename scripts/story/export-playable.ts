/**
 * The playable export (CTO, Dec 2: "a playable export of real scenes for the
 * owner"): every scene a drawn life meets from Start Game to its first race's
 * night, with every reply path expanded to its end, and each address told as
 * its boxes, written as one JSON file the owner's page plays.
 * Development tooling; shipped play never imports it.
 *
 *   node --import tsx scripts/story/export-playable.ts --from <dir of saved road lives>
 *        [--out docs/story/playable/scenes.json] [--branches a,b] [--prs <file>]
 *        [--forced-from <dir of lives played with --force>]
 *
 * The lives come from the read loop (`npm run words:composed -- --road --save
 * <dir>`), so the scenes are the ones the engine played, in the worlds it
 * drew. Each scene's tree is the composer's own: at every asker turn the line
 * the engine says, and every reply the player could pick, each followed to
 * its end. `--prs` names a JSON map of piece key to pull request, so a line
 * is marked with the writer's PR it came from.
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bustPath } from "../../src/bench/bust";
import type { PlayedLife, PlayedScene } from "../words/composed";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const ROOT = path.resolve(import.meta.dirname, "../..");
const STRETCHES = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "stretches.json"), "utf8"),
) as { stretches: Record<string, readonly string[]>; otherwise: string };

/** The stretch of the road a scene's purpose belongs to (stretches.json). */
function stretchOf(purpose: string): string {
  for (const [stretch, purposes] of Object.entries(STRETCHES.stretches))
    if (purposes.includes(purpose) || purposes.includes(purpose.split(".")[0]!))
      return stretch;
  return STRETCHES.otherwise;
}

export interface PlayableNode {
  speaker: string;
  text: string;
  move?: string;
  key?: string;
  pr?: number;
  next: string[];
  end?: { outcome: string; text: string };
}

interface Built {
  nodes: Record<string, PlayableNode>;
  start: string;
  cuts: number;
  lies: number;
}

/** A scene's whole tree as nodes, each line its own node, every reply followed to its end. */
function buildNodes(
  scene: PlayedScene,
  id: string,
  playerId: string,
  prs: ReadonlyMap<string, number>,
): Built {
  const nodes: Record<string, PlayableNode> = {};
  let made = 0;
  let cuts = 0;
  let lies = 0;
  const speakerOf = (line: Json): string =>
    line.role === "narrator"
      ? "narrator"
      : line.role === "asked" || line.speakerId === playerId
        ? "player"
        : String(line.speakerId ?? scene.askerId ?? "narrator");
  const add = (line: Json): string => {
    const nodeId = `${id}/n${made++}`;
    const key = (line.parts as string[] | undefined)?.at(-1);
    const pr = key ? prs.get(key) : undefined;
    nodes[nodeId] = {
      speaker: speakerOf(line),
      text: String(line.text),
      ...(line.move ? { move: String(line.move) } : {}),
      ...(key ? { key } : {}),
      ...(pr ? { pr } : {}),
      next: [],
    };
    return nodeId;
  };
  /** Chains lines in order; returns the first and the last id. */
  const chain = (lines: readonly Json[]): [string, string] | null => {
    let first: string | null = null;
    let last: string | null = null;
    for (const line of lines) {
      const at = add(line);
      if (last) nodes[last]!.next.push(at);
      first ??= at;
      last = at;
    }
    return first && last ? [first, last] : null;
  };
  /** One tree node: its lines, then its close or its replies; returns its first id. */
  const walk = (node: Json | null, before: string | null): void => {
    if (!node) {
      cuts += 1;
      return;
    }
    const lines = (node.lines ?? []) as Json[];
    const own = chain(lines);
    let last = before;
    if (own) {
      if (before) nodes[before]!.next.push(own[0]);
      last = own[1];
    }
    const replies = (node.replies ?? []) as Json[];
    if (!replies.length && node.branches?.length) {
      // After a lie the page takes the branch the world's record gives: the
      // first, as the composer plays it.
      lies += 1;
      walk(node.branches[0].node, last);
      return;
    }
    if (!replies.length) {
      const close = node.end?.close
        ? chain([{ ...node.end.close, role: node.end.close.role ?? "asker" }])
        : null;
      if (close && last) nodes[last]!.next.push(close[0]);
      const endAt = close?.[1] ?? last;
      if (endAt)
        nodes[endAt]!.end = {
          outcome: String(node.end?.outcome ?? "open"),
          text: String(node.end?.ending?.label ?? ""),
        };
      return;
    }
    for (const reply of replies) {
      const at = add({ ...reply.line, role: "asked" });
      if (last) nodes[last]!.next.push(at);
      walk(reply.next, at);
    }
  };
  const opening = chain([
    ...((scene.narration ?? []) as Json[]).map((line) => ({
      ...line,
      role: "narrator",
    })),
    ...((scene.opening ?? []) as Json[]),
  ]);
  walk(scene.tree, opening?.[1] ?? null);
  const start = opening?.[0] ?? Object.keys(nodes)[0]!;
  return { nodes, start, cuts, lies };
}

/** Every path from the start reaches an end; every next names a node. */
function checkNodes(built: Built, id: string): string[] {
  const wrong: string[] = [];
  for (const [nodeId, node] of Object.entries(built.nodes)) {
    for (const next of node.next)
      if (!built.nodes[next]) wrong.push(`${id}: ${nodeId} points at ${next}`);
    if (!node.next.length && !node.end)
      wrong.push(`${id}: ${nodeId} ends with no end`);
  }
  return wrong;
}

const yearsOld = (birthDate: string, date: string) => {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = date.split("-").map(Number);
  return y! - by! - (m! < bm! || (m === bm && d! < bd!) ? 1 : 0);
};

function args(argv: readonly string[]) {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1)
    if (argv[i]!.startsWith("--")) out[argv[i]!.slice(2)] = argv[i + 1] ?? "";
  return out;
}

function main() {
  const options = args(process.argv.slice(2));
  const from = options.from;
  if (!from || !existsSync(from))
    throw new Error("--from <dir of saved road lives>");
  const prs = new Map<string, number>(
    options.prs
      ? Object.entries(
          JSON.parse(readFileSync(options.prs, "utf8")) as Record<
            string,
            number
          >,
        )
      : [],
  );
  const lives = readdirSync(from)
    .filter((name) => name.endsWith(".json"))
    .map(
      (name) =>
        JSON.parse(readFileSync(path.join(from, name), "utf8")) as PlayedLife,
    )
    .filter((life) => life.road);
  // Lives played with the force pass (`--force`): only the scenes it forced,
  // since their road repeats a plain life's world and its scenes.
  const forcedFrom = options["forced-from"];
  if (forcedFrom && existsSync(forcedFrom))
    for (const name of readdirSync(forcedFrom).filter((file) =>
      file.endsWith(".json"),
    )) {
      const life = JSON.parse(
        readFileSync(path.join(forcedFrom, name), "utf8"),
      ) as PlayedLife;
      if (!life.road) continue;
      lives.push({
        ...life,
        scenes: (life.scenes ?? []).filter((scene) => scene.forced),
        texts: [],
      } as PlayedLife);
    }
  const scenes: Json[] = [];
  const speeches: Json[] = [];
  const wrong: string[] = [];
  let cuts = 0;
  let lies = 0;
  for (const life of lives) {
    const name = new Map(life.people.map((row) => [row.id, row.full]));
    const [placeName, stateName] = [
      life.place.split(",")[0]!.trim(),
      life.place.split(",").at(-1)!.trim(),
    ];
    for (const scene of life.scenes) {
      if (!scene.tree) continue;
      const id = `${life.seed}:${scene.typeKey}:${scene.momentId}`;
      const built = buildNodes(scene, id, life.playerId, prs);
      cuts += built.cuts;
      lies += built.lies;
      wrong.push(...checkNodes(built, id));
      // The people the scene stages carry `personId`; everyone who speaks,
      // staged or heard, is kept beside the staging as `cast`.
      const people = ((scene.stage?.people ?? []) as Json[])
        .map((row): Json => ({ ...row, id: row.personId ?? row.id }))
        .filter((row) => row.id !== life.playerId);
      const speakers = new Set(
        Object.values(built.nodes)
          .map((node) => node.speaker)
          .filter((who) => who !== "narrator" && who !== "player"),
      );
      const heard = new Map(
        (((scene as Json).cast ?? scene.stage?.cast ?? []) as Json[]).map(
          (row) => [row.id, row],
        ),
      );
      const cast = [...speakers].map((who) => {
        const row = people.find((person) => person.id === who);
        const bust = row?.face?.bust ?? heard.get(who)?.bust;
        return {
          id: who,
          name: row?.name ?? name.get(who) ?? "",
          relationToPlayer: row?.role ?? heard.get(who)?.role ?? null,
          role: who === scene.askerId ? "asker" : "present",
          // Each layer as its file in the repo, by the game's own resolver.
          bust: bust
            ? {
                layers: (bust.layers as string[]).map((url) =>
                  path.relative(ROOT, fileURLToPath(bustPath(url))),
                ),
              }
            : null,
        };
      });
      for (const row of cast)
        for (const layer of row.bust?.layers ?? [])
          if (!existsSync(path.join(ROOT, layer)))
            wrong.push(
              `${id}: ${row.name}'s bust layer ${layer} is not on disk`,
            );
      const backdropFile = scene.stage?.backdrop?.file
        ? `art/backdrops/${scene.stage.backdrop.file}`
        : null;
      if (backdropFile && !existsSync(path.join(ROOT, backdropFile)))
        wrong.push(`${id}: backdrop ${backdropFile} is not on disk`);
      const asker = cast.find((row) => row.id === scene.askerId);
      scenes.push({
        id,
        purpose: scene.purpose,
        // Forced through dev mode's control after the road, not met in play.
        ...(scene.forced ? { forced: true } : {}),
        stretch: stretchOf(scene.family ?? scene.purpose),
        title: `${asker?.name ?? "Someone"}${asker?.relationToPlayer ? `, ${asker.relationToPlayer}` : ""}: ${scene.purpose.replace(/[-.]/g, " ")}`,
        world: {
          place: placeName,
          state: stateName,
          seed: life.seed,
          placeKey: life.draw.placeKey,
          date: scene.date,
        },
        player: {
          name: life.player?.name ?? name.get(life.playerId) ?? "",
          age: life.player ? yearsOld(life.player.birthDate, scene.date) : null,
        },
        cast,
        backdrop: backdropFile,
        start: built.start,
        nodes: built.nodes,
      });
    }
    for (const text of life.texts)
      if (text.kind.startsWith("speech:"))
        speeches.push({
          id: `${life.seed}:${text.id}`,
          kind: text.kind.slice("speech:".length),
          // The occasion the address's record names (inaugural, joint
          // address, State of the Union), so the page titles it right.
          ...(text.occasion ? { occasion: text.occasion } : {}),
          world: {
            place: placeName,
            state: stateName,
            seed: life.seed,
            placeKey: life.draw.placeKey,
            date: text.date,
          },
          speaker: {
            name: name.get(text.speakerId ?? "") ?? "",
            office: text.kind.slice("speech:".length),
          },
          boxes: text.screens.map((screen) =>
            screen.lines.map((line) => line.text).join(" "),
          ),
          // The player's own speech: the parts offered at each stage and the
          // one picked, so the page can offer the other wordings.
          ...(text.kind === "speech:player"
            ? {
                stages:
                  (life.speechBuilds ?? []).find(
                    (row) => row.date === text.date,
                  )?.stages ?? [],
              }
            : {}),
        });
  }
  if (cuts) wrong.push(`${cuts} paths cut at the composer's node bound`);
  if (wrong.length) {
    process.stderr.write(`${wrong.slice(0, 20).join("\n")}\n`);
    throw new Error(`${wrong.length} problems; nothing written`);
  }
  const out = {
    generatedAt: new Date().toISOString(),
    mainSha: execSync("git rev-parse origin/main", { cwd: ROOT })
      .toString()
      .trim(),
    branches: (options.branches ?? "").split(",").filter(Boolean),
    notes: [
      `Scenes as the engine played them in ${lives.length} drawn lives; at a lie (${lies} here) the page takes the branch the world's record gives.`,
    ],
    scenes,
    speeches,
  };
  const file =
    options.out ?? path.join(ROOT, "docs/story/playable/scenes.json");
  writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
  process.stdout.write(
    `${scenes.length} scenes, ${speeches.length} speeches, ${Object.values(scenes).reduce((n, s) => n + Object.keys(s.nodes).length, 0)} nodes from ${lives.length} lives -> ${path.relative(ROOT, file)}\n`,
  );
}

main();

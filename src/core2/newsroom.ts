/**
 * The people who write the town's news: each outlet's head and reporters,
 * read from the press engine's outlet rows. Kept apart from the press engine
 * so the engines that leave the newsroom alone (a campaign's asks, an
 * official's staff) read it without importing the press engine back.
 */
import type { CoreAPI } from "./types";

/** The press engine's module id (src/core2/modules/press.ts), as news.ts keeps it. */
const PRESS_MODULE_ID = "core2-press-v1";

/**
 * The people who write the town's news: each outlet's head and reporters. A
 * campaign does not ask them for money or evenings, and an official does not
 * hire them, as the press that covers a race or an office does not work for it.
 */
export function newsroomHere(api: CoreAPI): ReadonlySet<string> {
  const people = new Set<string>();
  if (!api.state.modules.has(PRESS_MODULE_ID)) return people;
  for (const row of api.moduleState(PRESS_MODULE_ID).table("outlets").rows()) {
    const outlet = row as unknown as {
      readonly headId?: string | null;
      readonly reporterIds?: readonly string[];
    };
    if (outlet.headId) people.add(outlet.headId);
    for (const id of outlet.reporterIds ?? []) people.add(id);
  }
  return people;
}

---
id: phone-caller-not-staged-in-the-room
title: "A phone call or letter scene stands the caller in the player's room"
area: director
kind: bug
priority: 3
size: S
status: merged
standard: 2
claimed-by: claude/pt-carryover-n16-44
pr: #10334
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: Carryover screens, Nov 23 sitting (N16-44)
merged-at: 2026-11-24T06:45:27.314Z
---

**What.** From the Nov 16 recording: in a scene whose setting is a call, the caller stands in the player's room, beside them. A call and a letter are between two people who are not in one room.
Seen: Nov 23, by reading the code. Not yet seen in a played call.

**Cause.** Found in code: the story builder in src/bench/story.ts (the `people:` line of the returned story, `peopleHere(core, backdrop.file, cast)`) stages every person in the scene's cast, whatever its setting; the `phone` setting (data `sceneSettings.phone` in src/bench/data/scene-places.json) draws the player's own home, so the caller appears in it.

**Fix.** For a scene whose setting is `phone` or `letter`, only the player is staged; the caller stays in `names`, `talkToId` and `talk.askerId`, so their lines and name are unchanged. No player text changes; the director is not touched.

**Time box.** 1 hour, one Sonnet session at medium.

**Rules.** Wire to the world: the rule is one check on the setting kind in the one story builder, so every call and letter scene gets it, and it adds no player text.

**Done when.** In a drawn place at 1440x900, a played call scene (for example a person who lost their job calling to ask for a word) shows only the player on the strip, the caller named in the talk. A second session plays one in the running game and sees no caller beside the player.

**Waits on.** Nothing.

**Files.** src/bench/story.ts

**Notes.**

**Notes (Reader, R42, Dec 5).** Screens' S26 (comment 7437329084) played this at Moorland, Kentucky (seed dba50a3d-5fd5-4a2a-b8aa-6df8c25c9b89, main 07bc000abba, 1440 by 900, dev mode on): Pat filed for the special at `contest:seat:US-KY:lower:032:0:2025-05-18:special`, and on Wednesday, February 19, 2025, 6:00 AM the circumstance `job-lost-calls` (started by `event:work.job-lost:2025-02-18:work-relationship_359d93947a88b2a8`, Emerson Hart, six years at Vincent Care Home) played over the home kitchen with no one in the room; the box names Emerson Hart and the narration reads "A television runs behind Emerson's voice on the call." The player's partner, Crystal, shows on the main screen before the call and again after it. Screens answered the strip question afterwards (comment 7437484341): m-22.png and m-24.png show no one on the strip, the player included; the talk box has no bust strip at all, and by code (`drawTalkStrip`, src/bench/play.mjs:470-504, which draws no speaker when `talkApart` is set) that is what a call draws. So "no caller beside the player" holds, but this item's Done when says the strip shows only the player, and the strip is empty. Screens calls the caller half seen and the player-on-the-strip half not reachable as written, and leaves the ruling to the CTO or Reader. Reader has not recorded `seen` and cannot rule; the question for the deputy is whether an empty strip with the caller named in the box meets the Done when. Also from Screens: the job loss at Moorland was started by dev mode's Make it happen (Calendar, Scenes panel, Reach out by phone: person_2a989d52add8b50b, work.job-lost, circumstance job-lost-calls), not by the world, and the call then played at the next morning's first hour through the Hour button, so the scene was staged by dev mode and the call itself was the game's. Screens' screenshots are m-22.png and m-24.png on its container only. Passed over by S26: Great Falls, Montana, Ashton-Sandy Spring, Maryland, Southport, Connecticut and Perryville, Missouri (nobody to lay off that day) and Nua, American Samoa (a jobless player this circumstance can't cast).

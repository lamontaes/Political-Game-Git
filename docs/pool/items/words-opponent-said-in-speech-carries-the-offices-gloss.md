---
id: words-opponent-said-in-speech-carries-the-offices-gloss
title: 'A character who says the opponent in speech says "Name, a member of the Florala Town Council," at first mention, the narrator''s gloss in a person''s mouth'
area: words
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** At the victory night the asker's lines fill {opponent} from the scene's facts, and at first mention the fill is the full name with what the person is to the listener, set off by commas: "Name, a member of the Florala Town Council,". That gloss is the narrator's context for someone the listener has not met (owner rule 136), and in a character's mouth it reads as a catalog title dropped into speech. Congress's three blind readers failed the follow "Say it exactly like that to them, and they'll hear it. People remember who didn't gloat, {opponent} included." at Florala, Alabama and Saluda, North Carolina (SA16 regrade, Dec 5, comment 7435482356; one reader: the catalog phrase "a member of the Florala Town Council" is dropped into speech), and it passed at West Liberty, West Virginia, where the opponent is named bare. Reader read the code and the data and did not replay either town. Seen: a played victory night where every line that says the opponent says the full name with no office phrase at first mention.

**Cause.** Found in code: `personFact` (src/director/purpose-scene.ts:700-707) says the person through `sayPerson`, whose `saidPersonOf` attaches `what` from `whatTheyAre` when the listener has not met them (src/director/said-person.ts:36-39); `saidAs` words a person who is known to the listener and not yet full-named as `nameWithWhat(full, person.what)` (src/english/said-as.ts:268-271), whose row is `"member": "a member of {body}"` (data/english/said-as.json:252), and the fact keeps the plain name in `bare`. A scene-talk slot says `bare` only when a comma or apostrophe follows it (src/english/grounded-english.ts:281-286); "People remember who didn't gloat, {opponent} included." has a space after the slot, so it says the fact's `text`, the name with the gloss. The comment above `sayPerson` (purpose-scene.ts:690-692) says by role and name the first time, so role at first mention is intended for narration; nothing in the code says whether a character's mouth should carry it. Not traced: why a sitting council member is not worded by the official branch (`office.before` plus the name, src/english/said-as.ts:247-252) instead, and which form West Liberty's line used.

**Fix.** Choose the smallest lever and say which in the PR: say the speech slot's `bare` where a character says the person (a rule in src/english/grounded-english.ts or scene-talk.ts that a spoken fill takes `bare`, whatever follows it); or have `personFact` leave `what` off for facts a scene's cause record already names (owner rule 136 words the gloss for someone the listener has not met, and a rival the player runs against should count as met); or give the slot a way to ask for the bare form in the bank. Narration that correctly carries the gloss keeps it. No line text changes, and the change holds for the rival, the winner and the beaten runner-up alike.

**Time box.** 2 hours

**Rules.** Wire to the world: the opponent is said from the records and the scene's own cause, once, for every scene the one fact builder serves. One engine per mechanic: no second saying path for speech.

**Done when.** A second session plays the victory night at Florala, Alabama (Congress's walk seed 1c94b779), Saluda, North Carolina (fda8b56e) and one place drawn by seed that nobody chose, names each place and seed, and the follow "Say it exactly like that to them..." says the opponent as the name with no office phrase at first mention; a test over spoken scene-talk fills, not narration, fails on main for a character's line that says a person with a "member of" phrase.

**Waits on.** Nothing.

**Files.** src/director/purpose-scene.ts,src/director/said-person.ts,src/english/said-as.ts,data/english/said-as.json

**Notes.** Filed by Reader, R37, Dec 5, from Congress's SA16 regrade (comment 7435482356) and the deputy's row 86. Twin search of docs/pool/items (file contents) for personFact, nameWithWhat, whatTheyAre, rule 136, knownToListener, "{opponent}", "catalog title" and "a member of the". Read: director-narrator-says-who-a-person-is (the gloss is that item's design for narration; its Done when covers the swearing-in and office hours, not speech), words-victory-night-worded (done; it built the {opponent} fact for a winner and says nothing of the gloss), words-office-labels-and-counter-seat-said-by-area (office labels), dev-scene-why-a-person-is-named-so (What read: a dev trace of why a scene names a person so), director-say-who-again-after-a-season-apart (What read: bare first names after a season apart) and words-oath-says-council-member-for-a-board-of-trustees (What read: the oath's wording; its scene calls the colleagues "a member of the Thompsonville Board of Trustees", the same gloss in narration). None covers a character saying the opponent with the gloss in speech.

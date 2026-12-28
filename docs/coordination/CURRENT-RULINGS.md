# Current rulings

The owner's rulings in force on December 28, 2026. Each line gives the rule, his exact words, the date, and the line in `OWNER-DECISIONS.md`. The rules are written by a session; only the quoted words are his. His Dec 7 words come from pull requests that quoted him. The newest ruling wins. A ruling that isn't on this page still stands; the log has them all. If a line number has moved, search for the quote, or run `node scripts/skill-ops/ruling-lines.mjs --write`.

## What the game is

- Playable comes before detailed. "I really just want to make the game playable, so I'm not worried about the super detailed stuff" (Nov 7, line 2118)
- The world is one simulation. Every screen, scene and story shows its records. "It's just different ways of displaying the same information" (Oct 28, line 2639)
- The world goes on without the player. "The world keeps living without my character. I am not the main character." (Oct 26, line 2749)
- Time runs until a scene or the player stops it. "The game is played through scenes. That's what stops time, or maybe you stop time." (Oct 27, line 2687)
- Work shifts and pay run in the background. "they just need to happen in the background so your character can get money" (Nov 24, line 506)
- Rent, notices, hearings and eviction are off for the home the player lives in, and stay for everybody else in town. "Yes, turn it off for me" (Dec 23, line 66)
- A mechanic the player never sees or feels is too deep. "that's the kind of stuff that work is being wasted on" (Nov 10, line 984)
- The player starts at 18 or older. "Life before 18 will come after early access." (Nov 16, line 844)
- A strong base game where everything connects, built so others can add to it. "I've described it like RimWorld, where I provide a really good base game and I everything's connected" (Dec 23, line 76)

## People and talk

How a line is written is the writing team's job, and those rulings are in the log. These are the ones the code has to keep.

- A speaker uses only what that speaker would know. "How do you know that guy's name is Dale?" (Dec 22, line 128)
- A scene is a talk with decisions that lead somewhere. "it needs to be like a real game, like a web or like a tree with a ton of decisions" (Dec 1, line 337)
- Up to four replies, each a different answer. "it's also allowed to have less than 4 options sometimes" (Nov 10, line 974)
- A line may stand with nothing filled in when it names the fact that makes it true of the person saying it. One that would fit anybody goes back to the writing team. "Change the rule" (Dec 23, line 91)
- Fix the cause of a bad line first: "IF IT'S WRONG IT'S AN ENGINE PROBLEM" (Nov 25). Then it goes back to the writing team or out; never filter it. "No, don't block. Remove. Change. This is how we get bloat." (Dec 2, line 444)
- What people, the narrator, the Journal and the news say comes only from the writing team's pages. Every other line leaves the game, and a quiet place waits for its page. The loading jokes stay. "All of it. All of it. All of it. Because I bet you a lot of it lives in different places too." (Dec 28, line 10)
- Narration never tells the date or the place. "you already know what day and time it is" (Nov 24, line 517)
- The narrator says who someone is, and why they are here, the first time the player meets them and before they speak (Oct 15, line 3129). Nobody the player already knows is introduced again. "I would assume at this point in the game, you would know who Denise is" (Dec 22, line 131)
- The opening speech is a presidential inaugural address, given on January 20 right after the oath. It is never a fireside chat, a rally or a talk about one bill. "Keep the inaugural on Jan 20, with the montage back." (Nov 23, line 580) He is not asked again: "I keep deciding on this." (Dec 22, line 120)
- Nobody speaks about something in the room that the screen doesn't show: no "take a seat", no chair, no paper in hand. "None of that works because it's not being shown on screen." (Dec 22, line 123)
- The Journal and people's histories read as a story. "That's not a story" (Nov 25, line 439)
- Every reader uses the one history. "THE JOURNAL, DIRECTOR, PERSON CARDS, ETC ALL PULL FROM THE SAME HISTORY." (Nov 25, line 427)
- Saying nothing and leaving are two separate buttons in the corner of a talk. "Those should be two buttons. Those should be two distinct things." (Dec 28, line 20)
- No meter shows what someone thinks of you. "No scale like that. No, that is not allowed in this game" (Oct 29, line 2418)

## Screens

- Controls come from the shared set. "needs to come from the UI kit. Every single piece, nothing invented" (Oct 28, line 2642)
- No scroll bars where there is room. "none of these scrollers, especially when there's ample dead space in these menus" (Nov 23, line 573)
- No box inside a box. "find out why it keeps happening, and explicitly forbid it" (Nov 23, line 569)
- No empty space or floating text. "There is still a lot of dead space though and text is just floating." (Nov 17, line 630)
- No subtitles or explaining lines under things. "REMOVE. THE. MENU. SUBTITLES. DO NOT REPLACE THEM" (Oct 27, line 2677)
- No arrows or page counts; a long list sits beside its detail. "I fucking hate when you put these arrows" (Nov 8, line 1048)
- No system pop-ups or scroll wheels. "I don't want any of that, or the scroll wheels" (Dec 1, line 290)
- No developer talk. "remove all of that from player facing stuff like that. That's dev talk." (Nov 5, line 2152)
- No sliders; show the data. "Those are too video game-like. I like data being shown." (Nov 5, line 2141)
- A disabled button says why on hover. "put the reason on the disabled button itself" (Dec 1, line 312)
- In a talk, the speaker is on the card; the others sit in a box at the top right. "They're supposed to be at the top right" (Nov 24, line 521)
- News is stories, shaped like a real paper. "look at real newspapers and take the stuff they do and just put it into a smaller form in the game" (Dec 1, line 302)
- The loading screen is a running log of short jokes about government, with no step names and no places in it. The bar and the town as the title stay. "I want them all to be the quips and stuff." (Dec 1, line 294)
- One set of screen parts; a new page takes the old one out. "there's not a million different UI things sitting everywhere" (Dec 23, line 54)
- No wrapped or cut-off words, and text sized to its screen. "Though I don't want text wrapping." (Dec 21, line 147)
- An official's calendar holds several things a day, and a day opens to show them. "the mayor will do more than one thing every day" (Dec 21, line 147)
- A decision reaches the player in a conversation or on the office's screen of things to do, with who and what it is about. A note at the side may tell, never ask. "I don't like stuff just popping up on the side." (Dec 22, line 98)
- Every screen takes the look of the campaign pages. "This is the best my game has ever looked." (Dec 23, line 56) The CTO draws each one, and the owner sees the drawing before it is built. "I would like every other screen redesigned by Opus." (Dec 22, line 102)
- All of them get done. "The text is only good if I can get around the game to get to it." (Dec 28, line 14)
- A thing is named what it's called, and "Me" is never a heading. "that's very unclear. It would say like results of last election or something." (Dec 28, line 15)
- Metrics, Elections, Parties, Issues, Travel and writing a bill are approved as drawn on Dec 28, with the labels Eligibility and Last election results. "metrics is approved" (Dec 28, line 17)
- The calendar is a week in rows, and an event shows everybody in it, each a click from their profile. "Why not everybody else's who's relevant?" (Dec 22, line 109)
- Routine meetings with department heads are out of the game until there is something to do in one. "Don't put them in until there's something actually to do." (Dec 22, line 112)

## Laws and offices

- Making laws and running an office come right after the start of the game, at all six offices, and a bill plays as a story. "Get those working. Legislating work a story." (Dec 23, line 63)
- Every law does something real to people, beyond money. "the priority is to make the laws do something real" (Sept 27, line 1678)
- County government is in the world too. "we need county level stuff too. this has to get done. this is essential." (Oct 6, line 1801)
- The player runs only for these six offices. "The player only runs for city council, state legislator, mayor, governor, Congress, and president." (Oct 29, line 2467)
- Every law can be reversed by the body with the power. "these should all be able to be reversed" (Nov 7, line 2119)
- A lower level never overrules a higher one. "a law at a lower level of government cannot overrule a higher level" (Nov 5, line 2170)
- The game stops for the player's own votes and desk (he picked this option). "Stop me at every vote" (Nov 14, line 745)
- Every effect can be triggered and seen in dev mode. "triggered using the game code and advanced in order to see the effect" (Nov 14, line 807)
- The player's only crime is corruption. "Only corruption for the player." (Nov 10, line 980)

## Elections

- The player campaigns from day one and files in the real window. "Run now, file on the date." (Nov 17, line 641)
- Winning takes a real campaign. "it's raising money and stuff like that that needs to be decided" (Oct 29, line 2468)
- There are many ways to announce, all in the world. "There needs to be a bunch of different ways." (Nov 17, line 627)
- Others run for their own reasons. "They just have to want to run. For whatever reason." (Nov 8, line 1076)
- No filing fee. "Remove the filing fee for now." (Nov 15, line 881)
- Signatures are earned in talk; screens and lines never count them. "It should literally just be dialogue." (Nov 14, line 835)
- A close race recounts by its state's rule. "Recount by own states rules." (Nov 10, line 978)

## Numbers

- No roll or fixed chance decides what a person or body does. "Not roll fewer dice, roll no dice." (Sept 29, line 1809)
- The world makes every figure. "No real figures in my game. Every number comes from the world's own simulation, run from 1925." (Dec 7, line 174)
- No fallbacks. "There should be no fallbacks in my game. It should work. I want every single fallback removed." (Dec 21, line 162)
- What is taken out never comes back, and no copy is kept. "if something's taken out, take it out forever." (Dec 28, line 7)
- Town, state and country are already running on day one. "The town must be in motion on day one." (Nov 14, line 787)
- Real-life mechanics are simulated in the background. "Look it up and make it in the game. Don't hardcode it." (Oct 24, line 2797)
- Everyone's life is simulated; detail is filled in when you meet them. "EVERY. LIFE. IS. SIMULATED." (Nov 1, line 2365)
- Little is tracked daily; old records fold into summaries. "not everything is tracked every day, and that summaries are automatic" (Nov 10, line 971)
- A whole country's year stays fast for centuries. "I want simulations to be able to go hundreds of years" (Oct 29, line 2427)

## Art

- People are busts for early access. "right now for early access, it's just we have to do the busts" (Nov 10, line 972)
- Rooms are painted without people. "Remove all the people." (Nov 10, line 972)
- Swap whole pictures; never tint one. "You're literally just changing from one image to another." (Nov 5, line 2177)
- Every place looks lived in, not spotless and not like a photograph. New place pictures wait for a sample the owner likes. "These are a little too realistic and too clean, not lived in enough." (Dec 28, line 21)
- Never ask about licenses. "Nothing I use is license... No questions" (Oct 27, line 2714)

## How we work

- The team decides together when a choice changes more than one person's part, by its own vote. "I'm giving your team as a collective has full authority. You guys can even decide how you want to vote." (Dec 23, line 74)
- The CTO runs the work and merges. "im giving you full ownership" (Dec 21, line 157)
- Bring the owner a reason when a ruling looks wrong; it holds until the owner answers. "To challenge my rulings, especially if it's based on a different ruling or something else, etc." (Dec 23, line 84)
- The start of the game comes first: the opening speech, campaigning, the vote and being sworn in. "I haven't been able to play any of it." (Dec 23, line 51)
- Nothing merges until typecheck, the golden path and the tests for what changed pass. "make PRs pass typecheck and the golden path before merging" (Dec 7, line 178)
- Our own cloud sessions run those checks. "so we don't have to rely on GitHub and only checking the things that change" (Dec 28, line 24)
- Cutting unused code needs no yes; a big content change does. "Removing code that's not relevant or will make things easier, that doesn't need me. It's if there's a drastic content change in a way that I've never approved." (Dec 23, line 82)
- A session with a question asks the Fable advisor first. "it can get things right the first time and it costs me absolutely no usage" (Dec 21, line 146)
- Never say something works when it does not. "everything you're saying that isn't working, you've told me has been working." (Oct 12, line 2019)
- Test in places drawn at random. "be random with it. It's important to test this in different kinds of localities." (Sept 28, line 2015)
- Old saves may be broken or deleted. "My saves do not matter one bit." (Dec 21, line 158)

## Open

These wait for the owner. Nobody settles one, or builds as if it were settled.

- **Real tables: before or after the game is playable?** Nov 7 (line 2118): "I really just want to make the game playable". Dec 7 (line 174): "No real figures in my game."
- **May a small town's unresearched rule be worked out from similar towns?** Sept 28 (line 1753): "Nothing's unknown just use deviations of the averages", with the similar-towns method recorded on Oct 2 without a quote. Dec 21 (line 162): "I want every single fallback removed."
- **One town and county life first, or every level at once?** Oct 27 (line 2732): "It's legislative stuff at every level of government at different states." The CTO asked on Dec 21. Dec 23 (line 64): "mayor, governor, state legislator, city legislator, Congress, president." The CTO reads that as all six offices, starting with one bill on a council and at a mayor's desk.

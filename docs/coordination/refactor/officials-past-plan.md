# Officials' past: can they get the one everybody in town gets?

Dec 22, 2026. A plan. No code comes with it.

**Yes, mostly, and most of it is already built.** The same engines already write a whole past for any official, the first time their card opens. What's missing is a home town, a family, a working life and the years they held office. The next sections say what each needs.

Three things need fixing first:

1. An official's job doesn't say when they took office, so the past can put them in prison while they serve. In one world the Vice President was in prison from March 2022 to March 2024, and in office from January 2021.
2. Their record names a state and never a town.
3. A reader that asks for certain kinds of record ("schools", "work") gets nothing, because only a read of the whole life writes the past.

Everything below was read from running worlds on main at `9e0475ff21` or the commits just before it, opened on January 20, 2025 at places drawn from all 56. The places and seeds are at the end.

## 1. What an official has today

World 1 is Cruz Bay, U.S. Virgin Islands. World 2 is Port Washington, Ohio.

**The day the game opens**

|                                      | President                                        | Senator                          | Governor                                           |
| ------------------------------------ | ------------------------------------------------ | -------------------------------- | -------------------------------------------------- |
| World 1                              | Renee Boyd, New Hampshire, born Nov 18, 1966     | Pennsylvania, born June 23, 1972 | Cindy Fisher, the player's own, born Feb 3, 1971   |
| World 2                              | Jason Giles, West Virginia, born June 18, 1971   | Oregon, born May 4, 1945         | Gregory Petty, the player's own, born Dec 14, 1956 |
| Party, traits, looks                 | yes                                              | yes                              | yes                                                |
| Where they live                      | the state only                                   | the state only                   | the state only                                     |
| Native-born or not                   | yes                                              | yes                              | yes                                                |
| Office before this one               | world 1: Vice President, no dates. World 2: none | no                               | no                                                 |
| Election and campaign stops          | yes                                              | no                               | no                                                 |
| Took this office                     | yes                                              | yes                              | yes                                                |
| Bought a home, moved                 | yes, "from New Hampshire to New Hampshire"       | yes, the same way                | yes, the same way                                  |
| Home town                            | no                                               | no                               | no                                                 |
| Parents, brothers, sisters, children | no                                               | no                               | no                                                 |
| School, work, service, marriage      | no                                               | no                               | no                                                 |

**After their card is opened**, with nothing else changed:

|                         | President                                                    | Senator                                           | Governor                                                     |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------ |
| School                  | world 1: two years of college. World 2: finished high school | both: two years of college                        | both: two years of college                                   |
| Marriage that ended     | world 1: widowed in 2022, spouse named                       | world 1: parted in 2022. World 2: widowed in 2015 | both: parted in 2019                                         |
| Hospital stays, arrests | none                                                         | both: one hospital stay                           | world 1: an arrest in 2001. World 2: a hospital stay in 2019 |
| Work before office      | **none**                                                     | **none**                                          | **none**                                                     |
| Name of a school        | **none**                                                     | **none**                                          | **none**                                                     |

**Another state's governor** isn't in the world at all until somebody asks. Then they are built in about 4 ms, with their schooling and nothing else of their past (Brenda Yates of Maine in world 1, Susan Tyson of Massachusetts in world 2). Opening their card writes the rest.

**All of Congress, the President and the Vice President** (542 or 543 people in each world): every one got a school record. None got a working life, a relative, a town or a school's name.

### Why two readers see different things

`fillInPerson` and `promoteOutsideOfficial` do different jobs.

|                          | Somebody in town (`fillInPerson`)       | An official elsewhere (`promoteOutsideOfficial`)       |
| ------------------------ | --------------------------------------- | ------------------------------------------------------ |
| Who arrives              | the whole household, with jobs and ties | one person, in a household of one                      |
| Their past               | every engine's past, that moment        | schooling only                                         |
| When the rest is written | already done                            | when somebody reads their whole life (`openWholePast`) |

The President, the Vice President, Congress and the player's own governor don't go through either one. They are full people from the first day, with no past until it's asked for.

Reading by kind never opens anyone, by design. For the President of Linden, Arizona, a read of the school, work and service records gave **nothing**. A read of the whole life gave 12 records. The same read by kind then gave the end of high school.

## 2. Which engines can run for them as they are

| Past                      | Runs today?                                      | What stops it                                                                                                                                  |
| ------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| School (`past-school`)    | Yes                                              | It has no town, so it can't say where, and no school is named.                                                                                 |
| Marriage, health          | Yes                                              | Nothing.                                                                                                                                       |
| Service (`past-military`) | Yes, for 32 to 53 people in the worlds I counted | It doesn't know when they were in office. One or two in most worlds are in uniform after they took office.                                     |
| Crime and prison          | Yes                                              | The same: it doesn't know when they took office (section 4).                                                                                   |
| Moves (`past-moves`)      | Runs, says nothing useful                        | Their address is a state, so every move is from the state to the same state.                                                                   |
| Work (`past-work`)        | No                                               | It turns away anyone with a seat, on purpose, and leaves their career to the offices' records. Those only hold earlier terms in the same seat. |
| Family                    | No                                               | Not a past engine. Relatives are made for the town's households when the game opens (`opening-kin`), and officials aren't in them.             |

**Growing up somewhere the world doesn't keep in full** has an answer already. `townWithin` (`src/core2/places-elsewhere.ts`) picks a town in a state for a person, weighted by this world's own population, and always the same one. It is used today for the parents of people in town. It doesn't recognize a state written the way officials' records write it (`US-KY`).

**What I tried and took out again** (nothing is committed):

- **A home town through `townWithin`.** The school years then had one: Junction City, Kentucky for one President and Downey, California for another. Later moves still said state to state.
- **Letting work run.** The result was bad. A President got 20 jobs in a row, none with an employer's name, at the same pay from 1978 to 2009. A senator's ran straight through her time in office. Work isn't a matter of taking out the line that skips them.

## 3. What it costs

Added to a new game, if the past were written on the first day:

| Who                                                 |        Added | A new game takes |
| --------------------------------------------------- | -----------: | ---------------: |
| The President alone                                 |  20 to 63 ms |       15 to 33 s |
| The President, the Vice President and both senators | 35 to 108 ms |         the same |

That is six worlds, with today's engines. The President was always first, so that figure includes the engines' own warm-up. A second read costs 1 ms or less.

**With a home town**, two worlds: 167 and 260 ms for the President alone, 285 and 547 ms for all four. The second of those was a slow run, with an 88 s opening. The time goes into going through all the towns of a state. For all of Congress, it turned 1.3 to 4 seconds into 25 and 47. Keeping each state's list once would bring that down, and has to be part of that work.

**My advice is to add nothing to a new game.** The past is written when somebody first needs it, once, as it is for everyone else.

## 4. What stops it contradicting the record

| Fact                  | Does it hold today?                                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Age                   | Yes. Every past engine counts from the one birth date. I checked everyone in Congress and the top two against the lowest age for their office in eight worlds. Nobody took office too young.                       |
| Home state            | Yes. Everything is written in the state on their record.                                                                                                                                                           |
| When they took office | **No.** Prison fell inside a term in five of eight worlds, for one or two people each time.                                                                                                                        |
| Earlier office        | **Can't be checked.** The President's says only "Governor" and a state. In two worlds that was West Virginia and Kansas, and neither state's record has the President among its governors. It has no dates either. |

**Why prison gets in.** The rule that would stop it exists: a prison term isn't written if the job held on opening day began before the release (`prisonTermOf`, `src/core2/past-work.ts`). For an official, that job has no date of its own, so the rule reads the day the game opened. I gave it the day they took office, in two worlds, and tried again: officials in prison while serving went from 1 to 0 and from 2 to 0.

Opening that Vice President's card writes this record, so it is there for the card to show. I read the record, not the screen.

**Two more things for whoever builds this:**

- The service engine needs the same date. My test didn't change it.
- The President's earlier office is drawn from a count of which offices real Presidents held (`priorOffice` in `src/core2/data/officials/officials.json`). That is a real figure steering the world, which the rules don't allow. The world's own past elections should say who held what.

## 5. What I recommend

**Yes: one past for everyone, by the same engines, written the first time somebody needs it.** Build it in this order, each its own small pull request.

1. **The smallest first pull request: an official's job says the day they took office.** The prison rule then works, and the service rule reads the same day. Its test draws a world, opens every member of Congress, the President and the Vice President, and fails if anyone is in prison or in uniform during their term. On main today it fails in five of the eight worlds I drew.
2. **A home town.** It is picked once and kept as their birthplace record. School and moves read it. Each state's list of towns is worked out once.
3. **Whoever needs a life asks for the whole life.** The opening speech, and any other reader, reads it in that one way. After steps 1 and 2 it can say where a President grew up, how far they went in school, whether they served and whether they lost a spouse.
4. **Earlier offices with dates**, from the world's own past elections, in the offices' records. This takes the count of real Presidents out.
5. **Parents**, made by the same rules as a townsperson's.
6. **Work before office**, last, and only once an employer can be named.

**No fallback.** A fact that can't be made isn't there, and whoever asks is told so. The speech then leaves that line out. No real person's life and no real figure goes in.

Steps 1, 2, 4, 5 and 6 are in the officials and past engines. Step 3 is in the story system. None of those files are mine, so the CTO says who builds each.

## One thing to settle

OWNER DECISIONS NEEDED: does work before office (step 6) come back?

- On Nov 10 a stand-in for past working lives was closed as "too in depth". Its list of things dropped included officials' careers (`SG-HIST-past-work-day-one-town`, `src/core2/data/stopgaps/hist.json`).
- His words that day were a general rule: work counts where the player sees or feels it. They don't mention officials.
- A President's speech and card are places a player would see it.
- Steps 1 to 5 don't wait for the answer.

Read: OWNER-DECISIONS (Dec 22, 2026), DECISION-REGISTER; searched: past-officials, too in depth, whole life, looked up, named person.

## How this was read

A script built each world the way the game does, read each person's record, opened their past the way their card does, and read it again. It isn't in the repository. To check one, open the world at its seed and place, then open the President's card.

| Place                               | Seed                                                               | Used for                                                               |
| ----------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Cruz Bay, U.S. Virgin Islands       | `89e4e62a03737d7fdbe7b0c6179b918057c8bd03c7a8ec416964af75af6b20e2` | world 1, cost                                                          |
| Port Washington, Ohio               | `0f02187e2d645e2c95f414cef0d2a8072342583a336221522a61d0e10a69d82a` | world 2, cost                                                          |
| Hartsville, Indiana                 | `2f93eb4912b4750cedf00f433ff07dc2462b7b973c38b89b006925a6f65b52f7` | cost, terms                                                            |
| Brasher Falls, New York             | `207188e50f12c75a397785fcd8744d3936c1ceab0c7dbd8e2c9551bb5d6d1237` | cost, terms, the Vice President, West Virginia, the taking-office test |
| Kagman IV, Northern Mariana Islands | `810e4d73739798f8ef0f0a20ad2e0cb8f4869c2eee6f8fd382fa764336001dba` | cost                                                                   |
| Chalan Pago-Ordot, Guam             | `41da8984624c387d836e1130182db905e934c808e670eb8ca84ef77f1ec83435` | cost                                                                   |
| Linden, Arizona                     | `77a7314cebd930b003a5039d92cbe4916f0d6a025fee2cca6f17308a898ddcec` | reading by kind, terms                                                 |
| De Smet, South Dakota               | `a63a9c4d68ef5665c021d5f57f76085f96fa0c38ff896287760c650d7e2c4a7d` | terms, the taking-office test                                          |
| Goose Creek, Kentucky               | `c0d1d82b6b9e58c5c554deacb472b0b6daf9ecca27d2e22ddc011e8cc7882ac0` | terms                                                                  |
| Cayuga, North Dakota                | `25f53997ef20df617355e7fd651ed8b792139b1f5a1370cce4cd707ed6cac91d` | terms                                                                  |
| Dexter, Oregon                      | `b47f46d061d41c0f41f9e1b0e8c884e605479f919d48b4071f8c9203d66e00d8` | terms                                                                  |
| Perryton, Texas                     | `647d92f711d9653292f32ed22daf8b12073582b9d1c639810156e0a941998357` | terms, Kansas                                                          |
| Manning, Iowa                       | `0bdacc66a1c751831b85f496f04168b78e458c2230c74a446194dad8ac49526f` | the work trial                                                         |
| Blacksburg, South Carolina          | `efe656d42e48f56c0b5fa63cac700664013f3f133103cfdb3982c9d29b75b131` | the home town trial (slow run)                                         |
| Greenville, Rhode Island            | `65d2f0b3387e61d853aa9edf5dd6cacb85b6383709fe3e705f1dea41f82592cc` | the home town trial                                                    |

Some earlier runs stopped on mistakes in the script itself and gave nothing. One, at Candlewood Shores, Connecticut, had already drawn its place.

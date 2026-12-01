---
id: people-moved-in-children-order
impact: patch
section: Fixed
title: A relative's move into the county names the children who came with them the same way whichever card is opened first.
---

When two parents who live elsewhere share a young child, the move record of the one whose card was opened first no longer depends on whether the other's was opened: both read the other's arrival from the same rule, and the child comes with the parent who arrived first (ties by id). Before, the first card opened named no children and the second named them, so one world wrote two different histories.

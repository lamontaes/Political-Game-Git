---
id: births-web-test-reads-the-row-a-review-reads
impact: patch
section: Fixed
title: The births-and-unemployment check reads plans, pushes and month rows as the game keeps them
---

The check that a shift in unemployment moves full couples' plans now skips unplanned-pregnancy rows, carries its shift in the month's push so it is not laid twice, and leaves out couples whose home the outcome web keeps no row for.

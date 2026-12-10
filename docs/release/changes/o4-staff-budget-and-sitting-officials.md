---
id: o4-staff-budget-and-sitting-officials
impact: patch
section: Fixed
title: Small-town council members with no staff budget are no longer offered aides, and sitting officials are excluded from staff candidates
---

`staffCandidates` now checks whether the official's government has a budget line that can pay an aide (the same pay cap `staffReview` and `hireStaff` already read) and excludes sitting officeholders from the candidate pool.

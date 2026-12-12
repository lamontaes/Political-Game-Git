---
id: coverage-lapse-and-return-each-month
impact: patch
section: Fixed
title: Employer health plans that lapse for an unpaid premium stay lapsed instead of flipping back on next month
---

When an employer health plan ends because its monthly premium could not be paid in full, the policy row records `endedReason: "unpaid"` and the policyholder stays out of the plan for the rest of the plan year unless they start a new job, instead of being re-enrolled at the very next monthly review.

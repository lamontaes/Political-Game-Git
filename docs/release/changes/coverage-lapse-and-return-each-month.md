---
id: coverage-lapse-and-return-each-month
impact: patch
section: Fixed
title: Health coverage that lapses for an unpaid premium stays lapsed until open enrollment or a new job.
---

Previously, a counted or full household whose employer health coverage ended for an unpaid premium was immediately re-enrolled at the next monthly review because only open coverage rows were checked for unpaid premiums. Closed coverage rows now record why they ended, and a policyholder whose plan lapsed for non-payment stays lapsed for the rest of the plan year unless they start a new job or the next plan year opens on January 1.

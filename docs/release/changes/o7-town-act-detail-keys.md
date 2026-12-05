---
id: o7-town-act-detail-keys
impact: patch
section: Fixed
title: Town office acts store short detail keys instead of raw strings or JSON
---

Town office-day acts (pre-start acts, meeting attendance, bill signings, vetoes, and line-item vetoes) now store short keys from `TOWN_ACT_DETAILS` instead of free English strings or JSON arrays, matching the state office-day act keys so Screens can word them consistently.

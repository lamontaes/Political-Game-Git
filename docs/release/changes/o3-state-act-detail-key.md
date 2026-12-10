---
id: o3-state-act-detail-key
impact: patch
section: Fixed
title: State office-day acts keep short engine keys instead of raw JSON
---

State office-day acts now store a short engine key (such as `attend:yes` or `office-hours:yes`) instead of raw JSON in `acts.detail`; full choice and reason records remain in `core2-office-day-state-v1.results`.

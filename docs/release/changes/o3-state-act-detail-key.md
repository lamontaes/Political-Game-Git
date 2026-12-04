---
id: o3-state-act-detail-key
impact: patch
---

State office-day acts now store a short engine key (such as `attend:yes` or `office-hours:yes`) instead of raw JSON in `acts.detail`; full choice and reason records remain in `core2-office-day-state-v1.results`.

---
name: Keyboard navigation focus
description: Focus behavior to preserve when changing passage navigation and modal interactions.
---

Treat explicitly selected passages as keyboard focus destinations, not just scroll destinations. Ordinary modal dismissal should return focus without scrolling; following a reference should instead finish with focus at the loaded verse. Do not move focus on the initial reader load.

**Why:** Returning only to the old word after following a reference leaves keyboard users navigating the old reading position, and restoring focus with default scrolling can undo the reference scroll.

**How to apply:** Keep focus transfer coordinated with passage readiness and scrolling, including cross-book loading and repeated selection of the same reference. Verify Escape dismissal separately from reference navigation.

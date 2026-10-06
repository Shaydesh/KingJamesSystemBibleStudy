---
name: Passage navigation history
description: Why URL changes track explicit passage selections rather than the reader's ongoing scroll position.
---

Keep browser history tied to explicit passage selections, not every verse that enters the viewport while reading.

**Why:** Back and forward should revisit deliberate destinations. Updating the selected passage during ordinary scrolling would create noisy history and could retrigger the reference-scroll behavior.

**How to apply:** If adding reading-progress tracking, keep it separate from passage navigation. A repeated selection of an identical reference still represents a new scroll/focus request, but does not need another identical history entry.

While the reader is mounted, explicit passage scrolling must own browser history restoration.

**Why:** A real browser test restored the Genesis 1:1 URL on Back but left the viewport near verse 14. Native pixel-position restoration can compete with the reader's passage scroll even when URL/context unit tests pass.

**How to apply:** Use manual history scroll restoration for the reader, restore the previous browser setting when leaving it, and verify Back/Forward in a real browser when changing this behavior.

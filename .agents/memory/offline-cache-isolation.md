---
name: Offline cache isolation
description: Why preview and production offline behavior must be separate, and storage must remain optional.
---

Saving Bible books for offline use is an explicit, per-book choice on the reader screen. Do not download all books at first load or silently save newly read books. Continue automatically caching the app shell, scripts, styles, and fonts, and preserve existing offline books and bookmarks.

**Why:** The user chose this strategy to reduce first-visit downloads and improve startup on slower connections.

**How to apply:** Treat reading-session reuse and persistent offline saving as separate features. Only label a book available offline after checking its stored copy and reader support; give unsaved offline books a reconnect explanation.

Keep the app's offline service worker out of development preview. Remove only this app's worker and disposable caches when recovering preview; preserve bookmarks, other storage, and unrelated workers.

**Why:** Vite's generated dependency URLs can become invalid after updates. Preview was observed failing with 504 “Outdated Optimize Dep,” and internal skill-template tsconfig changes caused repeated reloads. Caching development modules adds another stale source of code.

**How to apply:** Retain offline support for production builds, bypass development modules, and exclude workspace-internal templates from development watchers.

Never let offline cache access turn a successful network response into a failed book load.

**Why:** A controlled reproduction showed that a cache-storage exception discarded an HTTP 200 Esther download. This was a confirmed failure path, not proof of the cause of the user's historical screenshot.

**How to apply:** Treat cache reads/writes as best-effort, keep network and storage error handling separate, and test denied storage as well as offline fallback. First worker installation must not reload and interrupt initial downloads; later updates still need their normal update behavior.

A first visit must prepare the reader shell and all compiled dependencies explicitly, not just book JSON.

**Why:** The initial document and assets load before service-worker control. Removing the first-install reload exposed an offline failure even after all books downloaded, because there was no cached reader to display them.

**How to apply:** Test installation from empty caches with no subsequent online navigation, then open a passage and its assets offline. Keep first-install preparation nonfatal, and publish a cached shell only once its dependencies are saved.

Offline verification must disable the service worker's network as well as the page's network. Public hashed assets must not miss their cached copies solely because the host adds `Vary: Origin`.

**Why:** A browser check that only disabled the page's network falsely appeared to pass; the worker could still fetch online. With both offline, module and stylesheet requests missed precached files because their Origin headers differed from installation-time fetches.

**How to apply:** Check true offline navigation and asset requests. Ignore Vary only for same-origin public immutable assets, not dynamic responses or arbitrary cross-origin resources.

Keep same-book chapter reuse separate from persistent offline caching and shared in-flight requests.

**Why:** Chapter navigation only needs the current successful download. A shared promise cache would couple cancellation across reader instances, while retaining many parsed books would expand mobile memory use without helping this case.

**How to apply:** Keep this optimization reader-local and bounded to the active book. Preserve explicit Retry as a fresh attempt, and require a separate justification before introducing cross-book or shared-request caching.

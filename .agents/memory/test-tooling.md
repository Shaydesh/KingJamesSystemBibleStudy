---
name: Test tooling constraints
description: Environment constraints behind the lightweight DOM regression-test setup.
---

Prefer the existing Node test runner for focused hook regressions rather than introducing Vitest solely for those tests.

**Why:** In this environment, the Vitest 3 installation was blocked by the package firewall on a transitive dependency; the latest Vitest installation also hit an npm peer-resolution failure. Node’s runner with jsdom avoided both without changing the app’s toolchain.

**How to apply:** Keep tests runnable on the project's Node 20 toolchain. jsdom 26 worked; jsdom 30 required a newer Node release. Recheck runtime compatibility before upgrading test dependencies.

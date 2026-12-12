# QA evidence

Screenshots are captured with `scripts/qa-screenshots.mjs` (Playwright Core + installed Chrome) against a
running local server:

```powershell
pnpm dev
# in another shell
pnpm qa:screens
```

Output: `docs/qa/mobile-*.png` (390×844) and `docs/qa/desktop-*.png` (1440×1000).

The script logs in with the seeded PIN `2468`, visits every route, waits for network idle, and captures a
full-page screenshot. It is evidence, not a substitute for the checklist in `docs/design-qa.md`.

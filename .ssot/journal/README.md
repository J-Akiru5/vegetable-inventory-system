# Agent journals

Each agent appends to its own file in this directory **on its feature branch**, then commits it with its work.

Format:

```md
## 2026-12-12 14:05 — database

- Task: VIS-002
- Branch: feat/database
- Commits: abc1234
- Done: ...
- Checks: pnpm typecheck; pnpm test
- Next: ...
- Blockers: ...
```

The orchestrator merges these files into `ssot` during integration. Do not edit another agent's journal.

# Templates

Three patterns keep backend and frontend work consistent. Copy, rename, then replace the placeholder
types and queries. They are documentation, not compiled code.

| Template            | Use                                                              |
| ------------------- | ---------------------------------------------------------------- |
| `frontend-page.tsx` | Client page with fetch, loading, error and empty states          |
| `api-route.ts`      | Session guard, zod validation, AppError mapping, `force-dynamic` |
| `repository.ts`     | Parameterised SQL, row mapping, AppError, integer money/quantity |

Rules:

- No float arithmetic. Convert at the edge only.
- Every protected route calls `requireSession`.
- Every DB route is `export const dynamic = "force-dynamic"`.
- Every empty table gets a real empty state, not a blank panel.
- Every list row has a stable key and a 44px touch target on mobile.

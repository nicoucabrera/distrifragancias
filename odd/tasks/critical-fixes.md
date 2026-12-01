# Critical Fixes — distrifragancias

Branch: `fix/critical-issues`
Delivery: sequential work-unit commits, one per critical issue (C1–C5).
Test runner: `pnpm test` (vitest) + `node node_modules/typescript/bin/tsc --noEmit`.

## Specs

### S1 — Admin login must not write to the catalog
The admin login flow MUST NOT insert any row into the `PERFUMES` table.
Current broken behavior: `lib/admin-context.tsx` verifies the password by
POSTing a product with `marca: '__test__'` to `/api/perfumes`, which inserts
it on first login. Replace with a dedicated auth endpoint that only validates
credentials and issues a session. After the fix, logging in must leave the
catalog unchanged (no `__test__` row ever created).

### S2 — Bulk price update requires confirmation and cannot be triggered by a malformed value
The bulk price update MUST require explicit confirmation showing a preview of
the effect, MUST reject values that look like thousands separators
(`parseUsdt('1.550')` currently returns `1.55`), and the server MUST apply the
update inside a transaction. A single mistyped rate must not be able to
silently rewrite the whole catalog.

### S3 — Saved quotes (client PII) require authentication
`GET /api/saved-quotes` MUST NOT return client names, phones, or items to
unauthenticated callers. Anonymous requests get `401`.

### S4 — Discount delete validates before touching the database
`DELETE` in `app/api/discounted-products/route.ts` MUST validate the request
body (must be an array) BEFORE executing any `DELETE`/`INSERT`, and MUST run
delete + inserts inside a single transaction. A malformed body must result in
`400` with zero database changes.

### S5 — Admin credential never stored in the browser
The admin password MUST NOT be persisted in `localStorage`/`sessionStorage`.
Login sends the password once to a server endpoint that verifies it in
constant time and sets an `HttpOnly`, `SameSite=Strict` cookie. Middleware
authorizes writes from the cookie. `lib/auth-client.ts` stops storing the raw
credential.

## Tasks

| ID | Spec | Route | Status | Commit |
|----|------|-------|--------|--------|
| T1 | S1+S5 (shared auth endpoint) | inline | done | `0cca113` |
| T2 | S2 | inline | done | `fa2119e` |
| T3 | S3 | inline | done | `602b15c` |
| T4 | S4 | inline | done | `881aba4` |
| T5 | S5 client-side cleanup + regression tests | inline | done | (evidence below) |

Route note: sub-agent delegation is permission-denied in this session
(`permission.rejected: subagent`), so all units run inline. An independent
fresh-context verifier could not be launched for the same reason; the
closest available audit (typecheck + tests + production build + leftover
greps) ran instead and is recorded below.

Risk line (final): `Risk: item 3 (saved-quotes GET now 401s anonymous
callers — approved contract change) and item 6 (API route changes have no
automated test coverage)`.

## Log

- L1 (user, verbatim): "Perform a complete read-only audit/analysis of the project... At the end, wait for user approval before starting implementation."
- L2 (user, verbatim): "Arrancar por las críticas (Recomendado)" — approval to implement C1–C5 first.
- L3 (user, verbatim): "Cookie HttpOnly del servidor (Recomendado)" — C5 scope = server-issued HttpOnly session cookie.
- L4: Branch `fix/critical-issues` created from `master`. Engram mirror PENDING: project ambiguous (`distrifragancias` vs `distrifragancias-master`), user must pick one.
- L5 (T1): RED `lib/session.test.ts` (module missing) → GREEN `lib/session.ts` (HMAC-SHA256 session tokens, constant-time password compare) → `/api/auth/{login,logout,session}` routes → middleware accepts cookie (Basic kept for curl) → `auth-client.ts` no longer stores the password → `admin-context.tsx` login posts only credentials (no `__test__` product). Tests 40/40, `tsc` exit 0.
- L6 (T2): RED `parseExchangeRate`/`validateExchangeRate` tests → GREEN es-AR grouping parser (`1.550` = 1550, not 1.55) with bounds 10–100000. `PATCH /api/perfumes`: factor bounds + `dryRun` preview + single transaction + `price_update_log` audit row; dialog now two-step (review → explicit confirm with affected count); cotizacion-badge uses the same parser. Tests 51/51, `tsc` exit 0.
- L7 (T3): `GET /api/saved-quotes` requires admin session cookie (401 otherwise); cart context clears list on 401; panel shows login hint and disables "Guardar" for non-admins. Verified `SavedQuotesPanel` renders inside `AdminProvider` (`app/page.tsx:17`).
- L8 (T4): lottery `POST /api/discounted-products` validates JSON/array BEFORE any `DELETE` (400 on bad body) and runs delete+inserts in one transaction. Confirmed real client body is a plain array (`discount-section.tsx:141`). Tests + `tsc` exit 0.
- L9 (T5 evidence): `pnpm test` 51/51; `tsc --noEmit` exit 0; `pnpm build` exit 0 (all 9 routes incl. 3 new auth routes); grep confirms zero leftovers of `setAdminPassword`/`hasAdminAuth`/`__test__`/`btoa(`/`distrifragancias-admin-auth`; working tree clean apart from this doc.
- L10: `next build` warns `middleware` convention is deprecated in Next 16 (use `proxy`) — pre-existing, out of C1–C5 scope. Existing `__test__` rows (if any) in the remote DB were NOT touched: cleaning production data needs explicit user authorization.

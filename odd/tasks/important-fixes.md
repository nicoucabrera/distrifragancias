# Important Fixes — distrifragancias

Branch: `fix/critical-issues` (continues the critical block; name kept so the
tested branch stays recognizable).
Delivery: sequential work-unit commits, batched B1–B4.
Test runner: `pnpm test` (vitest) + `node node_modules/typescript/bin/tsc --noEmit`.

## Specs

### S1 — "Agregar al carrito" must add to the cart
`components/product-form-dialog.tsx`: with "save to DB" unchecked the dialog
currently closes without calling `addToCart`. The button labeled
"Agregar al carrito" MUST add the product to the cart (and still allow the
save-to-DB path when checked).

### S2 — Manual discount must appear without reload
`components/perfume-search.tsx` passes `onSaved={() => {}}` to
`ManualDiscountDialog`. After a successful save the product list MUST refresh
so the new discount is visible immediately.

### S3 — Quote text and cart must agree on TOTAL USDT
`lib/cart-context.tsx` `getTotalUSDT()` adds `retailPlus / rate`; the copied
quote from `generateQuoteText` does not. Both MUST produce the same USDT
total for the same cart state.

### S4 — Commission percentage derived, never hardcoded
`lib/price-utils.ts` (`=== 0.30 ? '30%' : '15%'`) and `components/cart.tsx`
hardcode the label. The displayed percentage MUST be computed from the active
commission rate so any rate renders truthfully.

### S5 — Errors must be visible to the user
`sonner` is installed but `<Toaster>` is never mounted: 23 `console.error`
sites fail silently. Mount the Toaster and surface failures of the main
actions (sorteo, PDF, guardar presupuesto, descuento manual) as toasts.

### S6 — Destructive actions require confirmation
Deleting a saved quote, "Cargar" overwriting the cart, "Vaciar" and
"Limpiar Todo" MUST ask for confirmation before running.

### S7 — Client form stays in sync with the cart
`components/client-form.tsx` duplicates `clientInfo` in local `useState`, so
loading a saved quote shows stale data. The form MUST derive from the cart
context.

### S8 — Catalog pagination must never trap the user
`components/perfume-search.tsx` renders pagination only when the page has
exactly 50 items and reports the page count as "N perfumes encontrados".
Controls MUST stay reachable at boundaries and the count MUST reflect the
server total.

### S9 — PDF export must cover the whole catalog
Client requests `limit=10000`, server clamps to 5000. The export MUST include
every product (paged fetch) or state the limit honestly.

### S10 — Products can be deleted
`/api/perfumes` exposes GET/POST/PATCH/PUT but no DELETE. Admins MUST be able
to delete a product (soft confirmation in UI, row removed on confirm).

### S11 — "Descuentos del Día" expire daily
Rows carry `created_at` but nothing expires. Lottery discounts MUST stop
showing after the day they were generated (filter by date on read; manual
discounts are exempt until explicitly cleared).

### S12 — Bulk id generation must not race
`POST /api/perfumes` computes `MAX(id)+1` instead of relying on
AUTO_INCREMENT. Insert MUST use the auto-generated key when the column
exists.

### S13 — API bodies validated with schema
All four route handlers parse untyped `any` bodies. Each mutating handler
MUST validate its payload shape before touching MySQL (zod is already a
dependency).

### S14 — Single source of truth for the schema
Schema DDL currently lives in `lib/db.ts`, `scripts/seed-perfumes-db.js` and
ad-hoc `SHOW COLUMNS`+`ALTER` calls. Migrations MUST converge on one
versioned mechanism (decision needed — see Log).

## Tasks

| ID | Spec | Batch | Route | Status | Commit |
|----|------|-------|-------|--------|--------|
| T1 | S1 | B1 | inline | done | `1ef1359` |
| T2 | S2 | B1 | inline | done | `3d1cd51` |
| T3 | S3 | B1 | inline | done | `117f260` |
| T4 | S4 | B1 | inline | done | `117f260` |
| T5 | S5 | B2 | inline | done | `0ce40af` |
| T6 | S6 | B2 | inline | done | `0ce40af` |
| T7 | S7 | B2 | inline | done | `4a44c37` |
| T8 | S8 | B3 | inline | done | `29c2907` |
| T9 | S9 | B3 | inline | done | `29c2907` |
| T10 | S10 | B3 | inline | done | `29c2907` |
| T11 | S11 | B4 | inline | done | `49e2372` |
| T12 | S12 | B4 | inline | done | `49e2372` |
| T13 | S13 | B4 | inline | done | `49e2372` |
| T14 | S14 | — | inline | done | `87fa505` |

Route note: sub-agent delegation is permission-denied in this session
(`permission.rejected: subagent`), so all units run inline.

## Log

- L1 (user, verbatim): "Arrancar por las críticas (Recomendado)" — critical block, completed in `odd/tasks/critical-fixes.md`.
- L2 (user, verbatim): "haz commit de estos cambios para probarlo y luego seguimos con las importantes" — critical block confirmed committed (5 commits, clean tree); important block authorized.
- L3: S14 (versioned migrations) is a structural decision with tradeoffs (hand-rolled SQL files vs drizzle/knex vs keep ensure*()); parked until the user picks a mechanism — do not implement unilaterally.
- L4 (B1): RED→GREEN on `formatPercent`/`retailPlusToUsdt`/quote parity tests (56/56, `tsc` 0). S2 correction found while implementing: the stale list is DiscountSection's, not perfume-search's — fixed via `lib/events.ts` window event instead of refetching products. S1: dialog now adds to cart in both paths (server id when persisted, synthetic `marca::nombre` otherwise — documented duplicate-entry edge when the same product is later added from the list with a numeric id).
- L5 (B2): Toaster mounted in `app/layout.tsx` (sonner was installed, never rendered). Toasts on manual discount, PDF, save/delete quote, lottery generate, quantity update, clear discounts. Confirmations on: clear cart, load quote over non-empty cart, delete quote, clear all discounts (Limpiar Todo). `deleteQuote` returns boolean so failures surface. S7: `client-form.tsx` now bound directly to cart context (duplicate local state removed). Tests 56/56, `tsc` 0.
- L6 (B3): `GET /api/perfumes` now returns `{ items, total }` — a contract change to an in-repo-only consumer set (perfume-search ×2, discount-section; all updated in the same commit). Pagination stays visible when `page > 0`, empty pages step back automatically, count shows the server total. PDF export pages with limit 5000 + offset. New `DELETE /api/perfumes` (id or `marca::nombre`, 404 on missing) with confirm + toast row button; middleware already covers non-GET writes. Tests 56/56, `tsc` 0.
- L7 (B4): `lib/schemas.ts` zod schemas wired into perfumes POST/PUT/PATCH, discounted-products POST/PATCH, saved-quotes POST, auth login. S12: insert without explicit id, use `insertId` (AUTO_INCREMENT confirmed in `lib/db.ts:63`). S11: read filter `is_manual = TRUE OR DATE(created_at) = CURDATE()` (DB session timezone — noted in code). Honest note: the 16 schema tests were written AFTER the implementation, so RED was not observed for S13 (deviation); S11/S12 are DB-dependent and have no test harness here.
- L8 (final verification): `pnpm test` 72/72, `tsc --noEmit` exit 0, `pnpm build` exit 0 (all 9 routes + proxy). Branch `fix/critical-issues` has 13 commits, tree clean apart from this doc before its commit.
- L9: T14 (versioned migrations) was unblocked by the user's message "haz lo que tu creas recomendable para lo que es el proyecto" — orchestrator picked hand-rolled versioned migrations over drizzle/knex (no new dependency for a project this size).
- L10 (T14): RED `lib/migrations.test.ts` (module missing) → GREEN `lib/migrations.ts` ordered registry + `schema_migrations` ledger + memoized `ensureSchema()` replacing the four `ensure*()` helpers. Deviation from the stated plan: SQL lives in the TS registry instead of `migrations/*.sql` files because serverless builds (Vercel-style, no config present but `@vercel/analytics` is used) do not bundle unreferenced files — same single-source guarantee, no runtime `fs`. Migration 5 also converts a non-AUTO_INCREMENT `id` to AUTO_INCREMENT (the old seed script created `id INT PRIMARY KEY`, which would break insert-without-id). Seed script no longer owns DDL. Tests 79/79, `tsc` 0, `pnpm build` 0.

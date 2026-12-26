# PR Summary: Merchant dashboard filtering, payout address, token revenue and at-risk mandates

Closes #284
Closes #285
Closes #286
Closes #287

## Summary

This PR implements four merchant-dashboard features. Each feature keeps the existing contract-first / backend-optional behaviour, handles loading, empty and error/unavailable states, and uses the existing theme tokens and accessible primitives.

## #284 — Filter subscribers by plan and status

- Added `src/lib/subscribers.ts` with `filterSubscribers` and `isActiveSubscriberStatus`.
  - Plan filter accepts a plan id or `"all"`.
  - Status filter accepts `"all"`, `"active"` (Active, Paused, PastDue) and `"cancelled"` (Cancelled, Completed, Ended, or any ended/unknown status).
  - Keeps the newest-first input order.
- Added Plan and Status selects to the merchant Subscribers panel.
  - Shows a live `Showing X of Y subscribers` count.
  - Shows an inline `Clear filters` button when a filter is active.
  - Shows a dedicated `No subscribers match these filters` empty state with `Reset filters`.
  - Select-all for bulk export and bulk end actions now apply to the filtered list.
  - Plan options include plans that only appear in mandate rows, labelled as `Plan #id`.
- Tests: `test/subscribers-filter.test.ts` and `test/merchant-features.test.tsx`.

## #285 — Payout address display with copy and explorer link

- Added `src/components/PayoutAddress.tsx`, which wraps the existing `AddressDisplay` so the full address can be copied and opened on the configured Stellar Expert explorer, and renders an explicit `Payout address unavailable` state when missing.
- Merchant dashboard: added a `Payout address` panel and a `Charges settle to` line on each plan card.
- Subscriber-facing pages: plan detail, subscribe cards and the public merchant catalogue (`/m`) now show the plan's payout address with copy and explorer link.
- Tests: `test/payout-address.test.tsx` and `test/merchant-features.test.tsx`.

## #286 — Revenue breakdown by token

- Added `src/lib/revenue-breakdown.ts` with `revenueByToken`.
  - Groups net revenue by settlement token from per-plan backend `total_collected` when available.
  - Falls back to estimating from mandate price × charges made and the mandate's frozen fee rate in contract-only mode, marking those rows as estimated.
  - Keeps zero-revenue tokens that still have a plan in the catalogue.
  - Hides partial gross/fee/charge columns when a token mixes backend totals and estimates.
  - Uses bigint throughout and computes each token's share of total net revenue.
- Added `src/components/RevenueByToken.tsx`.
  - Theme-aware bar list with an accessible summary label.
  - Real `<table>` fallback with token, charged, fee, net revenue and share columns.
  - Loading, unavailable, empty and populated states.
- Wired into the merchant dashboard as a `Revenue by token` panel.
- Tests: `test/revenue-breakdown.test.ts` and `test/revenue-by-token.test.tsx`.

## #287 — Highlight mandates with repeated failed charges

- Added `src/lib/charge-health.ts` with `failureStreak`, `mandateRisk` and `findAtRiskMandates`.
  - A mandate is at risk after 2 consecutive trailing failed attempts.
  - A later successful attempt clears the streak, so recovered mandates are not flagged.
- The merchant dashboard fetches charge attempts for open mandates when the backend serves `api.chargeAttempts`.
  - At-risk mandate cards get a danger border/background, an `At risk — N failed charges in a row` badge and the latest failure message.
  - A warning notice at the top of the Subscribers panel summarises how many mandates need follow-up.
  - When attempts cannot be loaded, the card stays neutral rather than claiming the mandate is healthy.
- Tests: `test/charge-health.test.ts` and `test/merchant-features.test.tsx`.

## Verification

- `npx tsc --noEmit` passes.
- Targeted vitest runs pass for all new tests and related merchant/subscriber/plan page suites:
  - new tests: `subscribers-filter`, `charge-health`, `revenue-breakdown`, `payout-address`, `revenue-by-token`, `merchant-features`
  - regression tests: `merchant-page`, `merchant-paging`, `merchant-discount`, `merchant-account`, `merchant-share`, `merchant-public-page`, `address-display`, subscribe filter/plan/search/compare/keyboard, trial pages.
- ESLint passes for the new components and pure libraries (existing unrelated warnings remain in route files).
# Merchant dashboard: plan exports, plan performance, onboarding empty state and duplicate plan

## Summary

Implements four merchant dashboard features in the Next.js app:

- **#276 — Export plans and active mandates to CSV**
  - Added RFC 4180 CSV builders and dated filenames in `src/lib/csv.ts`:
    - `buildPlansCsv` and `plansFilename` export plan id, name, token symbol/contract, decimal price, period, active status, trial length and open subscriber count.
    - `buildActiveMandatesCsv` and `activeMandatesFilename` reuse the existing subscriber export columns so bulk and selected exports stay consistent.
  - Added **Export plans** in the My plans panel and **Export active mandates** in the Subscribers panel.
  - Both buttons disable while loading, when empty, and on network mismatch; download failures surface an error notice (`role="alert"`).
  - Fixed `buildMonthlyRevenueCsv` to join rows with real newlines rather than a literal `\n`.

- **#277 — Per-plan performance table**
  - Added `src/lib/plan-performance.ts` with `buildPlanPerformance`, `churnedInWindow` and selectable windows (30 days, 90 days, 12 months).
  - Added `src/components/PlanPerformanceTable.tsx`, showing active subscribers, monthly-normalised committed MRR as bigint via `Money`, and churn count/rate per plan.
  - Paused mandates are excluded from active subscribers/MRR; terminal mandates are counted as churn when their last activity falls in the selected window.
  - Added a labelled, keyboard-focusable scroll region, semantic `table`/`caption`/`th scope` headers, empty/loading states, and an error notice when an active mandate's amount or period is unreadable.

- **#278 — Onboarding empty state for new merchants**
  - Added a prominent **Start accepting payments / Create your first plan** panel on the merchant dashboard when the merchant has no plans or mandates.
  - Its **Create a plan** link targets `#publish-plan` and focuses the plan name field so the merchant lands directly in the publish form.

- **#279 — Duplicate a plan as a starting point**
  - Added a **Duplicate** action to each plan card, pre-filling the create form with plan name, token, price, preset or custom billing period, and trial when supported.
  - Shows a live status notice identifying the source plan, scrolls/focuses the form, and clears the duplicate notice after publishing.

## Accessibility & i18n

- All new controls use semantic buttons/links, real table headers with `scope`, labelled regions and `aria-live`/status notices.
- New strings were added to the English, French and German catalogs; other locales fall back to English through the existing translation merge.
- Uses existing theme tokens and `Money`/bigint formatting throughout.

## Tests added / updated

- `test/csv.test.ts`: plan CSV headers/rows/escaping/filenames and active-mandate CSV/filename helpers.
- `test/plan-performance.test.ts`: subscriber/MRR/churn calculations, window filtering, bigint normalization and malformed mandate handling.
- `test/plan-performance-table.test.tsx`: loading, empty, unreadable-data error, accessible table structure and window changes.
- `test/merchant-page.test.tsx`: plan export and active-mandate export downloads, disabled/error states, performance table integration and window updates, onboarding link/focus behavior, and duplicate-plan prefilling (preset + custom period + publish).
- Updated existing plan-listing assertions to scope to the My plans panel now that plan names also appear in the performance table.

## Verification

- `npm test` — 181 test files, 1934 tests passing.
- `npx tsc --noEmit` — passing.
- `npm run lint` — 0 errors (existing warnings only).

Closes #276
Closes #277
Closes #278
Closes #279

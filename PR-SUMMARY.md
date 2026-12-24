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

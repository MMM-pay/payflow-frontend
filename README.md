<h1 align="center">Payflow — Frontend</h1>


<p align="center">
  <strong>Merchant dashboard and subscriber portal for the Payflow protocol on Stellar.</strong>
</p>

<p align="center">
  <a href="https://github.com/MMM-pay/payflow-frontend/actions/workflows/ci.yml">
    <img alt="CI" src="https://github.com/MMM-pay/payflow-frontend/actions/workflows/ci.yml/badge.svg"/>
  </a>
  <img alt="Next.js" src="https://img.shields.io/badge/next.js-15-black"/>
  <img alt="React" src="https://img.shields.io/badge/react-19-blue"/>
  <img alt="License" src="https://img.shields.io/badge/license-Apache--2.0-green"/>
</p>

> **Live demo:** https://mmm-pay.github.io/payflow-frontend/ ·
> **Docs:** https://mmm-pay.github.io/payflow-docs/

---

## Stellar Hacks: Full Orbit 2026 — start here

**Payflow adds pull payments to Stellar.** A Stellar payment is push-only: the
account holding the funds has to sign every transfer, so a subscription needs
either custody or a monthly signature. Payflow adds the missing primitive: a
**mandate**. The subscriber signs it once. It lets one merchant pull a fixed
amount, at most once per period, up to an optional cap, and the subscriber can
pause or cancel it at any time. Funds sit in a non-custodial vault that only
the subscriber can withdraw from. `charge` is permissionless, so any keeper can
settle a due mandate. Nobody can change the price, pull early or redirect the
money.

**Who it is for:** merchants who bill on a schedule (SaaS, memberships,
creator subscriptions, payroll-style payouts) and want stablecoin or XLM
billing without holding customer funds, and subscribers who want a
subscription they can see and revoke on-chain.

### How to run (about 2 minutes, no keys or wallet needed)

Requires Node 22+ and internet access to the public testnet.

```bash
git clone https://github.com/MMM-pay/payflow-frontend && cd payflow-frontend
npm ci
npm run demo          # the full on-chain lifecycle on testnet, about 90 s (add -- --fast to skip the wait)
cp .env.example .env.local   # already points at the deployed testnet contracts
npm run dev           # the app at http://localhost:3000
```

`npm run demo` ([scripts/demo.mjs](scripts/demo.mjs)) creates three fresh
Friendbot accounts and drives the **deployed** contracts. A merchant publishes
a plan, a subscriber deposits into the vault and signs a mandate capped at 3
charges, and an **unrelated keeper account** bills it. The demo shows the
contract refusing a charge before the period is up (`#6 NotDue`), waits one
period on the ledger clock and bills again. The subscriber then cancels, and a
charge after that is refused (`#5 MandateNotActive`). Last, the subscriber
withdraws the rest. The script checks that the merchant received exactly
`charges × (price − 1% fee)` and that the subscriber got the remainder back.
It prints every transaction hash with a stellar.expert link and writes them
to `demo-receipt.json`. It also prints a link that opens the new plan in the
live app.

To use the UI yourself, install [Freighter](https://freighter.app) and switch
it to Testnet. Fund the account at
`https://friendbot.stellar.org?addr=<your G… address>`, then go to
**Merchant → publish a plan**, **Subscribe**, and **My account → deposit /
pause / cancel**. For the indexed lists and counters, also run
[payflow-backend](https://github.com/MMM-pay/payflow-backend) (`npm ci && npm run setup && npm run dev`)
and set `NEXT_PUBLIC_API_URL=http://localhost:8080` in `.env.local` before `npm run dev`.

### On-chain evidence (Stellar testnet)

| Contract | ID |
|---|---|
| Plan registry | [`CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB`](https://stellar.expert/explorer/testnet/contract/CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB) |
| Vault | [`CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII`](https://stellar.expert/explorer/testnet/contract/CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII) |
| Subscription | [`CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM`](https://stellar.expert/explorer/testnet/contract/CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM) |
| Token (native XLM SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

One full `npm run demo` run (2026-12-28, plan #5, mandate #5):

| Step | Transaction |
|---|---|
| `create_plan` (merchant) | [`d080496f…3e0cb8`](https://stellar.expert/explorer/testnet/tx/d080496f07fc9c7ec8162f042ecca2b4d5077b6a5fb27f6e526e09af423e0cb8) |
| `vault.deposit` (subscriber) | [`fc779d2f…589992`](https://stellar.expert/explorer/testnet/tx/fc779d2fd69be438f55849b5ea0879f66d453befa0bbae6df553a03d5c589992) |
| `subscribe` (subscriber) | [`a15c5fdd…0af299`](https://stellar.expert/explorer/testnet/tx/a15c5fdd43cf1805b626e6cc80317cff99fca1244ceff2afab7d8cbffe0af299) |
| `charge` #1 (third-party keeper) | [`f0f9d839…a63252`](https://stellar.expert/explorer/testnet/tx/f0f9d8396707df5eb4f4595c0fb224e4d8a07db6fd92e470a61edad04fa63252) |
| `charge` #2, one period later | [`6721d2a9…802618`](https://stellar.expert/explorer/testnet/tx/6721d2a9a74687133d3f5067cef31b6038fca4e9df3ddccc0ab09b7cd2802618) |
| `cancel` (subscriber) | [`582719d9…8bc0`](https://stellar.expert/explorer/testnet/tx/582719d9db864421ca8e50b0361182e9b134c945fae5aacc8b9639afe8018bc0) |
| `vault.withdraw` (subscriber) | [`19af6f6e…41d3c8`](https://stellar.expert/explorer/testnet/tx/19af6f6e06c41ad6d71beebe17357a901ba22a4ccae570242349756eb641d3c8) |

Running the demo yourself produces a fresh set like this one. The backend's
scheduled [Keeper workflow](https://github.com/MMM-pay/payflow-backend/actions/workflows/keeper.yml)
also indexes these contracts every 15 minutes and settles any mandate that
is due.

### What is real, and what is not finished

- **Real and on-chain:** plans, the vault (deposit and withdraw), mandates
  (subscribe, permissionless charge, pause, cancel, merchant-side end), the
  per-mandate frozen protocol fee, and paginated on-chain indexes. They are
  deployed from [payflow-contract@31b6a4c](https://github.com/MMM-pay/payflow-contract/tree/31b6a4c),
  and the demo above exercises all of them.
- **Built but not deployed:** `payflow-contract` `main` has grown far past
  the deployed version. It adds trials, discounts, plan versions and
  upgrades, refunds, mandate transfers, merchant profiles, deposits on
  someone else's behalf, timed pauses, batch charging and keeper rewards,
  all covered by its Rust test suite. However, the subscription contract on
  `main` compiles to 192 KB, over Soroban's 128 KiB (131,072-byte) contract
  size limit, so it **cannot be deployed until it is split into smaller
  contracts**. CI reports this as a warning
  (`scripts/check_wasm_size.py`).
- **So in this app**, the actions that need those newer entry points fail
  with an error on the deployed testnet suite: renaming a plan, the merchant
  profile, depositing for someone else, transferring a mandate, refunds,
  upgrades and timed pauses. The core subscribe → charge → pause/cancel →
  withdraw flow works end to end. Records from newer contracts are detected
  rather than misread ([src/lib/contract-compat.ts](src/lib/contract-compat.ts)).
- **Hosting:** the live demo is a static export on GitHub Pages and reads
  contract state directly, with no backend hosted. Counters that need the
  indexer, such as mandates and settled charges, show "needs indexer" there.
  Run the backend locally to fill them in.
- **Wallets:** CI tests wallet signing with mocks. Live wallet signing is
  checked by hand, not automated. `npm run demo` signs with its own
  generated keys, so it needs no wallet.
- **Unaudited, testnet only.** Do not use real funds.

### Repositories

| Repo | What is in it |
|---|---|
| [payflow-contract](https://github.com/MMM-pay/payflow-contract) | Soroban contracts (Rust): plan registry, vault, subscription |
| [payflow-frontend](https://github.com/MMM-pay/payflow-frontend) | This app (Next.js), and the `npm run demo` script |
| [payflow-backend](https://github.com/MMM-pay/payflow-backend) | Event indexer, REST API and settlement keeper (Node, SQLite/Postgres) |
| [payflow-docs](https://github.com/MMM-pay/payflow-docs) | Protocol documentation |

---

## What this is

The user-facing half of Payflow — pull-based recurring payments on Stellar.
Four pages:

| Route | Who it is for | What it does |
|---|---|---|
| `/` | everyone | Explains the mandate model, shows protocol counters and live contract IDs |
| `/subscribe` | subscribers | Browse published plans and open a mandate. A shared link (`?plan=12`) opens one plan |
| `/account` | subscribers | Fund and withdraw from the vault, pause or cancel subscriptions |
| `/merchant` | merchants | Publish plans, track revenue, settle due mandates manually, discount or end a subscriber's mandate |

## Two data paths, on purpose

```
                  writes (signed by wallet)
  browser ──────────────────────────────────────► Soroban RPC ──► contracts
     │
     │            reads (lists, history, revenue)
     └──────────────────────────► payflow-backend ──► SQLite projection
```

Contract **writes** go straight from the browser to Soroban RPC. The backend is
never in the path of a payment and never holds a key.

Contract **reads** that need sorting or aggregation come from the indexer,
because Soroban cannot answer "list every mandate for this merchant." Every one
of those calls is allowed to fail: `src/lib/api.ts` returns `null` instead of
throwing, and the pages fall back to reading contract state directly. **The app
still works with the backend switched off** — you lose the lists, not the
ability to pay.

### Wallet activity timeline

When `NEXT_PUBLIC_API_URL` is explicitly configured, the connected-wallet
activity panel requests each mandate's history from `GET /api/mandates/:id/timeline`.

The proposed frontend contract is `{ "events": [...] }`. Each event must have
an immutable, non-empty `event_id`, `mandate_id`, one of `subscribed`,
`charged`, `pause_changed`, `cancelled`, `mandate_ended`, or
`mandate_completed`, and a positive safe-integer `ledger` sequence. Optional
`event_index` makes same-ledger ordering deterministic. Amounts and fees are
decimal strings in the token's smallest unit; `token`, `token_symbol`, and
`token_decimals` must be supplied to format an amount. If token metadata is
missing, the UI keeps the raw amount and does not label it as XLM. The
endpoint is a proposed frontend/backend contract and must be implemented by
the backend before the feed can return activity.

## Quick start

```bash
npm install
cp .env.example .env.local   # already points at the deployed testnet contracts
npm run dev
```

Open http://localhost:3000 and connect Freighter (or any wallet the
Stellar Wallets Kit supports) set to **Testnet**.

To see plans and history, run [payflow-backend](https://github.com/MMM-pay/payflow-backend)
alongside it on port 8080.

## Wallet support

The lazy browser-only kit retains its built-in Freighter, xBull, Albedo, Lobstr,
Hana, Rabet, HOT and Klever modules. Wallet availability depends on the user's
installed extension or the wallet's web/mobile support.

WalletConnect is optional: set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` to your
public Reown project ID, allowlist the deployed origin in that project, and
rebuild. Metadata uses the current origin plus `NEXT_PUBLIC_BASE_PATH`, so the
GitHub Pages deployment under `/payflow-frontend` is supported. It requests
`stellar_signXDR` only; Payflow submits through its existing RPC path. A blank
project ID or a custom network outside Testnet/Public omits the bridge while
leaving default wallets available. No backend is required.

The selected wallet ID and public account address are remembered in browser
storage. Returning users must explicitly choose **Reconnect**; the app does not
request wallet access or show a wallet prompt on page load. The shared app
layout also shows a dismissible, per-network unaudited/testnet warning. Wallet
network identity is checked before signing, and signing is blocked when the
network is mismatched or cannot be verified.

Automated mocked connection/signing checks cover **xBull, Albedo, Lobstr and
Hana**, plus registration, optional-bridge configuration, sign-only permissions,
and static-site metadata. These verify application delegation, not real wallet
signatures. **Live Testnet signing with three wallets remains a manual release
check; no live wallet run is claimed here.** Use funded Testnet accounts, connect
and sign a known test transaction with each wallet, and record wallet/version,
network and transaction evidence before release. Never use a real-value wallet
for this unaudited demo. Existing network/account-change and signature-error
checks remain in the shared WalletProvider.

## Environment

Every variable is `NEXT_PUBLIC_*` and therefore **inlined at build time**.
Changing one on your host requires a redeploy, not a restart — this is the usual
reason a deployed frontend keeps calling `localhost`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | RPC endpoint the browser signs against |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | Network id passed to the wallet |
| `NEXT_PUBLIC_PLAN_REGISTRY_ID` | Deployed registry contract |
| `NEXT_PUBLIC_VAULT_ID` | Deployed vault contract |
| `NEXT_PUBLIC_SUBSCRIPTION_ID` | Deployed subscription contract |
| `NEXT_PUBLIC_TOKEN_ID` | SEP-41 token used for plans (native XLM SAC by default) |
| `NEXT_PUBLIC_API_URL` | payflow-backend base URL. Empty means read contract state directly |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Optional public Reown project ID; empty disables WalletConnect |

| `NEXT_PUBLIC_API_URL` | payflow-backend base URL. Empty means read contract state directly; the wallet activity control is hidden |
| `NEXT_PUBLIC_READ_SOURCE` | Any existing account, used as the source for read-only simulations before a wallet connects |
| `NEXT_PUBLIC_SITE_URL` | Origin the canonical link and the social preview URLs are built from |
| `NEXT_PUBLIC_BASE_PATH` | Path the static export is served from. GitHub Pages serves a project site from `/<repo>`; Vercel and local dev serve from the root and set nothing |

## Titles, descriptions and link previews

Every route has its own title, description and share image. The page list
lives in `src/lib/pages.json`; `src/lib/metadata.ts` turns it into the
metadata, and `scripts/generate-og.mjs` draws the 1200×630 preview image of
each page into `public/og/`. The images are drawn before every build
(`npm run og`), because Next's own image route writes a file without an
extension, which GitHub Pages then serves as `application/octet-stream` — a
type the link-preview crawlers refuse.

Set `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_BASE_PATH` to the host and the
path the site is served from, so the canonical link and the image URL are
absolute and still carry the base path.

## Deploying to Vercel

1. Import the repo. Framework preset **Next.js**; defaults are correct.
2. Add every variable above under Settings → Environment Variables.
3. Set `NEXT_PUBLIC_API_URL` to your deployed backend URL — not `localhost`.
4. Set `CORS_ORIGIN` on the backend to this app's URL.
5. Redeploy after any variable change.

## Project layout

```
src/
  app/            routes: /, /subscribe, /account, /merchant, /m, /plans/[id]
  components/     presentational pieces (ui.tsx, WalletButton.tsx)
  lib/
    payflow.ts    contract SDK — read via simulation, write via wallet
    api.ts        payflow-backend client (fails soft)
    wallet.tsx    Stellar Wallets Kit context
    format.ts     stroop/decimal conversion, period and address formatting
    config.ts     env access
    discount.ts   per-mandate discounts: rate, remaining charges, price
```

`src/lib/payflow.ts` is the piece worth reading first: it maps every public
contract function to a typed call and translates raw `Error(Contract, #N)`
codes into sentences a user can act on.

## Related repositories

| Repo | Role |
|---|---|
| [payflow-contract](https://github.com/MMM-pay/payflow-contract) | Soroban contracts this app calls |
| [payflow-backend](https://github.com/MMM-pay/payflow-backend) | Indexer and API this app reads |
| [payflow-frontend](https://github.com/MMM-pay/payflow-frontend) | This repo |
| [payflow-docs](https://github.com/MMM-pay/payflow-docs) | Protocol documentation |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [testing guide](docs/testing.md). CI runs `lint`, `typecheck`, `test` and
`build`. Changes are recorded in [CHANGELOG.md](CHANGELOG.md).

Adding a route? [docs/adding-a-page.md](docs/adding-a-page.md) covers the file
layout, the metadata entry, the loader hook and the tests.
[docs/component-state-management.md](docs/component-state-management.md)
explains how components, hooks and state are organized.

## Security

See [SECURITY.md](SECURITY.md). Unaudited, testnet only.

## Maintainers

| Name | Role | Contact |
|---|---|---|
| Victor Adeleke | Lead maintainer | [@titilope12](https://github.com/titilope12) |

## Contributors

<a href="https://github.com/MMM-pay/payflow-frontend/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=MMM-pay/payflow-frontend"/>
</a>

## License

Apache-2.0.

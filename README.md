<h1 align="center">Payflow</h1>

<p align="center">
  <strong>Recurring payments for Stellar, without custody.</strong><br/>
  A subscriber signs one bounded, revocable <em>mandate</em>; the merchant gets paid every period; nobody holds anyone's funds.
</p>

<p align="center">
  <a href="https://github.com/MMM-pay/payflow-frontend/actions/workflows/ci.yml">
    <img alt="CI" src="https://github.com/MMM-pay/payflow-frontend/actions/workflows/ci.yml/badge.svg"/>
  </a>
  <img alt="Network" src="https://img.shields.io/badge/network-Stellar%20testnet-yellow"/>
  <img alt="Next.js" src="https://img.shields.io/badge/next.js-16-black"/>
  <img alt="Soroban" src="https://img.shields.io/badge/contracts-Soroban-7d00ff"/>
  <img alt="License" src="https://img.shields.io/badge/license-Apache--2.0-green"/>
</p>

<p align="center">
  <b><a href="https://mmm-pay.github.io/payflow-frontend/">Live app (testnet)</a></b> ·
  <a href="#1-judges-guide">Judges' guide</a> ·
  <a href="#4-how-to-run">How to run</a> ·
  <a href="#5-using-payflow-step-by-step">Step-by-step guide</a> ·
  <a href="#6-on-chain-evidence">On-chain evidence</a> ·
  <a href="https://mmm-pay.github.io/payflow-docs/">Protocol docs</a>
</p>

> **Stellar Hacks: Full Orbit 2026 submission.** This repository is the entry
> point. The project spans four repositories (contracts, this app, an indexer
> and API, and docs). Everything a judge needs is on this page.
> Unaudited and testnet only: never use real funds.

![Payflow home page](docs/images/01-home.png)

---

## Contents

1. [Judges' guide](#1-judges-guide): what to run and check, in about 15 minutes
2. [What Payflow is](#2-what-payflow-is): the problem, the idea, the guarantees
3. [How it works](#3-how-it-works): contracts, app, indexer and keeper
4. [How to run](#4-how-to-run): the one-command demo, the app, the backend
5. [Using Payflow, step by step](#5-using-payflow-step-by-step): the merchant, subscriber and keeper flows, with screenshots
6. [On-chain evidence](#6-on-chain-evidence): contract IDs and transaction hashes
7. [What works, and what is not finished](#7-what-works-and-what-is-not-finished)
8. [Engineering and code quality](#8-engineering-and-code-quality)
9. [Troubleshooting](#9-troubleshooting)
10. [Repositories](#10-repositories) and the [developer reference](#developer-reference)

---

## 1. Judges' guide

Three checks, from fastest to most thorough. None of them needs keys, a
wallet or an account of yours.

| # | Check | Time | What it proves |
|---|---|---|---|
| **A** | Run `npm ci && npm run demo` ([§4.1](#41-the-one-command-demo)) | ~3 min | The whole payment lifecycle runs on the deployed testnet contracts, with fresh accounts. The script prints every transaction hash and checks the balances |
| **B** | Open the [live app](https://mmm-pay.github.io/payflow-frontend/), or `npm run dev`, and follow [§5](#5-using-payflow-step-by-step) | ~10 min | A real merchant and subscriber experience: publish a plan, fund a vault, subscribe, get charged, refund, discount, change plan, pause, cancel, withdraw |
| **C** | Click any hash in [§6](#6-on-chain-evidence), or the links the demo prints | ~2 min | The transactions are real, on Stellar testnet, against the contract IDs listed |

**Where to find evidence for each judging criterion**

| Criterion | Where to look |
|---|---|
| **Working product (30)** | Check **A** exits 0 only if every step succeeded on-chain. Check **B** is the same lifecycle through the UI. We ran it with a test key through the app's real signing path, and its 15 transactions are listed in [§6](#6-on-chain-evidence). [§7](#7-what-works-and-what-is-not-finished) lists exactly what does not work yet |
| **Innovation (25)** | [§2](#2-what-payflow-is): pull payments, which Stellar does not have natively, without custody. Mandates are bounded on-chain. Charging is permissionless, and a plan can pay whoever settles it a tip, so billing does not depend on our server. Subscribers can **dispute a charge on-chain**, which blocks further billing until it is settled. A missed period never becomes a backlog of charges |
| **Market fit (25)** | [§2.3](#23-who-it-is-for): subscriptions, memberships and payroll-style billing in XLM or any SEP-41 token (stablecoins included), for merchants who should not hold customer funds |
| **Code quality (20)** | [§8](#8-engineering-and-code-quality): typed contract bindings checked against the deployed contract interface, 2,200+ frontend tests, 1,600+ backend tests, 1,100+ contract tests, plus accessibility, visual-regression, bundle-budget and on-chain e2e checks in CI |

---

## 2. What Payflow is

### 2.1 The problem

Stellar payments are **push-only**: the account that holds the money has to
sign every transfer. That works for a one-off payment but not for a
subscription. To bill a customer monthly, a business today must either:

- ask the customer to sign a transaction every month (nobody does), or
- take custody of the customer's funds or keys, which reintroduces exactly
  the trust a blockchain was supposed to remove.

### 2.2 The idea: a mandate

Payflow adds the missing primitive, a **mandate**: a standing permission the
subscriber signs **once**.

- It names **one merchant**, a **fixed amount**, and a **period** (for
  example 10 USDC every 30 days).
- It can have a **cap** on the number of charges (for example 12, then it
  ends by itself).
- The subscriber can **pause, resume or cancel** it at any time, and nobody
  else's permission is needed.
- The subscriber can **dispute** the last charge. Nothing more can be billed
  until the dispute is settled, by a refund or by a decision.
- Money waits in a **vault** that the subscriber controls. Depositing is
  voluntary and withdrawing is always possible. Nothing is locked.
- When a period comes due, **anyone** can call `charge`: the merchant, a
  keeper bot, or the subscriber. The contract decides whether the charge is
  allowed, so the caller cannot take more, take it early, or send it
  anywhere else. A plan can offer the caller a small **tip** out of the
  merchant's share, so there is a reason for strangers to keep billing
  running.

**Guarantees the contracts enforce**

| Guarantee | How |
|---|---|
| The price cannot change under you | Amount, period and protocol fee are copied into the mandate when it is opened |
| At most one charge per period | `charge` fails with `NotDue` before `next_charge` |
| A missed period is not back-billed | After a late charge, the next one is due a full period later. There is no catch-up drain |
| A cap really ends it | The mandate becomes `Completed` after `max_charges` |
| Cancel is immediate and final | A cancelled mandate fails every later charge with `MandateNotActive` |
| A disputed mandate cannot be billed | `charge` fails with `MandateDisputed` while a dispute is open |
| A merchant can only refund what it received | `refund` is capped by the contract, and pays the subscriber's wallet directly |
| Your money stays yours | Only you can withdraw your vault balance. A charge can only pay the mandate's merchant, plus the frozen protocol fee and any tip the plan set |

### 2.3 Who it is for

- **Merchants** that bill on a schedule: SaaS, memberships, creator
  subscriptions, newsletters, gyms, tutoring, rent-like or payroll-style
  payouts. They get recurring on-chain revenue in XLM or a stablecoin,
  without running payment custody or chasing monthly signatures.
- **Subscribers** who want a subscription they can see on-chain, cap, and
  cancel instantly, without handing over a card number or a key.
- **Keepers and integrators.** Because `charge` is permissionless, anyone
  can run the settlement bot (we ship one: [payflow-backend](https://github.com/MMM-pay/payflow-backend)),
  and wallets or platforms can embed plans with a link or an iframe.

---

## 3. How it works

```mermaid
sequenceDiagram
    autonumber
    actor M as Merchant
    actor S as Subscriber
    actor K as Anyone (keeper)
    participant R as plan_registry
    participant V as vault
    participant Sub as subscription

    M->>R: create_plan(token, amount, period, name)
    S->>Sub: subscribe_with_deposit(plan_id, max_charges, deposit)  — signed once
    Sub->>V: deposit(token, amount)
    loop every period
        K->>Sub: charge(mandate_id)  — no signature from S or M needed
        Sub->>V: debit(subscriber → merchant, protocol fee, keeper tip)
    end
    S-->>Sub: dispute_charge  — billing stops until settled
    M-->>Sub: resolve_dispute / refund  — paid back to the subscriber
    S->>Sub: set_paused / cancel  — any time
    S->>V: withdraw(remaining balance)
```

| Part | Repository | Role |
|---|---|---|
| `plan_registry` contract | [payflow-contract](https://github.com/MMM-pay/payflow-contract) | Merchants publish plans: token, price, period, name, free trial and keeper tip. Plans can be renamed, scheduled and deactivated. Also holds merchant profiles |
| `vault` contract | payflow-contract | Holds each subscriber's balance per token. Only the subscription contract can debit it, and only the owner can withdraw |
| `subscription` contract | payflow-contract | Mandates: subscribe, permissionless `charge`, pause (also until a date), cancel, plan changes with proration, discounts, refunds, disputes, merchant-side end, paginated per-merchant and per-subscriber indexes |
| Web app | **this repo** | Merchant dashboard and subscriber portal. It **signs in the user's wallet and sends straight to Soroban RPC**, and never touches funds or keys |
| Indexer, API and keeper | [payflow-backend](https://github.com/MMM-pay/payflow-backend) | Projects contract events into SQLite or Postgres for lists, history and revenue. The keeper settles due mandates. The app still works when the backend is down |

---

## 4. How to run

**Requirements:** Node 22 or newer, npm, and internet access to
`soroban-testnet.stellar.org` and `friendbot.stellar.org`. No Docker,
database, keys or wallet are needed for the demo.

### 4.1 The one-command demo

```bash
git clone https://github.com/MMM-pay/payflow-frontend
cd payflow-frontend
npm ci
npm run demo                # about 2 min; `npm run demo -- --fast` skips the one-period wait
```

What [`scripts/demo.mjs`](scripts/demo.mjs) does, against the **deployed**
contracts:

| Step | Who signs | Call |
|---|---|---|
| 1 | — | Three fresh accounts (merchant, subscriber, keeper) are funded by Friendbot |
| 2 | merchant | `plan_registry.create_plan`: 1 XLM every 60 s, with a 1% tip for whoever settles a charge |
| 3 | subscriber | `subscription.subscribe_with_deposit`: funds the vault with 5 XLM and opens a mandate capped at 3 charges, in **one signature** |
| 4 | **keeper**, an unrelated account | `subscription.charge`. The first charge is due immediately |
| 5 | keeper | Charging again right away is **refused** with `Error(Contract, #306) NotDue` (simulated, nothing submitted) |
| 6 | keeper | After one period on the ledger clock, `charge` succeeds again |
| 7 | subscriber | `subscription.dispute_charge`. Billing is now **refused** with `Error(Contract, #378) MandateDisputed` |
| 8 | merchant | `subscription.resolve_dispute`: refunds half of the disputed charge to the subscriber's wallet |
| 9 | subscriber | `subscription.cancel`. Charging is then **refused** with `Error(Contract, #305) MandateNotActive` |
| 10 | subscriber | `vault.withdraw` of everything left |

The script then checks the balances against the contract's integer
arithmetic. The merchant must have received exactly
`charges × (price − 1% fee − keeper tip)`, the refund must be recorded on
the mandate, and the subscriber must have got back the rest of the vault. The demo **exits non-zero if anything differs**. Every transaction
hash is printed with a stellar.expert link and saved to `demo-receipt.json`,
together with a link that opens the new plan in the live app.

### 4.2 The app

```bash
cp .env.example .env.local  # the deployed testnet contract IDs; nothing secret
npm run dev                 # http://localhost:3000
```

You can also use the hosted build at https://mmm-pay.github.io/payflow-frontend/,
which runs the same code and points at the same contracts.

### 4.3 Optional: the indexer and API

The app reads contract state directly, so this is only needed for lists,
history and the analytics counters. With it running, those panels show data
instead of "needs indexer".

```bash
git clone https://github.com/MMM-pay/payflow-backend
cd payflow-backend
npm ci
npm run setup               # writes .env and generates a local encryption key
npm run dev                 # API on http://localhost:8080 (try /health and /api/plans)
```

Then set `NEXT_PUBLIC_API_URL=http://localhost:8080` in this repo's
`.env.local` and restart `npm run dev`. A fresh index starts about a week
back, at the oldest ledger the public RPC still serves, and catches up in
roughly ten minutes.

### 4.4 Environment variables

Every variable is public and already set in `.env.example`. Details are in
[Environment](#environment).

| Variable | Testnet value |
|---|---|
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` |
| `NEXT_PUBLIC_PLAN_REGISTRY_ID` | `CAWYEDOVCMOGCATG4GQ6DLDZBDDMEU5IM56UOCU4N4VGLGJVKFH5CWEF` |
| `NEXT_PUBLIC_VAULT_ID` | `CC4RR234RNXSHADIXUBE5E3P5OJ7MCKXDSZR2FF6HZKIG4UFROHV6GLY` |
| `NEXT_PUBLIC_SUBSCRIPTION_ID` | `CAEUOVWVGHNVUR2CY6VZQBDCC44XZSYQWFEGXF6Q2AYT64JSYSYDRSBK` |
| `NEXT_PUBLIC_TOKEN_ID` | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (native XLM) |
| `NEXT_PUBLIC_API_URL` | empty, so the app reads the contracts directly. Set it to `http://localhost:8080` when running the backend |

---

## 5. Using Payflow, step by step

The fastest way to play both roles is **two browser profiles**, or one normal
window and one private window, each with its own wallet account: one acts as
the merchant and one as the subscriber.

### 5.0 Set up a testnet wallet (once, about 2 minutes)

1. Install [Freighter](https://www.freighter.app/), or any wallet that
   [Stellar Wallets Kit](https://stellarwalletskit.dev/) supports (xBull,
   Albedo, Lobstr, Hana, Rabet…).
2. In the wallet's settings, switch the network to **Testnet**.
3. Copy your `G…` address and open
   `https://friendbot.stellar.org/?addr=<your address>`. This gives you
   10,000 test XLM.
4. Open the app and click **Connect wallet** (top right), then pick your
   wallet. The badge next to it must say **Testnet**. If the wallet is on
   another network, the app blocks signing and tells you why.

Before every transaction the app shows a **"Review this wallet action?"**
dialog that explains what you are about to sign. Then your wallet opens.
When the transaction is confirmed on-chain, the page shows
**"Done. Transaction …"** with the hash.

![The review dialog shown before every signature](docs/images/03-review-before-signing.png)

### 5.1 As a merchant: publish a plan

1. Go to **Merchant** in the top navigation.
2. In **Publish a plan**, choose:
   - **Token**: XLM (native).
   - **Price**: for example `1`.
   - **Plan name**: for example `Pro membership`.
   - **Billing period**: pick **Every minute (demo)** so you can watch
     several charges in a few minutes. Daily, weekly, monthly and yearly
     work the same way.
   - **Free trial** (optional): the first charge waits
     until it is over.
3. The line under the form shows what the subscriber pays, the 1% protocol
   fee, and what you receive. Click **Publish plan**, then **Continue to
   wallet**, and sign.
4. The plan appears under **My plans**. Use **Public page** or **Show QR**
   to share a link that opens the plan directly (`/subscribe/?plan=<id>`).

![Merchant dashboard: publish a plan](docs/images/02-merchant-publish.png)

### 5.2 As a subscriber: fund your vault

1. Switch to your second wallet or profile and go to **My account**.
2. Under **Fund your vault**, enter an amount (for example `5`) and click
   **Deposit**, then sign.
3. The cards at the top update: **Vault balance**, **Committed to
   subscriptions**, **Freely withdrawable**, and **Runway** (how many charges
   your balance covers). The money is still yours: you can withdraw it at
   any time.

![My account: fund the vault](docs/images/04-account-deposit.png)

### 5.3 As a subscriber: subscribe

1. Go to **Subscribe** (or open the merchant's shared link). Find the plan.
   You can search by name and filter by token or period.
2. Optionally set a **Charge limit** (0 means open-ended), then click
   **Subscribe**.
3. The confirmation dialog spells out the mandate: amount, period, protocol
   fee, charge limit, and when the first and next charges are due. Click
   **Confirm and sign**, then **Continue to wallet**.
4. You sign **once**. Every later charge happens without your signature,
   within the limits you just saw.

![Subscribe: browse plans](docs/images/05-subscribe-plan.png)
![The mandate confirmation dialog](docs/images/06-subscribe-confirm.png)

### 5.4 Getting charged: the merchant, the keeper, or anyone

The first charge is due as soon as you subscribe. A charge can be settled by:

- **The merchant**: on **Merchant → Subscribers**, click **Charge now** next
  to the mandate (shown when it is due).
- **The keeper**: payflow-backend's scheduled
  [Keeper workflow](https://github.com/MMM-pay/payflow-backend/actions/workflows/keeper.yml)
  settles due testnet mandates about every 15 minutes.
- **Anyone else**: `charge(mandate_id)` is permissionless. `npm run demo`
  shows a third-party account doing it.

![Merchant: settle a due mandate with Charge now](docs/images/07-merchant-charge-now.png)

After a charge, two more buttons on the same row are useful:

- **Refund** returns up to what you received for that mandate, straight to
  the subscriber's wallet.
- **Discount** takes a percentage off that subscriber's next few charges.

![Merchant: refund a charge](docs/images/11-merchant-refund.png)

### 5.5 As a subscriber: stay in control

On **My account → My subscriptions**, each mandate shows its status, the
charges taken, and the next charge:

- **Pause** stops charges until you click **Resume**.
- **Pause until…** pauses until a date and then resumes by itself.
- **Edit cap** changes how many charges the mandate allows.
- **Change plan** moves to another plan of the same merchant. It shows what
  you pay now, prorated for the rest of the period, before you sign.
- **Cancel** ends the mandate permanently. A confirmation dialog warns that
  this cannot be undone.
- Under **Fund your vault**, **Withdraw** returns any amount you choose to
  your wallet, immediately.

![My subscriptions: a discounted mandate and its controls](docs/images/08-account-mandate.png)
![Change plan, with the prorated amount](docs/images/10-change-plan.png)
![A paused mandate, with Resume](docs/images/08b-account-paused.png)
![Withdraw from the vault](docs/images/09-account-withdraw.png)

### 5.6 Other things to try

- **Overview** (`/`) shows live protocol counters and the deployed contract
  IDs.
- **Status** shows RPC and indexer health.
- The search box in the header (press `/` or Ctrl/Cmd+K) finds plans,
  mandates and addresses.
- Light and dark themes, and English, French, German and Arabic (with a
  right-to-left layout), are in the header.
- **Merchant profile** puts your business name and URL on-chain for your
  plan cards, and **Edit name** renames a plan.
- **Merchant**: **End** stops billing one subscriber's mandate. **Deactivate**
  stops new subscriptions to a plan. **Export CSV** downloads your data.

---

## 6. On-chain evidence

All contracts are on **Stellar testnet**.

| Contract | ID |
|---|---|
| Plan registry | [`CAWYEDOVCMOGCATG4GQ6DLDZBDDMEU5IM56UOCU4N4VGLGJVKFH5CWEF`](https://stellar.expert/explorer/testnet/contract/CAWYEDOVCMOGCATG4GQ6DLDZBDDMEU5IM56UOCU4N4VGLGJVKFH5CWEF) |
| Vault | [`CC4RR234RNXSHADIXUBE5E3P5OJ7MCKXDSZR2FF6HZKIG4UFROHV6GLY`](https://stellar.expert/explorer/testnet/contract/CC4RR234RNXSHADIXUBE5E3P5OJ7MCKXDSZR2FF6HZKIG4UFROHV6GLY) |
| Subscription | [`CAEUOVWVGHNVUR2CY6VZQBDCC44XZSYQWFEGXF6Q2AYT64JSYSYDRSBK`](https://stellar.expert/explorer/testnet/contract/CAEUOVWVGHNVUR2CY6VZQBDCC44XZSYQWFEGXF6Q2AYT64JSYSYDRSBK) |
| Token: native XLM (Stellar Asset Contract) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

The registry and vault run the wasm attached to the
[payflow-contract v0.3.0 release](https://github.com/MMM-pay/payflow-contract/releases/tag/v0.3.0).
The subscription contract was upgraded in place to
[v0.3.1](https://github.com/MMM-pay/payflow-contract/releases/tag/v0.3.1), which
caps refunds at exactly what the merchant received (see C below).
The admin account, the start ledger and the wasm SHA-256 hashes are recorded in
[`deployments/`](https://github.com/MMM-pay/payflow-contract/tree/main/deployments).

**A. One `npm run demo` run** (2026-12-31, plan #4, mandate #4):

| Step | Transaction |
|---|---|
| `create_plan` (merchant) | [`ec8dcf09…6f4074`](https://stellar.expert/explorer/testnet/tx/ec8dcf09c9531646ff87d1e6e5134a0ae3da093991606b44e5293e8b106f4074) |
| `subscribe_with_deposit` (subscriber) | [`729d0757…bd6954`](https://stellar.expert/explorer/testnet/tx/729d07578741d372519e2330a297d45a679467123d747e0113e7125410bd6954) |
| `charge` #1 (third-party keeper, who earns the tip) | [`caca3fd5…371b62`](https://stellar.expert/explorer/testnet/tx/caca3fd56a3b5661d33afdecf756aa3b694c14843ff831d2c720ce42a0371b62) |
| `charge` #2, one period later | [`2740792a…569a39`](https://stellar.expert/explorer/testnet/tx/2740792a8f9cae8dfd903c1ec95bfa132d19cf51097b07456e47f8b011569a39) |
| `dispute_charge` (subscriber) | [`03603c5b…0dbbd9`](https://stellar.expert/explorer/testnet/tx/03603c5b3f2087ce4cc5e22d1e6bd01551db73757d2c59199314eccaf10dbbd9) |
| `resolve_dispute`, refunding half (merchant) | [`98cf5e04…aa1813`](https://stellar.expert/explorer/testnet/tx/98cf5e0460dd61cb259aa61b8043c064447c6fb63315ed8916cb20ad2baa1813) |
| `cancel` (subscriber) | [`91f34c9c…4f9225`](https://stellar.expert/explorer/testnet/tx/91f34c9cae78eb4ee79a968c6ff53b67373d6abc05cbc1b4ee8bb7bbc34f9225) |
| `vault.withdraw` (subscriber) | [`00f3280b…d4248f`](https://stellar.expert/explorer/testnet/tx/00f3280bcab37a3baedad49775b07d316a743f53809ada20e8c535483ad4248f) |

**B. The flows in §5, done through the app** (2026-12-31, mandate #7).
These were signed in the browser through the app's real Wallets Kit signing
path, with a test key in place of a wallet extension. The merchant was
[`GBYT5X…L6PK`](https://stellar.expert/explorer/testnet/account/GBYT5XC44HNZDWTZ3ZNJE6RRXRXKUHRMS5NIQ6S2ZH7QDOGGDQPRL6PK)
and the subscriber
[`GAFTYP…VKTD`](https://stellar.expert/explorer/testnet/account/GAFTYP3HIQKIWN645AKFYVOX3DBE72SBRDFA5FAAYQWVGIVC3LGJVKTD).

| UI action | Transaction |
|---|---|
| Merchant → Publish plan | [`b6281fc7…2a0890`](https://stellar.expert/explorer/testnet/tx/b6281fc7b75cc25b187272f8a10d9ffa2f1b5cb6f8bd9a991b13fbef822a0890) |
| Merchant → Save profile | [`03127966…72917f`](https://stellar.expert/explorer/testnet/tx/03127966907d3cad9d5fba1e44a014563335f46b0dc3fb508c5534151572917f) |
| Merchant → Edit name | [`5f9a355e…b8b2f2`](https://stellar.expert/explorer/testnet/tx/5f9a355e451eb0065c2d562a45bdb9c8e6bb9b52128096ef8b4ec913e8b8b2f2) |
| My account → Deposit | [`cc86ecc1…92c3e6`](https://stellar.expert/explorer/testnet/tx/cc86ecc1f287ea5211cd7551c8cfe0dff200a8addc159b96966833fa5792c3e6) |
| Subscribe → Confirm and sign | [`9dc65391…d9a261`](https://stellar.expert/explorer/testnet/tx/9dc6539123998d7d36801824a32919ed86fd0b68808d3b088641fa8debd9a261) |
| Merchant → Charge now | [`890b25f2…88ecbb`](https://stellar.expert/explorer/testnet/tx/890b25f2c9604d213bf36c93ee0b73fcc5166858e2ee1255fec442f03b88ecbb) |
| Merchant → Refund | [`3c7c735c…314d54`](https://stellar.expert/explorer/testnet/tx/3c7c735c2edb8c0d014348d0f60009d0b676b8585120800f116b8b89ef314d54) |
| Merchant → Discount | [`b5c24998…4ec5a2`](https://stellar.expert/explorer/testnet/tx/b5c24998d3fbfc08e202c98596225b572a4d2a73d6e191eaff4f6ae6494ec5a2) |
| My account → Edit cap | [`8c56f2d0…8a98a0`](https://stellar.expert/explorer/testnet/tx/8c56f2d0615870096f6286b9a444b0b4d5b1dc80fedbcf990296af46948a98a0) |
| My account → Change plan | [`787e216b…f83ae1`](https://stellar.expert/explorer/testnet/tx/787e216bd5c85ab0f12409fe6f733c32709cb91ed4f1da3a535dd18e10f83ae1) |
| My account → Pause | [`efc8baa3…d7fa36`](https://stellar.expert/explorer/testnet/tx/efc8baa300ce85dff5d88d193b012951cc680f0dc6c9ce380b71ec087ad7fa36) |
| My account → Resume | [`29be5f82…e43958`](https://stellar.expert/explorer/testnet/tx/29be5f824b356fe757fc4d24b064bcedeef39a05c1466911563d5e9879e43958) |
| My account → Pause until… | [`88222c3a…446c1f`](https://stellar.expert/explorer/testnet/tx/88222c3abc16a51a4b8c56e3a38d131057f0a52703d33ec146ee5a2e03446c1f) |
| My account → Cancel | [`db0bd96f…421c65`](https://stellar.expert/explorer/testnet/tx/db0bd96fac8c0887f2eece59348b6bf6fddf2c82e86801129613f719cb421c65) |
| My account → Withdraw | [`cb32ab9d…a7437a`](https://stellar.expert/explorer/testnet/tx/cb32ab9d9040eafe846832673c6deeb401ed6cdb934c7f16847b4916f9a7437a) |

**C. The upgrade and the refund cap** (2026-12-31, plan #11, mandate #8). After
the refund below, the contract refused another 1,000 stroops with error `#314`
and accepted the remaining 999.

| Step | Transaction |
|---|---|
| `upgrade_wasm` to v0.3.1 (admin) | [`129168c6…b9dae0`](https://stellar.expert/explorer/testnet/tx/129168c6ef354270a3cc4ea4684ee1cdd7b397d4f69f2731c4f8c94e9db9dae0) |
| `charge` by the payflow-backend keeper, which earns the tip | [`3231e066…d596ba`](https://stellar.expert/explorer/testnet/tx/3231e066bee978de7663f9d4243f9314b9f11d09615601af8f226ab0e0d596ba) |
| `refund` of 9,800,001 of the 9,801,000 stroops received | [`6c36ff56…4fc6a7`](https://stellar.expert/explorer/testnet/tx/6c36ff56fb3e9e6cf724bef082b6cc1b18ea6a18171d4331f1f31f81d84fc6a7) |

Every `npm run demo` run produces a fresh set like table A, so you do not
have to trust ours.

---

## 7. What works, and what is not finished

**Works on testnet today, through the app.** The runs in §6 exercised each of
these:

- Plans: publish (with an optional trial), rename and share.
- The vault: deposit and withdraw.
- Mandates: subscribe with an optional cap, permissionless `charge`, change
  the cap, change plan with proration, pause and resume, pause until a date,
  cancel.
- Merchants: refunds, discounts, an on-chain profile.

**Works on testnet, but only from the contracts or the demo script.** The app
has no screens for these yet:

- **Disputes** (`dispute_charge`, `resolve_dispute`). `npm run demo` runs them.
- **Keeper tips and referral shares.** Plans published in the app set both to
  zero. The demo sets a tip.
- **Mandate transfers** to another wallet, and **deposits by a sponsor** the
  subscriber has approved.

**Also:**

- The hosted demo runs **without a backend**, so the indexer-only panels
  say "needs indexer". These are payment history, CSV exports, analytics
  counters and webhooks. Run the backend ([§4.3](#43-optional-the-indexer-and-api))
  to fill them in.
- **My account** shows an **"Add USDC trustline"** notice. You can ignore it:
  the deployed plans use native XLM, which needs no trustline.
- CI tests wallet signing with mocks, and the §6 B run used the app's test
  wallet module. Signing with each real wallet extension is checked by hand.
- **Unaudited. Testnet only.**

---

## 8. Engineering and code quality

| | Frontend (this repo) | Backend | Contracts |
|---|---|---|---|
| Stack | Next.js 16, React 19, TypeScript (strict), Stellar SDK, Stellar Wallets Kit | Node 22, TypeScript, SQLite or Postgres, Soroban RPC | Rust, soroban-sdk |
| Tests | ~2,200 Vitest tests in 225 files | ~1,600 `node:test` tests | 1,100+ `#[test]`, on the same code that is deployed |
| CI also runs | ESLint with jsx-a11y as errors, `tsc`, knip (dead exports), per-route JS budgets, Playwright visual regression, axe accessibility, Lighthouse, and an **end-to-end run against a local Stellar network** with the real contracts deployed | Typecheck, lint, coverage thresholds, tests against SQLite, Postgres and Redis, OpenAPI validation, `npm audit`, Docker build, malware scan | `fmt`, `clippy -D warnings`, tests, coverage, MSRV, reproducible-wasm check, wasm-size and resource budgets, `cargo audit`/`deny` |

Design choices worth a look:

- **[`src/lib/bindings.ts`](src/lib/bindings.ts)** has one typed entry per
  contract function. A test encodes a call to every one and compares it with
  the interface of the deployed contracts, so a wrong argument fails in CI
  and not in a user's wallet.
- **[`src/lib/payflow-core.ts`](src/lib/payflow-core.ts)** turns raw
  `Error(Contract, #N)` codes into sentences a user can act on, including
  errors raised by a contract the called method itself calls.
- **No backend in the payment path.** Writes go wallet → RPC → contract.
  Every backend call is allowed to fail, and the app falls back to reading
  the contracts.
- **[`src/lib/contract-compat.ts`](src/lib/contract-compat.ts)** detects
  records from a newer contract version instead of misreading them.
- **Amounts are never floats**: stroops are `bigint` end to end, and the
  demo checks the fee math to the stroop.

---

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| `npm run demo` prints "the network is busy; resubmitting" | Normal on a congested testnet: the demo resubmits up to 3 times. If Friendbot fails, wait a minute and rerun |
| "Wrong network" or signing is blocked | Switch the wallet to **Testnet** and reconnect |
| "That account does not exist on testnet yet" | Fund the address with Friendbot ([§5.0](#50-set-up-a-testnet-wallet-once-about-2-minutes)) |
| A charge fails with "not enough balance" | Deposit more into the vault on **My account** |
| Panels say "needs indexer" | Expected without the backend. See [§4.3](#43-optional-the-indexer-and-api) |
| `npm run dev` shows empty contract IDs | You skipped `cp .env.example .env.local` |

---

## 10. Repositories

| Repo | What is in it |
|---|---|
| [payflow-frontend](https://github.com/MMM-pay/payflow-frontend) | **This repo**: the web app and `npm run demo` |
| [payflow-contract](https://github.com/MMM-pay/payflow-contract) | Soroban contracts (Rust): plan registry, vault, subscription, with the design notes and threat model |
| [payflow-backend](https://github.com/MMM-pay/payflow-backend) | Event indexer, REST API, settlement keeper and webhooks |
| [payflow-docs](https://github.com/MMM-pay/payflow-docs) | Protocol documentation ([site](https://mmm-pay.github.io/payflow-docs/)) |

---

# Developer reference

The sections below are for people working on the app itself.

## Pages

The main routes:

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

See [§4 How to run](#4-how-to-run). In short: `npm ci`, `cp .env.example .env.local`, `npm run dev`.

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

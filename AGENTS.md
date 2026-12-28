# AGENTS.md: running Payflow

The commands a judge, reviewer or coding agent needs, and nothing else. The
background is in [README.md](README.md#stellar-hacks-full-orbit-2026--start-here).

## Requirements

- Node 22+ and npm
- Internet access to `soroban-testnet.stellar.org` and `friendbot.stellar.org`
- No keys, wallet, Docker or database. Every account the demo uses is
  generated and funded by Friendbot.

## One-command demo (on-chain, Stellar testnet)

```bash
npm ci
npm run demo            # about 90 s; `npm run demo -- --fast` skips the one-period wait
```

The demo exits 0 only if every transaction succeeded, the contract refused the
early and the post-cancel charge, and the balances match the contract's
arithmetic. Transaction hashes go to stdout and to `demo-receipt.json`.

## The app

```bash
cp .env.example .env.local    # deployed testnet contract ids, no secrets
npm run dev                   # http://localhost:3000
```

Or use the hosted build: https://mmm-pay.github.io/payflow-frontend/

## Environment variables (all public, none secret)

| Variable | Default in .env.example |
|---|---|
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | `https://soroban-testnet.stellar.org` |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | `Test SDF Network ; September 2015` |
| `NEXT_PUBLIC_PLAN_REGISTRY_ID` | `CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB` |
| `NEXT_PUBLIC_VAULT_ID` | `CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII` |
| `NEXT_PUBLIC_SUBSCRIPTION_ID` | `CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM` |
| `NEXT_PUBLIC_TOKEN_ID` | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (native XLM) |
| `NEXT_PUBLIC_API_URL` | empty: read contract state directly; set it to `http://localhost:8080` when payflow-backend is running |

`npm run demo` reads the same variables and falls back to these defaults.

## Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## Optional: the indexer and API

```bash
git clone https://github.com/MMM-pay/payflow-backend && cd payflow-backend
npm ci && npm run setup && npm run dev     # http://localhost:8080/health
```

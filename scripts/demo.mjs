#!/usr/bin/env node
/**
 * One-command, end-to-end Payflow demo on the public Stellar testnet.
 *
 *   npm run demo            full run, waits one billing period (about 90 s)
 *   npm run demo -- --fast  skips the wait and the second charge
 *
 * It runs the whole pull-payment lifecycle against the contracts that are
 * actually deployed (the ids in .env.example), with fresh Friendbot accounts
 * and no keys of yours:
 *
 *   1. a merchant publishes a 60-second plan          plan_registry.create_plan
 *   2. a subscriber funds the vault and signs a
 *      capped mandate, with one signature             subscription.subscribe_with_deposit
 *   3. an UNRELATED keeper account bills it and
 *      earns the plan's 1% tip                        subscription.charge
 *   4. billing again too early is refused             simulated: Error #306 NotDue
 *   5. after one period, the keeper bills again       subscription.charge
 *   6. the subscriber disputes that charge            subscription.dispute_charge
 *   7. billing a disputed mandate is refused          simulated: Error #378 MandateDisputed
 *   8. the merchant settles it with a refund          subscription.resolve_dispute
 *   9. the subscriber cancels                         subscription.cancel
 *  10. billing a cancelled mandate is refused         simulated: Error #305 MandateNotActive
 *  11. the subscriber withdraws what is left          vault.withdraw
 *
 * Every submitted transaction's hash is printed with a stellar.expert link and
 * written to demo-receipt.json, so each step can be checked on-chain.
 *
 * The contract ids, RPC and passphrase come from the same NEXT_PUBLIC_*
 * variables the app uses (see .env.example); the defaults below are the
 * deployed testnet suite.
 */
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  nativeToScVal,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

export const DEFAULTS = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  passphrase: "Test SDF Network ; September 2015",
  friendbot: "https://friendbot.stellar.org",
  planRegistry: "CAWYEDOVCMOGCATG4GQ6DLDZBDDMEU5IM56UOCU4N4VGLGJVKFH5CWEF",
  vault: "CC4RR234RNXSHADIXUBE5E3P5OJ7MCKXDSZR2FF6HZKIG4UFROHV6GLY",
  subscription: "CAEUOVWVGHNVUR2CY6VZQBDCC44XZSYQWFEGXF6Q2AYT64JSYSYDRSBK",
  token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  app: "https://mmm-pay.github.io/payflow-frontend",
};

/** One XLM in stroops: the native SAC has 7 decimals. */
export const STROOPS_PER_XLM = 10_000_000n;

/** Plan price, deposit and period used by the demo. 60 s is the registry minimum. */
export const DEMO_PLAN = { amount: 1n * STROOPS_PER_XLM, period: 60, maxCharges: 3, keeperBps: 100 };
export const DEMO_DEPOSIT = 5n * STROOPS_PER_XLM;

/** Resolve the demo's configuration from NEXT_PUBLIC_* variables, falling back to testnet. */
export function demoConfig(env = process.env) {
  const pick = (name, fallback) => {
    const value = env[name];
    return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
  };
  return {
    rpcUrl: pick("NEXT_PUBLIC_SOROBAN_RPC_URL", DEFAULTS.rpcUrl),
    passphrase: pick("NEXT_PUBLIC_NETWORK_PASSPHRASE", DEFAULTS.passphrase),
    friendbot: pick("FRIENDBOT_URL", DEFAULTS.friendbot),
    planRegistry: pick("NEXT_PUBLIC_PLAN_REGISTRY_ID", DEFAULTS.planRegistry),
    vault: pick("NEXT_PUBLIC_VAULT_ID", DEFAULTS.vault),
    subscription: pick("NEXT_PUBLIC_SUBSCRIPTION_ID", DEFAULTS.subscription),
    token: pick("NEXT_PUBLIC_TOKEN_ID", DEFAULTS.token),
    app: pick("DEMO_APP_URL", DEFAULTS.app),
  };
}

/** stellar.expert link for a transaction hash on the given network. */
export function explorerTx(hash, passphrase = DEFAULTS.passphrase) {
  const net = passphrase.startsWith("Public Global") ? "public" : "testnet";
  return `https://stellar.expert/explorer/${net}/tx/${hash}`;
}

/** stellar.expert link for a contract id. */
export function explorerContract(id, passphrase = DEFAULTS.passphrase) {
  const net = passphrase.startsWith("Public Global") ? "public" : "testnet";
  return `https://stellar.expert/explorer/${net}/contract/${id}`;
}

/** Stroops (bigint) as a human XLM string with up to 7 decimals. */
export function formatXlm(stroops) {
  const value = BigInt(stroops);
  const sign = value < 0n ? "-" : "";
  const abs = value < 0n ? -value : value;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return `${sign}${whole}${frac ? `.${frac}` : ""} XLM`;
}

/** The contract error number in a simulation or submission failure, or null. */
export function contractErrorCode(message) {
  const match = /Error\(Contract, #(\d+)\)/.exec(String(message));
  return match ? Number(match[1]) : null;
}

/** What one charge pays the merchant, the protocol and the keeper, mirroring the contract's integer math. */
export function splitCharge(amount, feeBps, keeperBps = 0) {
  const fee = (BigInt(amount) * BigInt(feeBps)) / 10_000n;
  const afterFee = BigInt(amount) - fee;
  const tip = (afterFee * BigInt(keeperBps)) / 10_000n;
  return { merchant: afterFee - tip, fee, tip };
}

/** JSON.stringify replacer: contract return values decode to bigint. */
export function jsonBigInt(_key, value) {
  return typeof value === "bigint" ? value.toString() : value;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fund(cfg, keypair) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const res = await fetch(`${cfg.friendbot}?addr=${keypair.publicKey()}`);
    if (res.ok) return;
    const body = await res.text();
    // Friendbot refuses an account it already funded; that is fine.
    if (body.includes("createAccountAlreadyExist")) return;
    if (attempt === 3) throw new Error(`Friendbot failed for ${keypair.publicKey()}: ${res.status} ${body.slice(0, 200)}`);
    await sleep(2_000 * attempt);
  }
}

function addr(value) {
  return new Address(value).toScVal();
}

function u64(value) {
  return nativeToScVal(BigInt(value), { type: "u64" });
}

function u32(value) {
  return nativeToScVal(Number(value), { type: "u32" });
}

function i128(value) {
  return nativeToScVal(BigInt(value), { type: "i128" });
}

function str(value) {
  return nativeToScVal(String(value), { type: "string" });
}

function symbol(value) {
  return nativeToScVal(value, { type: "symbol" });
}

/** `Option::None`. */
const NONE = xdr.ScVal.scvVoid();

async function build(server, cfg, source, contractId, method, args) {
  const account = await server.getAccount(source.publicKey());
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: cfg.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(60)
    .build();
}

/** Simulate a call and return its decoded result, or `{ error, code }` when the contract refuses. */
async function simulate(server, cfg, source, contractId, method, args) {
  const tx = await build(server, cfg, source, contractId, method, args);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) return { error: sim.error, code: contractErrorCode(sim.error) };
  return { value: sim.result ? scValToNative(sim.result.retval) : undefined };
}

/**
 * How long to keep asking for a submitted transaction. It is built with a
 * 60 s time bound, so once this has passed it can no longer be included and
 * is safe to rebuild and resubmit.
 */
const POLL_ATTEMPTS = 75;

/** Where retry notices go; runDemo points it at its own logger. */
let progressLog = () => {};
const SUBMIT_ATTEMPTS = 3;

/**
 * Simulate, sign as `source`, submit and wait. Returns the hash, ledger and decoded return value.
 *
 * A busy public testnet can answer TRY_AGAIN_LATER, or accept a transaction
 * and then drop it, so it is never found. Both are retried with a freshly
 * built transaction (new sequence number and time bound). A transaction that
 * was included and FAILED is never retried: that is a real error.
 */
async function invoke(server, cfg, source, contractId, method, args) {
  const log = progressLog;
  let lastHash = "";
  for (let attempt = 1; attempt <= SUBMIT_ATTEMPTS; attempt += 1) {
    const tx = await build(server, cfg, source, contractId, method, args);
    const prepared = await server.prepareTransaction(tx);
    prepared.sign(source);
    const sent = await server.sendTransaction(prepared);
    lastHash = sent.hash;
    if (sent.status === "ERROR") {
      throw new Error(`${method} was rejected by the RPC: ${JSON.stringify(sent.errorResult ?? sent)}`);
    }
    if (sent.status === "TRY_AGAIN_LATER") {
      log(`   … the network is busy; resubmitting ${method} (attempt ${attempt + 1} of ${SUBMIT_ATTEMPTS})`);
      await sleep(5_000 * attempt);
      continue;
    }
    const done = await server.pollTransaction(sent.hash, { attempts: POLL_ATTEMPTS, sleepStrategy: () => 1_000 });
    if (done.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const value = done.returnValue ? scValToNative(done.returnValue) : undefined;
      return { hash: sent.hash, ledger: done.ledger, value };
    }
    if (done.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`${method} failed on-chain; tx ${sent.hash}`);
    }
    log(`   … ${method} was not included in time; resubmitting (attempt ${attempt + 1} of ${SUBMIT_ATTEMPTS})`);
  }
  throw new Error(`${method} was not included after ${SUBMIT_ATTEMPTS} attempts; last tx ${lastHash}`);
}

async function vaultBalance(server, cfg, source, user) {
  const r = await simulate(server, cfg, source, cfg.vault, "balance", [addr(user), addr(cfg.token)]);
  if ("error" in r) throw new Error(`vault.balance failed: ${r.error}`);
  return BigInt(r.value);
}

async function tokenBalance(server, cfg, source, user) {
  const r = await simulate(server, cfg, source, cfg.token, "balance", [addr(user)]);
  if ("error" in r) throw new Error(`token.balance failed: ${r.error}`);
  return BigInt(r.value);
}

/** Wait until the ledger clock passes `unixSeconds`, using the network's time, not ours. */
async function waitForLedgerTime(server, unixSeconds, log) {
  for (;;) {
    const latest = await server.getLatestLedger();
    const ledger = await server.getLedgers({ startLedger: latest.sequence, pagination: { limit: 1 } });
    const closedAt = Number(ledger.ledgers?.[0]?.ledgerCloseTime ?? 0);
    const remaining = unixSeconds - closedAt;
    if (closedAt > 0 && remaining <= 0) return;
    log(`   … ${remaining > 0 ? remaining : "?"} s until the next charge is due`);
    await sleep(Math.min(Math.max(remaining, 5), 15) * 1_000);
  }
}

export async function runDemo({ fast = false, env = process.env, log = console.log } = {}) {
  const cfg = demoConfig(env);
  progressLog = log;
  const server = new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.rpcUrl.startsWith("http://") });
  const steps = [];
  const record = (step, result) => {
    steps.push({ step, ...result, explorer: result.hash ? explorerTx(result.hash, cfg.passphrase) : undefined });
    if (result.hash) log(`   ✔ ${step}\n     tx ${result.hash}\n     ${explorerTx(result.hash, cfg.passphrase)}`);
    else log(`   ✔ ${step}`);
  };

  log(`Payflow end-to-end demo on ${cfg.passphrase}`);
  log(`  plan_registry ${cfg.planRegistry}\n  vault         ${cfg.vault}\n  subscription  ${cfg.subscription}\n  token (XLM)   ${cfg.token}\n`);

  const merchant = Keypair.random();
  const subscriber = Keypair.random();
  const keeper = Keypair.random();
  log("1) Funding three fresh testnet accounts with Friendbot");
  await Promise.all([merchant, subscriber, keeper].map((k) => fund(cfg, k)));
  log(`   merchant   ${merchant.publicKey()}\n   subscriber ${subscriber.publicKey()}\n   keeper     ${keeper.publicKey()}`);

  const feeBps = Number((await simulate(server, cfg, keeper, cfg.subscription, "fee_bps", [])).value ?? 0);
  const split = splitCharge(DEMO_PLAN.amount, feeBps, DEMO_PLAN.keeperBps);

  /** Bill the mandate as the keeper and check the split the contract reports. */
  const charge = async (label) => {
    const result = await invoke(server, cfg, keeper, cfg.subscription, "charge", [addr(keeper.publicKey()), u64(mandateId)]);
    if (BigInt(result.value.merchant_amount) !== split.merchant || BigInt(result.value.fee) !== split.fee) {
      throw new Error(`unexpected split: ${JSON.stringify(result.value, jsonBigInt)}`);
    }
    record(label, result);
  };
  /** Simulate a charge that the contract must refuse with exactly `code`. */
  const refused = async (code, name) => {
    const r = await simulate(server, cfg, keeper, cfg.subscription, "charge", [addr(keeper.publicKey()), u64(mandateId)]);
    if (r.code !== code) throw new Error(`expected ${name} (#${code}), got ${r.error ?? "success"}`);
    record(`charge refused: Error(Contract, #${code}) ${name} (simulated, nothing submitted)`, {});
  };

  log(`\n2) Merchant publishes a plan: ${formatXlm(DEMO_PLAN.amount)} every ${DEMO_PLAN.period} s, with a 1% tip for whoever bills it`);
  const name = `Full Orbit demo ${new Date().toISOString().slice(0, 16)}`;
  const plan = await invoke(server, cfg, merchant, cfg.planRegistry, "create_plan", [
    addr(merchant.publicKey()),
    xdr.ScVal.scvVec([addr(cfg.token)]), // accepted_tokens
    i128(DEMO_PLAN.amount),
    u64(DEMO_PLAN.period),
    str(name),
    str("Published by npm run demo"), // description
    u32(DEMO_PLAN.keeperBps),
    symbol("general"), // category
    str(""), // terms_uri
    u64(0), // available_until: no end date
    u32(0), // referral_bps
    NONE, // payout: the merchant itself
    u32(0), // max_subscribers: unlimited
    NONE, // retry_window_ledgers
  ]);
  const planId = BigInt(plan.value);
  record(`create_plan → plan #${planId} "${name}"`, plan);

  log(`\n3) Subscriber funds the vault with ${formatXlm(DEMO_DEPOSIT)} and signs a mandate capped at ${DEMO_PLAN.maxCharges} charges, in one transaction`);
  const sub = await invoke(server, cfg, subscriber, cfg.subscription, "subscribe_with_deposit", [
    addr(subscriber.publicKey()),
    u64(planId),
    addr(cfg.token),
    u32(DEMO_PLAN.maxCharges),
    i128(0), // max_total: no separate spend cap
    i128(DEMO_DEPOSIT),
    NONE, // referrer
  ]);
  const mandateId = BigInt(sub.value);
  record(`subscribe_with_deposit → mandate #${mandateId}`, sub);

  log("\n4) An unrelated keeper account bills the mandate (charge is permissionless)");
  const merchantBefore = await tokenBalance(server, cfg, keeper, merchant.publicKey());
  await charge("charge #1 (signed by the keeper, not the merchant)");

  log("\n5) Billing again before the period has passed is refused by the contract");
  await refused(306, "NotDue");

  let charges = 1n;
  if (!fast) {
    log("\n6) Waiting one billing period on the ledger clock, then billing again");
    const mandate = (await simulate(server, cfg, keeper, cfg.subscription, "get_mandate", [u64(mandateId)])).value;
    await waitForLedgerTime(server, Number(mandate.next_charge), log);
    await charge("charge #2");
    charges = 2n;
  } else {
    log("\n6) --fast: skipping the one-period wait and the second charge");
  }
  const received = (await tokenBalance(server, cfg, keeper, merchant.publicKey())) - merchantBefore;

  log("\n7) Subscriber disputes the last charge; nothing more can be billed until it is settled");
  record("dispute_charge", await invoke(server, cfg, subscriber, cfg.subscription, "dispute_charge", [
    addr(subscriber.publicKey()),
    u64(mandateId),
  ]));
  await refused(378, "MandateDisputed");

  const refund = split.merchant / 2n;
  log(`\n8) Merchant settles the dispute by refunding half of it, ${formatXlm(refund)}, straight to the subscriber's wallet`);
  record("resolve_dispute", await invoke(server, cfg, merchant, cfg.subscription, "resolve_dispute", [
    addr(merchant.publicKey()),
    u64(mandateId),
    i128(refund),
  ]));
  const settled = (await simulate(server, cfg, keeper, cfg.subscription, "get_mandate", [u64(mandateId)])).value;

  log("\n9) Subscriber cancels; the mandate can never be billed again");
  record("cancel", await invoke(server, cfg, subscriber, cfg.subscription, "cancel", [
    addr(subscriber.publicKey()),
    u64(mandateId),
  ]));
  await refused(305, "MandateNotActive");

  log("\n10) Subscriber withdraws everything left in the vault");
  const left = await vaultBalance(server, cfg, subscriber, subscriber.publicKey());
  record(`vault.withdraw ${formatXlm(left)}`, await invoke(server, cfg, subscriber, cfg.vault, "withdraw", [
    addr(subscriber.publicKey()),
    addr(cfg.token),
    i128(left),
  ]));

  const expected = split.merchant * charges;
  const expectedLeft = DEMO_DEPOSIT - DEMO_PLAN.amount * charges;
  log("\nResult");
  log(`   each ${formatXlm(DEMO_PLAN.amount)} charge: ${formatXlm(split.merchant)} merchant, ${formatXlm(split.fee)} protocol (${feeBps} bps), ${formatXlm(split.tip)} keeper`);
  log(`   merchant received ${formatXlm(received)} (expected ${formatXlm(expected)} = ${charges} × ${formatXlm(split.merchant)})`);
  log(`   refund recorded on the mandate: ${formatXlm(settled.refunded)} (expected ${formatXlm(refund)})`);
  log(`   subscriber withdrew ${formatXlm(left)} (expected ${formatXlm(expectedLeft)})`);
  if (received !== expected || left !== expectedLeft || BigInt(settled.refunded) !== refund) {
    throw new Error("balances do not match the contract's arithmetic");
  }

  const receipt = {
    network: cfg.passphrase,
    ranAt: new Date().toISOString(),
    contracts: { planRegistry: cfg.planRegistry, vault: cfg.vault, subscription: cfg.subscription, token: cfg.token },
    accounts: { merchant: merchant.publicKey(), subscriber: subscriber.publicKey(), keeper: keeper.publicKey() },
    planId: planId.toString(),
    mandateId: mandateId.toString(),
    feeBps,
    merchantReceivedStroops: received.toString(),
    disputeRefundStroops: refund.toString(),
    withdrawnStroops: left.toString(),
    steps,
    app: {
      plan: `${cfg.app}/subscribe/?plan=${planId}`,
      merchant: `${cfg.app}/merchant/`,
    },
  };
  await writeFile("demo-receipt.json", `${JSON.stringify(receipt, jsonBigInt, 2)}\n`);
  log(`\nAll checks passed. Receipt written to demo-receipt.json`);
  log(`Open the plan in the app:  ${receipt.app.plan}`);
  return receipt;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  runDemo({ fast: process.argv.includes("--fast") }).catch((error) => {
    console.error(`\nDemo failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}

import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { Mandate, Plan, SignXdr } from "./payflow-core";

/**
 * Typed bindings for the deployed Payflow contracts.
 *
 * The shape follows `stellar contract bindings typescript`: every method names
 * the contract it belongs to and encodes its arguments with `arg`, so a wrong
 * ScVal type is caught here instead of by the network at submission time.
 * `payflow.ts` supplies the RPC read/write implementation and the per-session
 * behaviour (such as the plan cache); this module only describes the contract
 * interface.
 */

/**
 * The record types the contracts return. Re-exported from `payflow-core` so
 * the bindings and the rest of the contract layer share one definition.
 */
export type { Mandate, Plan, SignXdr };

/** Encoders for the ScVal types the contracts take. */
export const arg = {
  address: (v: string): xdr.ScVal => new Address(v).toScVal(),
  u64: (v: number | bigint): xdr.ScVal => nativeToScVal(v, { type: "u64" }),
  u32: (v: number): xdr.ScVal => nativeToScVal(v, { type: "u32" }),
  i128: (v: bigint): xdr.ScVal => nativeToScVal(v, { type: "i128" }),
  bool: (v: boolean): xdr.ScVal => nativeToScVal(v, { type: "bool" }),
  string: (v: string): xdr.ScVal => nativeToScVal(v, { type: "string" }),
  symbol: (v: string): xdr.ScVal => nativeToScVal(v, { type: "symbol" }),
  vec: (items: xdr.ScVal[]): xdr.ScVal => xdr.ScVal.scvVec(items),
  /** A contract struct: a map whose keys are symbols in sorted order. */
  struct: (fields: Record<string, xdr.ScVal>): xdr.ScVal =>
    xdr.ScVal.scvMap(
      Object.keys(fields)
        .sort()
        .map((key) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val: fields[key]! })),
    ),
  /** `Option<T>`: the value itself, or void for `None`. */
  option: (v: xdr.ScVal | null | undefined): xdr.ScVal => v ?? xdr.ScVal.scvVoid(),
};

export type ContractScope = "plan_registry" | "vault" | "subscription";

export interface CreatePlanParams {
  token: string;
  amount: bigint;
  period: number;
  name: string;
  /** Free trial in seconds; 0 or absent means none. */
  trial?: number;
}

export interface SchedulePlanParams extends CreatePlanParams {
  /** Unix seconds at which the plan starts accepting subscribers. */
  activate_at: bigint;
}

/** Category recorded for plans published from this app. */
const PLAN_CATEGORY = "general";

interface ReadMethod<A extends readonly unknown[], T> {
  readonly kind: "read";
  readonly method: string;
  readonly scope: ContractScope;
  readonly encode: (...args: A) => xdr.ScVal[];
  /** Phantom field that carries the decoded result type. */
  readonly result?: T;
}

interface WriteMethod<A extends readonly unknown[]> {
  readonly kind: "write";
  readonly method: string;
  readonly scope: ContractScope;
  readonly encode: (source: string, ...args: A) => xdr.ScVal[];
}

function readMethod<A extends readonly unknown[], T>(
  method: string,
  scope: ContractScope,
  encode: (...args: A) => xdr.ScVal[],
): ReadMethod<A, T> {
  return { kind: "read", method, scope, encode };
}

function writeMethod<A extends readonly unknown[]>(
  method: string,
  scope: ContractScope,
  encode: (source: string, ...args: A) => xdr.ScVal[],
): WriteMethod<A> {
  return { kind: "write", method, scope, encode };
}

type AnyMethod = ReadMethod<never[], unknown> | WriteMethod<never[]>;

type CallOf<M> = M extends ReadMethod<infer A, infer T>
  ? (source: string, ...args: A) => Promise<T>
  : M extends WriteMethod<infer A>
    ? (source: string, sign: SignXdr, ...args: A) => Promise<string>
    : never;

export type Client<M> = {
  [K in keyof M]: CallOf<M[K]>;
};

/** The RPC implementation the bindings call through. */
export interface ContractRuntime {
  read<T>(
    contractId: string,
    method: string,
    source: string,
    args: xdr.ScVal[],
  ): Promise<T>;
  write(
    contractId: string,
    method: string,
    source: string,
    sign: SignXdr,
    args: xdr.ScVal[],
  ): Promise<string>;
}

/**
 * Turn a method table into callable functions.
 *
 * Reads are called as `(source, ...args)` and writes as
 * `(source, sign, ...args)`, matching the wrappers the pages already import.
 */
export function createClient<M extends Record<string, AnyMethod>>(
  methods: M,
  runtime: ContractRuntime,
  contractId: (scope: ContractScope) => string,
): Client<M> {
  const client: Record<string, unknown> = {};

  for (const [name, method] of Object.entries(methods) as [string, AnyMethod][]) {
    if (method.kind === "read") {
      const encode = method.encode as (...args: unknown[]) => xdr.ScVal[];
      client[name] = (source: string, ...args: unknown[]) =>
        runtime.read(contractId(method.scope), method.method, source, encode(...args));
    } else {
      const encode = method.encode as (
        source: string,
        ...args: unknown[]
      ) => xdr.ScVal[];
      client[name] = (source: string, sign: SignXdr, ...args: unknown[]) =>
        runtime.write(
          contractId(method.scope),
          method.method,
          source,
          sign,
          encode(source, ...args),
        );
    }
  }

  return client as Client<M>;
}

export const planRegistryMethods = {
  getPlan: readMethod<[planId: number | bigint], Plan>(
    "get_plan",
    "plan_registry",
    (planId) => [arg.u64(planId)],
  ),
  /**
   * Publish one plan. This goes through the registry's batch entry point,
   * `create_plans`, because it is the only one that takes the trial length, so
   * a plan with a trial is published complete, with one signature.
   */
  createPlan: writeMethod<[params: CreatePlanParams]>(
    "create_plans",
    "plan_registry",
    (source, params) => [
      arg.address(source),
      arg.vec([
        arg.struct({
          accepted_tokens: arg.vec([arg.address(params.token)]),
          allow_partial_charge: arg.bool(false),
          amount: arg.i128(params.amount),
          available_until: arg.u64(0),
          categories: arg.vec([]),
          category: arg.symbol(PLAN_CATEGORY),
          description: arg.string(""),
          fee_bps: arg.option(null),
          keeper_bps: arg.u32(0),
          max_subscribers: arg.u32(0),
          name: arg.string(params.name),
          payout: arg.option(null),
          period: arg.u64(params.period),
          referral_bps: arg.u32(0),
          retry_window_ledgers: arg.option(null),
          setup_fee: arg.i128(0n),
          terms_uri: arg.string(""),
          trial_period_secs: arg.u64(params.trial ?? 0),
        }),
      ]),
    ],
  ),
  /** Free trial of a plan in seconds. Kept beside the plan, not inside it. */
  planTrialPeriod: readMethod<[planId: number | bigint], bigint>(
    "plan_trial_period",
    "plan_registry",
    (planId) => [arg.u64(planId)],
  ),
  /** The ledger from which a plan accepts subscribers. */
  setPlanActivationLedger: writeMethod<[planId: number | bigint, ledger: number]>(
    "set_plan_activation_ledger",
    "plan_registry",
    (source, planId, ledger) => [arg.address(source), arg.u64(planId), arg.u32(ledger)],
  ),
  setPlanActive: writeMethod<[planId: number | bigint, active: boolean]>(
    "set_plan_active",
    "plan_registry",
    (source, planId, active) => [
      arg.address(source),
      arg.u64(planId),
      arg.bool(active),
    ],
  ),
  deactivatePage: writeMethod<[start: number, limit: number]>(
    "deactivate_page",
    "plan_registry",
    (source, start, limit) => [
      arg.address(source),
      arg.u32(start),
      arg.u32(limit),
    ],
  ),
  merchantPlanCount: readMethod<[merchant: string], number>(
    "merchant_plan_count",
    "plan_registry",
    (merchant) => [arg.address(merchant)],
  ),
  merchantPlans: readMethod<
    [merchant: string, start: number, limit: number],
    bigint[]
  >("merchant_plans", "plan_registry", (merchant, start, limit) => [
    arg.address(merchant),
    arg.u32(start),
    arg.u32(limit),
  ]),
  /** Plans are numbered from 1, so this minus one is how many exist. */
  nextPlanId: readMethod<[], bigint>(
    "next_plan_id",
    "plan_registry",
    () => [],
  ),
  /** Rename a plan. Open mandates keep the name they were opened with. */
  setPlanName: writeMethod<[planId: number | bigint, name: string]>(
    "set_plan_name",
    "plan_registry",
    (source, planId, name) => [
      arg.address(source),
      arg.u64(planId),
      arg.string(name),
    ],
  ),
  /** A merchant profile, or the registry error ProfileNotFound (#108). */
  getProfile: readMethod<[merchant: string], { name?: unknown; url?: unknown }>(
    "profile",
    "plan_registry",
    (merchant) => [arg.address(merchant)],
  ),
  setProfile: writeMethod<[name: string, url: string]>(
    "set_profile",
    "plan_registry",
    (source, name, url) => [
      arg.address(source),
      arg.string(name),
      arg.string(url),
    ],
  ),
};

export const vaultMethods = {
  vaultBalance: readMethod<[user: string, token: string], bigint>(
    "balance",
    "vault",
    (user, token) => [arg.address(user), arg.address(token)],
  ),
  deposit: writeMethod<[token: string, amount: bigint]>(
    "deposit",
    "vault",
    (source, token, amount) => [
      arg.address(source),
      arg.address(token),
      arg.i128(amount),
    ],
  ),
  withdraw: writeMethod<[token: string, amount: bigint]>(
    "withdraw",
    "vault",
    (source, token, amount) => [
      arg.address(source),
      arg.address(token),
      arg.i128(amount),
    ],
  ),
  /**
   * Fund another account's vault. The contract only accepts this from the
   * operator the subscriber has designated with `set_operator`; anyone else
   * gets NotOperator (#228), so check `vaultSupportsDepositFor` first.
   */
  depositFor: writeMethod<[recipient: string, token: string, amount: bigint]>(
    "deposit_for",
    "vault",
    (source, recipient, token, amount) => [
      arg.address(source),
      arg.address(recipient),
      arg.address(token),
      arg.i128(amount),
    ],
  ),
};

export const subscriptionMethods = {
  // Open mandates on a plan, for its seat limit.
  planSubscriberCount: readMethod<[planId: number | bigint], number>(
    "plan_subscriber_count",
    "subscription",
    (planId) => [arg.u64(planId)],
  ),
  getMandate: readMethod<[mandateId: number | bigint], Mandate>(
    "get_mandate",
    "subscription",
    (mandateId) => [arg.u64(mandateId)],
  ),
  /**
   * The protocol's current fee, in basis points. Read live rather than hardcoded
   * so a merchant previewing a fee split sees the rate their subscribers will
   * actually be charged: the contract freezes `fee_bps` into each mandate at
   * subscribe time, but an admin can change it between mandates.
   */
  feeBps: readMethod<[], number>("fee_bps", "subscription", () => []),
  // Index getters are paged: at most MAX_PAGE ids per call, oldest first.
  subscriberMandateCount: readMethod<[subscriber: string], number>(
    "subscriber_mandate_count",
    "subscription",
    (subscriber) => [arg.address(subscriber)],
  ),
  subscriberMandates: readMethod<
    [subscriber: string, start: number, limit: number],
    bigint[]
  >("subscriber_mandates", "subscription", (subscriber, start, limit) => [
    arg.address(subscriber),
    arg.u32(start),
    arg.u32(limit),
  ]),
  merchantMandateCount: readMethod<[merchant: string], number>(
    "merchant_mandate_count",
    "subscription",
    (merchant) => [arg.address(merchant)],
  ),
  merchantMandates: readMethod<
    [merchant: string, start: number, limit: number],
    bigint[]
  >("merchant_mandates", "subscription", (merchant, start, limit) => [
    arg.address(merchant),
    arg.u32(start),
    arg.u32(limit),
  ]),
  isDue: readMethod<[mandateId: number | bigint], boolean>(
    "is_due",
    "subscription",
    (mandateId) => [arg.u64(mandateId)],
  ),
  /**
   * Open a mandate on a plan, paying in `token`. `maxCharges` 0 keeps it
   * open-ended. The app does not offer the contract's separate total-spend
   * cap, so `max_total` is 0 (none).
   */
  subscribe: writeMethod<
    [planId: number | bigint, token: string, maxCharges: number, referrer?: string]
  >("subscribe", "subscription", (source, planId, token, maxCharges, referrer) => [
    arg.address(source),
    arg.u64(planId),
    arg.address(token),
    arg.u32(maxCharges),
    arg.i128(0n),
    arg.option(referrer ? arg.address(referrer) : null),
  ]),
  /** Fund the vault and open the mandate in one transaction, one signature. */
  subscribeWithDeposit: writeMethod<
    [planId: number | bigint, token: string, maxCharges: number, deposit: bigint, referrer?: string]
  >(
    "subscribe_with_deposit",
    "subscription",
    (source, planId, token, maxCharges, deposit, referrer) => [
      arg.address(source),
      arg.u64(planId),
      arg.address(token),
      arg.u32(maxCharges),
      arg.i128(0n),
      arg.i128(deposit),
      arg.option(referrer ? arg.address(referrer) : null),
    ],
  ),
  cancel: writeMethod<[mandateId: number | bigint]>(
    "cancel",
    "subscription",
    (source, mandateId) => [arg.address(source), arg.u64(mandateId)],
  ),
  /**
   * `upgrade(subscriber, mandate_id, new_plan_id)`: moves an open
   * mandate onto another plan of the same merchant and token. The contract
   * collects the prorated difference for the rest of the current cycle and
   * leaves `next_charge` unchanged (payflow-contract docs/plan-changes.md).
   */
  upgrade: writeMethod<[mandateId: number | bigint, newPlanId: number | bigint]>(
    "upgrade",
    "subscription",
    (source, mandateId, newPlanId) => [
      arg.address(source),
      arg.u64(mandateId),
      arg.u64(newPlanId),
    ],
  ),
  /**
   * Change the charge cap. The contract rejects one below `charges_made`, so
   * callers validate before submitting.
   */
  setMaxCharges: writeMethod<[mandateId: number | bigint, maxCharges: number | bigint]>(
    "set_max_charges",
    "subscription",
    (source, mandateId, maxCharges) => [
      arg.address(source),
      arg.u64(mandateId),
      arg.u32(Number(maxCharges)),
    ],
  ),
  /** Merchant side: permanently stop billing one of the merchant's mandates. */
  endMandate: writeMethod<[mandateId: number | bigint]>(
    "end_mandate",
    "subscription",
    (source, mandateId) => [arg.address(source), arg.u64(mandateId)],
  ),
  setPaused: writeMethod<[mandateId: number | bigint, paused: boolean]>(
    "set_paused",
    "subscription",
    // set_paused(subscriber, mandate_id, paused): the subscriber authorises
    // the change, so its address is the first argument on every deployed
    // version. Omitting it fails on-chain with Error(WasmVm, UnexpectedSize).
    (source, mandateId, paused) => [arg.address(source), arg.u64(mandateId), arg.bool(paused)],
  ),
  /** Subscriber side: pause billing until a point in time. */
  pauseUntil: writeMethod<[mandateId: number | bigint, untilUnixSeconds: number]>(
    "pause_until",
    "subscription",
    (source, mandateId, untilUnixSeconds) => [
      arg.address(source),
      arg.u64(mandateId),
      arg.u64(untilUnixSeconds),
    ],
  ),
  /**
   * Merchant side: discount the next `discountCharges` charges of a mandate by
   * a rate in basis points. A discount can only lower the price.
   */
  setDiscount: writeMethod<
    [mandateId: number | bigint, discountBps: number, discountCharges: number]
  >("attach_discount", "subscription", (source, mandateId, discountBps, discountCharges) => [
    arg.address(source),
    arg.u64(mandateId),
    arg.u32(discountBps),
    arg.u32(discountCharges),
  ]),
  /**
   * Permissionless: anyone may settle a due mandate. The caller signs only to
   * receive the plan's keeper tip, if it has one.
   */
  charge: writeMethod<[mandateId: number | bigint]>(
    "charge",
    "subscription",
    (source, mandateId) => [arg.address(source), arg.u64(mandateId)],
  ),
  /**
   * Merchant side: return money to the subscriber from the merchant's wallet.
   * Capped by the contract at what the merchant received for this mandate.
   */
  refund: writeMethod<[mandateId: number | bigint, amount: bigint]>(
    "refund",
    "subscription",
    (source, mandateId, amount) => [
      arg.address(source),
      arg.u64(mandateId),
      arg.i128(amount),
    ],
  ),
  /**
   * Subscriber side: offer this mandate to another wallet, which must accept.
   * `position` is where the mandate sits in the caller's `subscriber_mandates`.
   */
  transferMandate: writeMethod<
    [mandateId: number | bigint, newSubscriber: string, position: number]
  >(
    "propose_mandate_owner",
    "subscription",
    (source, mandateId, newSubscriber, position) => [
      arg.address(source),
      arg.u64(mandateId),
      arg.address(newSubscriber),
      arg.u32(position),
    ],
  ),
  /** New wallet side: accept a mandate that was offered to the caller. */
  acceptMandateTransfer: writeMethod<[mandateId: number | bigint]>(
    "accept_mandate_owner",
    "subscription",
    (source, mandateId) => [arg.address(source), arg.u64(mandateId)],
  ),
};

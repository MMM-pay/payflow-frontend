/**
 * The parts of the contract layer that need no Stellar SDK: the types, the
 * limits the contracts enforce, the mandate readers and the error tables.
 *
 * They live apart from `payflow.ts` because importing that module pulls the
 * SDK (~570 kB) into a page's first-load bundle, and most pages only need a
 * constant or a decoded error message. `payflow.ts` re-exports everything
 * here, so existing callers and tests keep one import site.
 */
import { mandateStatus } from "./mandate-status";
import { MIN_PERIOD_MESSAGE } from "./period";
import { isSignatureRejection, SIGNATURE_CANCELLED_MESSAGE } from "./signature-error";
// StrKey is a self-contained checksum helper: importing it does not pull the
// RPC client or the transaction builder into a page's bundle.
// `/base` is the SDK without the RPC client or transaction builder: StrKey is
// a self-contained checksum helper, so importing it must not cost a bundle.
import { StrKey } from "@stellar/stellar-sdk/base";
import { observeUnknownContractError } from "./contract-compat";

export { mandateStatus };

/** Previews the described operation, then signs its transaction XDR after approval. */
export type SignXdr = (
  xdrString: string,
  description: string,
) => Promise<string>;

/**
 * Maps the contracterror codes from payflow-contract onto readable text.
 *
 * Every entry mirrors a `#[contracterror]` variant in that repository's
 * `contracts/<name>/src/error.rs` (named in the comment). A code means different
 * things in different contracts, so never reuse a sentence across scopes
 * without checking the variant.
 */
const ERRORS: Record<string, Record<number, string>> = {
  plan_registry: {
    101: "The plan registry is already set up.", // AlreadyInitialized
    102: "The plan registry has not been set up yet.", // NotInitialized
    103: "That plan does not exist.", // PlanNotFound
    104: "You do not own that plan.", // NotPlanOwner
    105: "Amount must be greater than zero.", // InvalidAmount
    // Shared with the publish form's pre-flight check: a merchant who is told
    // "at least 60 seconds" by the form and sees the same words if they
    // somehow reach the simulation is not being given two different rules.
    106: MIN_PERIOD_MESSAGE, // InvalidPeriod
    107: "That plan name is too long.", // NameTooLong
    108: "That merchant has not set up a profile yet.", // ProfileNotFound
    109: "That profile name is too long.", // ProfileNameTooLong
    110: "That profile URL is too long.", // ProfileUrlTooLong
    116: "That plan name is too long.", // PlanNameTooLong
    119: "That price is below the smallest amount a plan can charge.", // AmountTooLow
    127: "That address cannot be used here.", // InvalidAddress
    128: "That token cannot be used for a plan.", // InvalidToken
    143: "That plan was deleted by its merchant.", // PlanSoftDeleted
    144: "Choose a start time in the future.", // InvalidActivationLedger
  },
  vault: {
    201: "The vault is already set up.", // AlreadyInitialized
    202: "The vault has not been set up yet.", // NotInitialized
    203: "Amount must be greater than zero.", // InvalidAmount
    204: "Not enough balance in your vault.", // InsufficientBalance
    205: "The vault is not wired to a subscription contract yet.", // SubscriptionNotSet
    206: "The vault does not accept that token.", // TokenNotAllowed
    207: "That deposit would go over the vault's deposit cap.", // DepositCapExceeded
    212: "That would go over the vault's spending limit.", // SpendLimitExceeded
    215: "Too many vault operations in one minute. Wait a moment and try again.", // RateLimitExceeded
    217: "That address cannot be used here.", // ZeroAddress
    222: "That address cannot be used here.", // InvalidAddress
    227: "That would leave the vault below its minimum balance.", // BelowMinBalance
    228: "The owner of that vault has not chosen you to fund it.", // NotOperator
    235: "The vault is paused. Try again later.", // Paused
  },
  subscription: {
    301: "The subscription contract is already set up.", // AlreadyInitialized
    302: "The subscription contract has not been set up yet.", // NotInitialized
    303: "That subscription does not exist.", // MandateNotFound
    304: "You are not the subscriber on this mandate.", // NotSubscriber
    305: "This subscription is not active.", // MandateNotActive
    306: "This subscription is not due yet.", // NotDue
    307: "That plan is no longer accepting subscribers.", // PlanInactive
    308: "That protocol fee is above the 10% ceiling.", // FeeTooHigh
    309: "This subscription has reached its charge limit.", // MaxChargesReached
    310: "That charge limit is not valid.", // InvalidMaxCharges
    311: "Only the merchant on this subscription can end it.", // NotMerchant
    313: "Choose a resume date in the future.", // InvalidUntil
    314: "You cannot refund more than this subscription has paid you.", // RefundExceedsReceived
    315: "Amount must be greater than zero.", // InvalidAmount
    316: "You can only change to a plan priced in the same token.", // DifferentToken
    317: "You can only change to a plan from the same merchant.", // DifferentMerchant
    330: "This subscription has not been offered to another wallet.", // NoPendingTransfer
    331: "This subscription was offered to a different wallet.", // NotProposedOwner
    332: "This subscription already belongs to that wallet.", // SameSubscriber
    334: "This plan is full. No seats are available.", // PlanFull
    336: "That plan does not exist.", // PlanNotFound
    337: "The vault refused the payment. Check the vault balance and try again.", // VaultCallFailed
    338: "The merchant has paused charging for this plan.", // PlanChargesPaused
    339: "The protocol is paused. Try again later.", // ProtocolPaused
    347: "That address cannot be used here.", // InvalidAddress
    349: "A discount cannot be 100% or more.", // InvalidDiscount
    350: "This subscription lapsed because its grace period ran out.", // MandatePastDue
    358: "This plan has a minimum commitment that has not been met yet.", // MinimumCommitmentNotMet
    359: "The vault does not hold enough to cover the first charge.", // InsufficientBalance
    360: "This plan does not accept that token.", // TokenNotAccepted
    372: "This subscription has not started yet.", // NotYetActive
    373: "This plan is closed to new subscriptions.", // PlanExpired
    375: "This plan is not open for subscriptions yet.", // PlanNotYetActive
    376: "This charge would go over the subscription's spending limit.", // SpendLimitExceeded
    378: "This subscription has an open dispute, so it cannot be charged.", // MandateDisputed
  },
};

/**
 * The codes above, by contract: the ones a user of this app can run into. The
 * test in `test/contract-errors.test.ts` asserts that each exists in the
 * contract's own error enum and has a sentence.
 *
 * Codes are the `#[contracterror]` discriminants. Each contract owns a range
 * of one hundred, so a code says which contract raised it even when the error
 * came through a cross-contract call.
 */
export const CONTRACT_ERROR_CODES: Record<string, readonly number[]> = Object.fromEntries(
  Object.entries(ERRORS).map(([scope, messages]) => [scope, Object.keys(messages).map(Number)]),
);

/** The contract that owns an error code, or null when it is in no known range. */
export function contractErrorScope(code: number): keyof typeof CONTRACT_ERROR_CODES | null {
  if (code >= 100 && code < 200) return "plan_registry";
  if (code >= 200 && code < 300) return "vault";
  if (code >= 300 && code < 400) return "subscription";
  return null;
}

/**
 * Exported for tests: the message `decodeContractError` would produce for a
 * given contract scope and code, without going through the RPC error text.
 * Returns undefined when the code has no entry in `ERRORS`.
 */
export function contractErrorMessage(
  scope: keyof typeof CONTRACT_ERROR_CODES,
  code: number,
): string | undefined {
  return ERRORS[scope]?.[code];
}

/** Wording for codes that mean something more specific in one method. */
export const METHOD_ERRORS: Record<string, Record<number, string>> = {
  charge: {
    204: "The subscriber's vault does not hold enough to cover this charge.",
    337: "The subscriber's vault does not hold enough to cover this charge.",
  },
  subscribe_with_deposit: {
    337: "The deposit failed. Check that your wallet holds enough and try again.",
  },
  set_max_charges: {
    310: "The new cap cannot be below the number of charges already made.",
  },
  refund: {
    311: "Only the merchant on this subscription can refund it.",
  },
};

/**
 * Exported for tests: a wrong code-to-message mapping shows a user the wrong
 * reason their payment failed, which is a correctness bug rather than copy.
 */
export function decodeContractError(error: unknown, method: string): string {
  if (isSignatureRejection(error)) return SIGNATURE_CANCELLED_MESSAGE;
  const text =
    typeof error === "string" ? error : ((error as Error)?.message ?? String(error));
  const match = /Error\(Contract, #(\d+)\)/.exec(text);
  if (match?.[1]) {
    const code = Number(match[1]);
    const scope = contractErrorScope(code);
    const known = METHOD_ERRORS[method]?.[code] ?? (scope && ERRORS[scope]?.[code]);
    if (known) return known;
    // An unmapped variant usually means the contract was updated after this
    // build. The message stays actionable, and the page adds a version notice.
    observeUnknownContractError(scope ?? "subscription", code);
    return `${method} failed with contract error #${code}.`;
  }
  if (/account not found/i.test(text)) {
    return "That account does not exist on testnet yet. Fund it with Friendbot first.";
  }
  // An empty or non-descriptive message must never reach the UI: pages render
  // errors with `{error && ...}`, so returning "" would fail the operation
  // silently and leave the user with no feedback at all.
  const trimmed = text.trim();
  if (!trimmed || trimmed === "[object Object]" || trimmed === "undefined") {
    return `${method} failed for an unknown reason. Check your wallet and try again.`;
  }
  return trimmed;
}

/**
 * Mirrors MAX_NAME_LEN in the plan-registry contract, which bounds the name in
 * BYTES. UTF-8 means a name can be under this many characters and still over
 * the limit, so callers must measure encoded length, not `String.length`.
 */
export const MAX_NAME_LEN = 64;

/** Encoded byte length of a plan name, as the contract counts it. */
export function nameByteLength(name: string): number {
  return new TextEncoder().encode(name).length;
}

export interface Plan {
  id: bigint;
  merchant: string;
  name: string;
  token: string;
  amount: bigint;
  period: bigint;
  active: boolean;
  /**
   * Free trial in seconds, 0 meaning none. The registry stores it beside the
   * plan, so `payflow.getPlan` adds it. Absent when that read failed, which is
   * not the same as "no trial".
   */
  trial?: bigint;
  /** Unix seconds after which the plan takes no new subscribers; 0 is never. */
  available_until?: bigint;
  /** Seat limit; 0 means unlimited. */
  max_subscribers?: number;
}

/** `get_plan` as the registry returns it, before `planFromContract`. */
export interface ContractPlan extends Omit<Plan, "token" | "trial"> {
  accepted_tokens: string[];
}

/**
 * The app prices a plan in one token, and publishes plans that accept exactly
 * one, so `token` is the first accepted token.
 */
export function planFromContract(raw: ContractPlan, trial?: bigint): Plan {
  return {
    ...raw,
    token: raw.accepted_tokens[0] ?? "",
    ...(trial === undefined ? {} : { trial }),
  };
}

/** Mirrors MAX_PAGE in the contracts: the most ids an index call returns. */
export const MAX_PAGE = 50;

export interface Mandate {
  id: bigint;
  subscriber: string;
  plan_id: bigint;
  merchant: string;
  token: string;
  amount: bigint;
  period: bigint;
  next_charge: bigint;
  last_charge: bigint;
  charges_made: number;
  max_charges: number;
  fee_bps: number;
  /**
   * The discount the merchant set on this mandate, in basis points.
   *
   * Optional on purpose: payflow-contract#37 has not shipped, so a contract
   * built before it returns a `Mandate` map without these keys. Absent means
   * "this contract cannot say", which is not the same as "no discount" — see
   * `supportsDiscounts` in `lib/discount`.
   */
  discount_bps?: number;
  /** How many charges the discount covers. */
  discount_charges?: number;
  /** How many of those charges have been settled. */
  discount_charges_made?: number;
  /**
   * A `#[contracttype]` enum variant without data is encoded as a vector
   * holding its name, so this decodes as `["Active"]`, not `"Active"`. Use
   * `mandateStatus` to read it.
   */
  status: string | string[];
  /**
   * The trial frozen into the mandate at subscribe time, from
   * payflow-contract#9. Optional for the same reason as `Plan.trial`.
   */
  trial?: bigint;
  /**
   * When a paused mandate resumes, from payflow-contract#41. Optional because
   * the deployed contract predates it: a mandate decoded without the key means
   * that contract cannot service a pause-until, and the UI hides the control
   * rather than building a transaction the contract would reject.
   */
  pause_until?: bigint;
  /**
   * When a past-due mandate's grace period ends, from payflow-contract#34.
   * Optional because the deployed contract predates it.
   */
  past_due_until?: bigint;
  /**
   * The net amount the merchant received that can be refunded to the subscriber,
   * from payflow-contract#36. Optional because the deployed contract predates it.
   */
  refundable_amount?: bigint;
  /**
   * The address a subscriber has proposed to take over this mandate, from
   * payflow-contract#68. Optional because the deployed contract predates it:
   * a mandate decoded without the key means that contract cannot service a
   * transfer, and the UI hides the control rather than building a
   * transaction the contract would reject.
   */
  pending_subscriber?: string;


}

/** The fields of `get_mandate` that `mandateFromContract` derives others from. */
export interface ContractMandate extends Mandate {
  paused_until: bigint;
  keeper_bps: number;
  referral_bps: number;
  referrer?: string | null;
  refunded: bigint;
  total_spent: bigint;
}

/**
 * What the merchant can still refund: what it received for this mandate, less
 * earlier refunds. Mirrors the contract's integer math (fee first, then the
 * keeper tip and referral out of the rest). It rounds once, on the total, where
 * the contract rounds every charge, so it can be a few stroops too low but never
 * offers more than was received.
 */
function refundableAmount(m: ContractMandate): bigint {
  const bps = 10_000n;
  const gross = m.total_spent - (m.total_spent * BigInt(m.fee_bps)) / bps;
  const tip = (gross * BigInt(m.keeper_bps)) / bps;
  const referral = m.referrer ? (gross * BigInt(m.referral_bps)) / bps : 0n;
  const left = gross - tip - referral - m.refunded;
  return left > 0n ? left : 0n;
}

/** Add the names the app uses to a mandate read from the contract. */
export function mandateFromContract(raw: ContractMandate): Mandate {
  return {
    ...raw,
    pause_until: raw.paused_until,
    refundable_amount: refundableAmount(raw),
    // `discount_charges` counts down as charges settle, so none of what is
    // left has been used.
    discount_charges_made: 0,
  };
}

/**
 * When a mandate resumes, or null when the contract does not report it.
 *
 * A contract built before payflow-contract#41 decodes without `pause_until`,
 * so its absence *is* the capability signal: there is no method to probe and
 * no version to guess at, and treating null as "no such feature" hides the
 * date picker exactly when the contract cannot service it. Read through this
 * helper rather than the raw field because contract state carries a bigint
 * while an indexer row carries a number.
 */
export function mandatePauseUntil(mandate: unknown): number | null {
  const value = (mandate as { pause_until?: unknown } | null | undefined)?.pause_until;
  const seconds =
    typeof value === "bigint"
      ? Number(value)
      : typeof value === "number"
        ? value
        : Number.NaN;
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Whether a mandate is past due (vault could not cover a due charge).
 *
 * Proposed in payflow-contract#34. A contract built before that change decodes
 * without the `PastDue` status variant, so this returns false — the UI hides
 * the past-due badge and notice rather than guessing at support.
 */
export function mandateIsPastDue(mandate: unknown): boolean {
  const status = (mandate as { status?: unknown } | null | undefined)?.status;
  return mandateStatus(status) === "PastDue";
}

/**
 * When the past-due grace period ends, or null when the contract does not
 * report it or the mandate is not past due.
 *
 * Proposed in payflow-contract#34 as `past_due_until`. Absent means the
 * contract cannot say, which the UI treats as "no grace period visible".
 */
export function mandatePastDueUntil(mandate: unknown): number | null {
  const value = (mandate as { past_due_until?: unknown } | null | undefined)?.past_due_until;
  const seconds =
    typeof value === "bigint"
      ? Number(value)
      : typeof value === "number"
        ? value
        : Number.NaN;
  return Number.isFinite(seconds) ? seconds : null;
}

/**
 * Whether the deployed contract supports refunds on mandates.
 *
 * Proposed in payflow-contract#36. A contract built before that change does
 * not have the `refund` method, so calling it would fail. The UI hides the
 * refund button rather than building a transaction the contract would reject.
 *
 * Since there's no version probe, we check if the contract's `Mandate` type
 * carries a `refundable_amount` field (proposed as part of the refund feature).
 * If the field is absent, the contract cannot say, and the control stays hidden.
 */
export function mandateSupportsRefund(mandate: unknown): boolean {
  const value = (mandate as { refundable_amount?: unknown } | null | undefined)?.refundable_amount;
  return typeof value === "bigint" || typeof value === "number" || typeof value === "string";
}

/**
 * Whether the deployed contract supports spend limits on mandates.
 * A contract built before payflow-contract#28 does not have the
 * `set_spend_limit` / `get_spend_limit` methods, so this returns false — the
 * UI hides the control rather than building a transaction the contract would
 * reject.
 */
export function mandateSupportsSpendLimit(mandate: unknown): boolean {
  const value = (mandate as { spend_limit?: unknown } | null | undefined)?.spend_limit;
  return typeof value !== "undefined" && value !== null;
}

/**
 * The maximum amount that can be refunded on this mandate, in the token's
 * smallest unit. Returns null when the contract cannot say.
 *
 * Proposed in payflow-contract#36 as `refundable_amount`. This represents the
 * net amount the merchant received (after fees) that can be refunded to the
 * subscriber.
 */
export function mandateRefundableAmount(mandate: unknown): bigint | null {
  const value = (mandate as { refundable_amount?: unknown } | null | undefined)?.refundable_amount;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  // List rows carry amounts as decimal strings, as the API sends them.
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

/**
 * A Stellar account a sponsor can pay into: a valid ed25519 public key or a
 * muxed `M…` address (SEP-23), validated with the SDK's StrKey helpers.
 * Callers pass the base `G…` account to contracts.
 */
export function validateRecipient(recipient: string): string | null {
  const trimmed = recipient.trim();
  if (!trimmed) return "Enter a Stellar address.";
  return StrKey.isValidEd25519PublicKey(trimmed) || StrKey.isValidMed25519PublicKey(trimmed)
    ? null
    : "That is not a valid Stellar account address.";
}

/** What `validateMaxCharges` needs to judge a proposed cap. */
export interface MaxChargesCheck {
  /** The cap the subscriber typed, already parsed. */
  maxCharges: bigint;
  /** Charges the mandate has already settled; the cap can never go below it. */
  chargesMade: bigint;
  /** The cap currently in force, for context in the message. */
  currentMaxCharges: bigint;
  /** Upper bound the contract enforces, when the deployment has one. */
  maxAllowed?: bigint;
}

/**
 * Whether the deployed subscription contract carries `set_max_charges`. The
 * control is hidden rather than offered and rejected on a contract that
 * predates it.
 */
export function canSetMaxCharges(methods: readonly string[] | null | undefined): boolean {
  return !!methods && methods.includes("set_max_charges");
}

/**
 * Why a proposed charge cap cannot be submitted, or null when it can.
 *
 * The contract rejects a cap below `charges_made`, so the same rule is checked
 * here: a wallet should never open for a transaction the chain will refuse.
 */
export function validateMaxCharges({
  maxCharges,
  chargesMade,
  maxAllowed,
}: MaxChargesCheck): string | null {
  if (maxCharges < 1n) return "The cap must be at least 1 charge.";
  if (maxCharges < chargesMade) {
    return `The cap cannot be below the ${chargesMade} charges made already.`;
  }
  if (maxAllowed !== undefined && maxCharges > maxAllowed) {
    return `The cap can be at most ${maxAllowed}.`;
  }
  return null;
}

/**
 * Whether a mandate's cap can still be edited at all: a mandate that has
 * reached its cap is completed, and a completed mandate has nothing to cap.
 */
export function canEditChargeCap(
  chargesMade: number,
  maxCharges: number | null,
): boolean {
  if (chargesMade < 0) return false;
  if (maxCharges === null || maxCharges === 0) return true;
  return chargesMade < maxCharges;
}

/**
 * Parse a decimal amount into stroops, or null when it is not an amount this
 * can submit. Integer arithmetic throughout: a cap above ~90 million XLM
 * would lose its last digits through Number.
 */
export function parseChargeCapInput(input: string): bigint | null {
  const text = input.trim();
  if (!text || !/^\d+(\.\d{1,7})?$/.test(text)) return null;
  const parts = text.split(".");
  const padded = ((parts[1] ?? "") + "0000000").slice(0, 7);
  const whole = parts[0] ?? "0";
  const stroops = BigInt(whole) * 10_000_000n + BigInt(padded);
  return stroops > 0n ? stroops : null;
}

/**
 * Whether the deployed contract supports moving a mandate to a new wallet.
 *
 * Proposed in payflow-contract#68. A contract built before that change has
 * neither the `transfer_mandate` / `accept_mandate_transfer` methods nor the
 * `pending_subscriber` field on `Mandate`. Since there is no version probe,
 * we check the field: if the decoded mandate carries the key at all (even
 * as null), the contract is new enough to service a transfer.
 */
export function mandateSupportsTransfer(mandate: unknown): boolean {
  if (!mandate || typeof mandate !== "object") return false;
  return Object.prototype.hasOwnProperty.call(mandate, "pending_subscriber");
}

/**
 * The wallet a mandate has been offered to, or null when there is no transfer
 * in flight. A contract that predates the field reads as "no transfer" rather
 * than as an error, so the control simply does not appear.
 */
export function mandatePendingTransfer(mandate: unknown): string | null {
  if (!mandateSupportsTransfer(mandate)) return null;
  const pending = (mandate as { pending_subscriber?: unknown }).pending_subscriber;
  return typeof pending === "string" && pending.length > 0 ? pending : null;
}

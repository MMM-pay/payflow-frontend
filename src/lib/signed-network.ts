/**
 * Checks what a wallet signed before it is sent.
 *
 * A transaction envelope does not carry its network passphrase: the passphrase
 * only goes into the hash that is signed. Parsing a signed envelope with the
 * app's passphrase therefore succeeds whatever network the wallet signed for,
 * and a wallet left on another network would get its transaction submitted
 * here. Verifying the source account's signature against the hash computed with
 * the app's passphrase catches that before anything is sent.
 *
 * No SDK import: payflow.ts (the contract layer) passes in the parsed
 * transaction and a Keypair, so this module stays out of the SDK budget.
 */

const NETWORK_NAMES: Record<string, string> = {
  "Public Global Stellar Network ; September 2015": "Mainnet",
  "Test SDF Network ; September 2015": "Testnet",
  "Test SDF Future Network ; October 2022": "Futurenet",
};

/** A readable name for a network passphrase, or the passphrase itself. */
export function networkName(passphrase: string): string {
  return NETWORK_NAMES[passphrase] ?? passphrase;
}

export class SignedForWrongNetworkError extends Error {
  constructor(passphrase: string) {
    super(
      `Your wallet signed this transaction for a different Stellar network. Nothing was sent. ` +
        `Switch your wallet to ${networkName(passphrase)} and try again.`,
    );
    this.name = "SignedForWrongNetworkError";
  }
}

export class SignedByOtherAccountError extends Error {
  constructor() {
    super(
      "Your wallet signed this transaction with a different account than the one connected. " +
        "Nothing was sent. Reconnect the account you want to use and try again.",
    );
    this.name = "SignedByOtherAccountError";
  }
}

/** The parts of a parsed SDK transaction this check reads. */
export interface SignedLike {
  hash(): Uint8Array;
  signatures: readonly unknown[];
}

/** The parts of an SDK Keypair this check uses. */
export interface SignerLike {
  signatureHint(): Uint8Array;
  verify(data: Uint8Array, signature: Uint8Array): boolean;
}

/**
 * Reads a signature field as bytes. SDK versions expose it as a method returning a Buffer
 * (`s.hint()`) or as a property holding a wrapper with the bytes in `value` (`s.hint.value`).
 */
function field(s: unknown, name: "hint" | "signature"): Uint8Array {
  let value: unknown = (s as Record<string, unknown>)[name];
  if (typeof value === "function") value = (value as () => unknown).call(s);
  if (value !== null && typeof value === "object" && !(value instanceof Uint8Array) && "value" in value) {
    value = (value as { value: unknown }).value;
  }
  if (!(value instanceof Uint8Array)) throw new TypeError(`unexpected signature ${name} from the Stellar SDK`);
  return value;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/**
 * Throws unless `signer` signed `signed` for `networkPassphrase`. `signed` must have been
 * parsed with that passphrase (`TransactionBuilder.fromXDR(xdr, networkPassphrase)`).
 *
 * @throws SignedByOtherAccountError when no signature is from `signer`.
 * @throws SignedForWrongNetworkError when the signer's signature does not verify against
 * this network's hash, i.e. the wallet signed for another network.
 */
export function assertSignedForNetwork(signed: SignedLike, signer: SignerLike, networkPassphrase: string): void {
  const hint = signer.signatureHint();
  const fromSigner = signed.signatures.filter((s) => bytesEqual(field(s, "hint"), hint));
  if (fromSigner.length === 0) throw new SignedByOtherAccountError();
  const hash = signed.hash();
  if (!fromSigner.some((s) => signer.verify(hash, field(s, "signature")))) {
    throw new SignedForWrongNetworkError(networkPassphrase);
  }
}

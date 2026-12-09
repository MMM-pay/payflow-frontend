import { describe, expect, it } from "vitest";
import { Account, Keypair, Networks, Operation, TransactionBuilder, BASE_FEE } from "@stellar/stellar-sdk";
import {
  SignedByOtherAccountError,
  SignedForWrongNetworkError,
  assertSignedForNetwork,
  networkName,
} from "@/lib/signed-network";

/** What payflow.ts does with a signed envelope before sending it. */
function parseSignedForNetwork(xdr: string, passphrase: string, account: string) {
  const signed = TransactionBuilder.fromXDR(xdr, passphrase);
  assertSignedForNetwork(signed, Keypair.fromPublicKey(account), passphrase);
  return signed;
}

const source = Keypair.random();

/** The app builds for `appPassphrase`; the wallet signs as if on `walletPassphrase`. */
function signedXdr(appPassphrase: string, walletPassphrase: string, signer: Keypair = source): string {
  const built = new TransactionBuilder(new Account(source.publicKey(), "42"), {
    fee: BASE_FEE,
    networkPassphrase: appPassphrase,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: "43" }))
    .setTimeout(60)
    .build();
  // What a wallet set to another network does: reparse under its own passphrase and sign that hash.
  const asWallet = TransactionBuilder.fromXDR(built.toXDR(), walletPassphrase);
  asWallet.sign(signer);
  return asWallet.toXDR();
}

describe("parseSignedForNetwork", () => {
  it("returns the transaction when the source signed for the app's network", () => {
    const tx = parseSignedForNetwork(signedXdr(Networks.TESTNET, Networks.TESTNET), Networks.TESTNET, source.publicKey());
    expect(tx.signatures).toHaveLength(1);
  });

  it("refuses a mainnet-signed envelope on testnet, and says nothing was sent", () => {
    const xdr = signedXdr(Networks.TESTNET, Networks.PUBLIC);
    // The envelope still parses under the app's passphrase; only the signature tells.
    expect(() => TransactionBuilder.fromXDR(xdr, Networks.TESTNET)).not.toThrow();
    expect(() => parseSignedForNetwork(xdr, Networks.TESTNET, source.publicKey())).toThrow(SignedForWrongNetworkError);
    expect(() => parseSignedForNetwork(xdr, Networks.TESTNET, source.publicKey())).toThrow(
      /different Stellar network\. Nothing was sent\. Switch your wallet to Testnet/,
    );
  });

  it("refuses a testnet-signed envelope on mainnet", () => {
    const xdr = signedXdr(Networks.PUBLIC, Networks.TESTNET);
    expect(() => parseSignedForNetwork(xdr, Networks.PUBLIC, source.publicKey())).toThrow(/Switch your wallet to Mainnet/);
  });

  it("refuses an envelope signed by another account, such as after an account switch", () => {
    const other = Keypair.random();
    const xdr = signedXdr(Networks.TESTNET, Networks.TESTNET, other);
    expect(() => parseSignedForNetwork(xdr, Networks.TESTNET, source.publicKey())).toThrow(SignedByOtherAccountError);
  });

  it("refuses an envelope the wallet returned unsigned", () => {
    const built = new TransactionBuilder(new Account(source.publicKey(), "42"), {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(Operation.bumpSequence({ bumpTo: "43" }))
      .setTimeout(60)
      .build();
    expect(() => parseSignedForNetwork(built.toXDR(), Networks.TESTNET, source.publicKey())).toThrow(
      SignedByOtherAccountError,
    );
  });

  it("names known networks and falls back to the passphrase", () => {
    expect(networkName(Networks.PUBLIC)).toBe("Mainnet");
    expect(networkName(Networks.TESTNET)).toBe("Testnet");
    expect(networkName(Networks.FUTURENET)).toBe("Futurenet");
    expect(networkName("Custom Network ; 2026")).toBe("Custom Network ; 2026");
  });
});

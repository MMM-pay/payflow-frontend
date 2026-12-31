import { describe, expect, it } from "vitest";
import { scValToNative, type xdr } from "@stellar/stellar-sdk";
import {
  createClient,
  planRegistryMethods,
  subscriptionMethods,
  vaultMethods,
  type ContractRuntime,
  type ContractScope,
  type SignXdr,
} from "@/lib/bindings";
import contractInterface from "./fixtures/contract-interface.json";

/**
 * The bindings replace the hand-written contract wrappers, so a wrong method
 * name, scope or ScVal type would have no unit test protecting it. These call
 * the generated-style client through a fake runtime and decode the arguments
 * back, exactly as the contract would.
 */

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const SUBSCRIBER = "GAEWDXVDI3WI35TWTZXNQ4NTRYIG6J34XPRSNKX655LBA377M5ZOCBY5";
// The testnet SAC address for XLM: public network data, not a credential.
const SAC_ADDRESS = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const SIGN: SignXdr = async (xdr) => xdr;

interface Call {
  contractId: string;
  method: string;
  source: string;
  args: xdr.ScVal[];
}

function harness() {
  const calls: Call[] = [];
  const runtime: ContractRuntime = {
    async read<T>(
      contractId: string,
      method: string,
      source: string,
      args: xdr.ScVal[],
    ): Promise<T> {
      calls.push({ contractId, method, source, args });
      return null as T;
    },
    async write(contractId, method, source, _sign, args) {
      calls.push({ contractId, method, source, args });
      return "hash";
    },
  };
  const client = createClient(
    { ...planRegistryMethods, ...vaultMethods, ...subscriptionMethods },
    runtime,
    (scope: ContractScope) => `contract:${scope}`,
  );
  return { calls, client };
}

function decoded(call: Call | undefined): unknown[] {
  if (!call) throw new Error("expected the binding to make a call");
  return call.args.map((value) => scValToNative(value));
}

describe("generated contract bindings", () => {
  it("exposes every method in the three contract tables", () => {
    const { client } = harness();
    for (const name of [
      ...Object.keys(planRegistryMethods),
      ...Object.keys(vaultMethods),
      ...Object.keys(subscriptionMethods),
    ]) {
      expect(typeof (client as Record<string, unknown>)[name]).toBe("function");
    }
  });

  it("reads get_plan from the plan registry with a u64 id", async () => {
    const { calls, client } = harness();
    await client.getPlan(MERCHANT, 42n);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      contractId: "contract:plan_registry",
      method: "get_plan",
      source: MERCHANT,
    });
    expect(decoded(calls[0])).toEqual([42n]);
  });

  it("writes deposit_for with the caller as the operator", async () => {
    const { calls, client } = harness();
    await client.depositFor(MERCHANT, SIGN, SUBSCRIBER, SAC_ADDRESS, 10_000_000n);

    expect(calls[0]).toMatchObject({
      contractId: "contract:vault",
      method: "deposit_for",
      source: MERCHANT,
    });
    expect(decoded(calls[0])).toEqual([MERCHANT, SUBSCRIBER, SAC_ADDRESS, 10_000_000n]);
  });

  it("publishes a plan as a batch of one, with its trial", async () => {
    const { calls, client } = harness();
    const plan = {
      token: SAC_ADDRESS,
      amount: 10_000_000n,
      period: 2_592_000,
      name: "Pro Monthly",
    };
    await client.createPlan(MERCHANT, SIGN, plan);
    await client.createPlan(MERCHANT, SIGN, { ...plan, trial: 604_800 });

    expect(calls[0]?.method).toBe("create_plans");
    const [merchant, plans] = decoded(calls[0]) as [string, Record<string, unknown>[]];
    expect(merchant).toBe(MERCHANT);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({
      accepted_tokens: [SAC_ADDRESS],
      amount: 10_000_000n,
      period: 2_592_000n,
      name: "Pro Monthly",
      trial_period_secs: 0n,
      setup_fee: 0n,
    });
    const [, withTrial] = decoded(calls[1]) as [string, Record<string, unknown>[]];
    expect(withTrial[0]).toMatchObject({ trial_period_secs: 604_800n });
  });

  it("encodes subscription writes with their contract-specific arguments", async () => {
    const { calls, client } = harness();
    await client.subscribe(SUBSCRIBER, SIGN, 7n, SAC_ADDRESS, 12);
    await client.subscribeWithDeposit(SUBSCRIBER, SIGN, 7n, SAC_ADDRESS, 12, 50_000_000n, MERCHANT);
    await client.setPaused(SUBSCRIBER, SIGN, 7n, true);
    await client.refund(MERCHANT, SIGN, 7n, 5_000_000n);
    await client.charge(MERCHANT, SIGN, 7n);

    // The cap and the deposit are separate arguments: passing one as the other
    // would open a mandate the subscriber did not agree to.
    expect(decoded(calls[0])).toEqual([SUBSCRIBER, 7n, SAC_ADDRESS, 12, 0n, null]);
    expect(decoded(calls[1])).toEqual([
      SUBSCRIBER, 7n, SAC_ADDRESS, 12, 0n, 50_000_000n, MERCHANT,
    ]);
    expect(decoded(calls[2])).toEqual([SUBSCRIBER, 7n, true]);
    expect(decoded(calls[3])).toEqual([MERCHANT, 7n, 5_000_000n]);
    // The caller of `charge` is the keeper, who receives the tip.
    expect(decoded(calls[4])).toEqual([MERCHANT, 7n]);
  });

  it("reads paged indexes with address and u32 bounds", async () => {
    const { calls, client } = harness();
    await client.merchantPlans(MERCHANT, MERCHANT, 0, 50);

    expect(calls[0]).toMatchObject({
      contractId: "contract:plan_registry",
      method: "merchant_plans",
    });
    expect(decoded(calls[0])).toEqual([MERCHANT, 0, 50]);
  });
});

/**
 * `contract-interface.json` is every entry point and its argument types, taken
 * from the contracts this app is deployed against. A binding that names a
 * method the contract does not have, or passes the wrong number or type of
 * arguments, fails here instead of in a user's wallet.
 */
describe("bindings match the deployed contract interface", () => {
  const SAMPLES: Record<string, unknown[]> = {
    createPlan: [{ token: SAC_ADDRESS, amount: 1n, period: 60, name: "Plan", trial: 60 }],
    depositFor: [SUBSCRIBER, SAC_ADDRESS, 1n],
    deposit: [SAC_ADDRESS, 1n],
    withdraw: [SAC_ADDRESS, 1n],
    subscribe: [1n, SAC_ADDRESS, 1, SUBSCRIBER],
    subscribeWithDeposit: [1n, SAC_ADDRESS, 1, 1n, SUBSCRIBER],
    setPlanActive: [1n, true],
    setPaused: [1n, true],
    setPlanName: [1n, "Name"],
    setProfile: ["Name", "https://example.com"],
    transferMandate: [1n, SUBSCRIBER, 0],
    vaultBalance: [SUBSCRIBER, SAC_ADDRESS],
    merchantPlans: [MERCHANT, 0, 1],
    merchantMandates: [MERCHANT, 0, 1],
    subscriberMandates: [SUBSCRIBER, 0, 1],
    merchantPlanCount: [MERCHANT],
    merchantMandateCount: [MERCHANT],
    subscriberMandateCount: [SUBSCRIBER],
    getProfile: [MERCHANT],
  };

  /** Whether an encoded argument has the type the contract declares. */
  function matches(value: xdr.ScVal, type: string): boolean {
    const kind = value.type;
    const option = /^option<(.*)>$/.exec(type);
    if (option) return kind === "scvVoid" || matches(value, option[1]!);
    const vec = /^vec<(.*)>$/.exec(type);
    if (vec) {
      return value.type === "scvVec" && (value.vec ?? []).every((item) => matches(item, vec[1]!));
    }
    if (type === "PlanParams") {
      const fields = contractInterface.plan_registry.structs.PlanParams as Record<string, string>;
      const entries = value.type === "scvMap" ? (value.map ?? []) : [];
      return (
        entries.length === Object.keys(fields).length &&
        entries.every((entry) => {
          const field = fields[String(scValToNative(entry.key))];
          return field !== undefined && matches(entry.val, field);
        })
      );
    }
    return kind.toLowerCase() === `scv${type}`;
  }

  const methods = Object.entries({
    ...planRegistryMethods,
    ...vaultMethods,
    ...subscriptionMethods,
  });

  it.each(methods)("%s", async (name, method) => {
    const functions = contractInterface[method.scope].functions as Record<string, string[]>;
    const expected = functions[method.method];
    expect(expected, `${method.scope} has no ${method.method}`).toBeDefined();

    const { calls, client } = harness();
    const call = (client as Record<string, (...args: unknown[]) => Promise<unknown>>)[name]!;
    const samples = SAMPLES[name] ?? [1n, 1, 1];
    await (method.kind === "read" ? call(MERCHANT, ...samples) : call(MERCHANT, SIGN, ...samples));

    const args = calls[0]!.args;
    expect(args.map((value) => value.type)).toHaveLength(expected!.length);
    args.forEach((value, index) => {
      expect(matches(value, expected![index]!), `argument ${index} is ${value.type}, not ${expected![index]}`).toBe(true);
    });
  });
});

/** Type declarations for scripts/demo.mjs. */

export interface DemoConfig {
  rpcUrl: string;
  passphrase: string;
  friendbot: string;
  planRegistry: string;
  vault: string;
  subscription: string;
  token: string;
  app: string;
}

export const DEFAULTS: DemoConfig;
export const STROOPS_PER_XLM: bigint;
export const DEMO_PLAN: { amount: bigint; period: number; maxCharges: number };
export const DEMO_DEPOSIT: bigint;

export function demoConfig(env?: Record<string, string | undefined>): DemoConfig;
export function explorerTx(hash: string, passphrase?: string): string;
export function explorerContract(id: string, passphrase?: string): string;
export function formatXlm(stroops: bigint | number | string): string;
export function contractErrorCode(message: unknown): number | null;
export function splitCharge(
  amount: bigint | number,
  feeBps: number,
  keeperBps?: number,
): { merchant: bigint; fee: bigint; tip: bigint };
export function jsonBigInt(key: string, value: unknown): unknown;

export interface DemoStep {
  step: string;
  hash?: string;
  ledger?: number;
  value?: unknown;
  explorer?: string;
}

export interface DemoReceipt {
  network: string;
  ranAt: string;
  contracts: { planRegistry: string; vault: string; subscription: string; token: string };
  accounts: { merchant: string; subscriber: string; keeper: string };
  planId: string;
  mandateId: string;
  feeBps: number;
  merchantReceivedStroops: string;
  refundedStroops: string;
  steps: DemoStep[];
  app: { plan: string; merchant: string };
}

export function runDemo(options?: {
  fast?: boolean;
  env?: Record<string, string | undefined>;
  log?: (line: string) => void;
}): Promise<DemoReceipt>;

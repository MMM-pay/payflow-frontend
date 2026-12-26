/**
 * What a plan change costs now, from payflow-contract's `Subscription::upgrade`
 * (docs/plan-changes.md):
 *
 *   remaining  = min(max(next_charge - now, 0), old_period)
 *   difference = new_amount - old_amount
 *   charged    = difference * remaining / old_period   (integer division)
 *
 * Only a more expensive plan is charged. A downgrade, a same-price move, a
 * change made after the next charge is due, or a difference that truncates to
 * zero costs nothing now. `next_charge` never moves, and the new amount applies
 * from that charge on. The contract is the authority; this is a preview.
 */
interface UpgradeQuote {
  /** Collected immediately when the plan changes, in the token's smallest unit. */
  chargedNow: bigint;
  /** What the next scheduled charge will be after the change. */
  nextChargeAmount: bigint;
  /** "upgrade" when the new plan costs more, "downgrade" when less, else "same". */
  direction: "upgrade" | "downgrade" | "same";
}

export function quoteUpgrade(params: {
  oldAmount: bigint;
  newAmount: bigint;
  oldPeriod: number;
  /** Unix seconds of the next scheduled charge. */
  nextCharge: number;
  /** Unix seconds; injectable for tests. */
  now: number;
}): UpgradeQuote {
  const { oldAmount, newAmount, oldPeriod, nextCharge, now } = params;
  const difference = newAmount - oldAmount;
  const direction = difference > 0n ? "upgrade" : difference < 0n ? "downgrade" : "same";

  let chargedNow = 0n;
  if (difference > 0n && oldPeriod > 0) {
    const remaining = Math.min(Math.max(nextCharge - now, 0), oldPeriod);
    chargedNow = (difference * BigInt(remaining)) / BigInt(oldPeriod);
  }
  return { chargedNow, nextChargeAmount: newAmount, direction };
}

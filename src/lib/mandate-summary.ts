import { confirmationFor, type ConfirmationPlan } from "./subscribe-confirmation";

/**
 * The terms of a new subscription, rendered as labelled fields and as the
 * plain-text block a subscriber can copy for their records.
 *
 * All money stays in the token's smallest unit here. Callers pass formatters
 * bound to the active locale and token, so the same terms are shown on screen
 * and placed on the clipboard without a second rounding path.
 */

interface MandateSummaryPlan extends ConfirmationPlan {
  id?: number;
  name?: string;
  merchant?: string;
}

export interface MandateSummaryInput {
  plan: MandateSummaryPlan;
  /** Charge cap the subscriber entered; 0 means open-ended. */
  limit: number;
  /** Protocol fee in basis points, or null when the contract read failed. */
  feeBps: number | null;
  /** Reference time in Unix seconds, fixed when the mandate was confirmed. */
  now: number;
  subscriber?: string | null;
  hash?: string | null;
}

export interface MandateSummaryFormatter {
  t: (key: string, values?: Record<string, unknown>) => string;
  amount: (raw: string | bigint) => string;
  period: (seconds: number) => string;
  date: (seconds: number) => string;
  feeRate: (bps: number) => string;
  trialLength: (seconds: number) => string;
}

export interface MandateSummaryField {
  label: string;
  value: string;
}

function planTitle(input: MandateSummaryInput, f: MandateSummaryFormatter): string {
  const name = input.plan.name?.trim();
  if (name) return name;
  return f.t("Plan #{0}", { "0": input.plan.id ?? 0 });
}

export function mandateSummaryFields(
  input: MandateSummaryInput,
  f: MandateSummaryFormatter,
): MandateSummaryField[] {
  const confirmation = confirmationFor(input);
  const fields: MandateSummaryField[] = [
    { label: f.t("Plan"), value: planTitle(input, f) },
  ];

  if (input.plan.merchant) {
    fields.push({ label: f.t("Merchant"), value: input.plan.merchant });
  }
  if (input.subscriber) {
    fields.push({ label: f.t("Subscriber"), value: input.subscriber });
  }

  fields.push({
    label: f.t("Price"),
    value: f.amount(confirmation.gross),
  });
  fields.push({
    label: f.t("Billing period"),
    value: f.period(confirmation.periodSeconds),
  });
  fields.push({
    label: f.t("Protocol fee"),
    value:
      confirmation.feeBps === null || confirmation.fee === null
        ? f.t("Unavailable")
        : f.t("{0} ({1})", {
            "0": f.amount(confirmation.fee),
            "1": f.feeRate(confirmation.feeBps),
          }),
  });
  fields.push({
    label: f.t("Charge limit"),
    value: confirmation.openEnded
      ? f.t("No limit — charges continue until you cancel.")
      : confirmation.limit === 1
        ? f.t("1 charge, then the mandate completes.")
        : f.t("{0} charges, then the mandate completes.", {
            "0": confirmation.limit,
          }),
  });
  if (confirmation.totalCommitment !== null) {
    fields.push({
      label: f.t("Total authorised"),
      value: f.amount(confirmation.totalCommitment),
    });
  }
  if (confirmation.trialSeconds > 0) {
    fields.push({
      label: f.t("Free trial"),
      value: f.trialLength(confirmation.trialSeconds),
    });
  }
  fields.push({
    label: f.t("First charge"),
    value: confirmation.firstChargeDueNow
      ? f.t("Due now")
      : f.date(confirmation.firstChargeAt),
  });
  if (confirmation.lastChargeAt !== null) {
    fields.push({
      label: f.t("Final charge"),
      value: f.date(confirmation.lastChargeAt),
    });
  }
  fields.push({
    label: f.t("Cancellation"),
    value: f.t(
      "Cancel any time from your account page — no fee, and cancelling stops the next charge.",
    ),
  });
  if (input.hash) {
    fields.push({ label: f.t("Transaction"), value: input.hash });
  }

  return fields;
}

export function mandateSummaryText(
  input: MandateSummaryInput,
  f: MandateSummaryFormatter,
): string {
  const title = f.t("{0} — subscription mandate", {
    "0": planTitle(input, f),
  });
  const lines = mandateSummaryFields(input, f).map(
    (field) => `${field.label}: ${field.value}`,
  );
  return [title, ...lines].join("\n");
}

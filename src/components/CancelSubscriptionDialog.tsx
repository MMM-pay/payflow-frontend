"use client";

import type { ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useI18n } from "@/i18n/provider";

export function CancelSubscriptionDialog({
  open,
  onCancel,
  onConfirm,
  busy = false,
  error,
  subscriptionName,
  confirmDisabled = false,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  busy?: boolean;
  error?: ReactNode;
  subscriptionName?: string;
  confirmDisabled?: boolean;
}) {
  const { t: tr } = useI18n();

  return (
    <ConfirmDialog
      open={open}
      onCancel={onCancel}
      onConfirm={onConfirm}
      title={subscriptionName ? tr("Cancel subscription to {0}?", { "0": subscriptionName }) : tr("Cancel subscription?")}
      confirmLabel={tr("Confirm cancellation")}
      cancelLabel={tr("Keep subscription")}
      confirmDisabled={confirmDisabled}
      danger
      busy={busy}
      busyLabel={tr("Cancelling…")}
      error={error}
    >
      <div className="space-y-3 text-sm text-fg">
        <p>
          {tr("Cancelling this subscription takes effect immediately. Future billing charges will be stopped.")}
        </p>
        <p className="text-muted">
          {tr("Your unspent vault funds remain yours and can be withdrawn from your account page at any time.")}
        </p>
      </div>
    </ConfirmDialog>
  );
}

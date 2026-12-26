"use client";

import { useI18n } from "@/i18n/provider";
import { AddressDisplay } from "@/components/AddressDisplay";

/**
 * The Stellar account where a plan's charges settle, with the copy button and
 * explorer link from `AddressDisplay`. Missing values get an explicit
 * unavailable label rather than a dead link.
 */
export function PayoutAddress({
  value,
  note,
}: {
  value?: string | null;
  note?: string;
}) {
  const { t: tr } = useI18n();
  const address = value?.trim() ?? "";

  if (!address) {
    return (
      <span className="text-sm text-muted" role="status">
        {tr("Payout address unavailable")}
      </span>
    );
  }

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 align-middle">
      <AddressDisplay value={address} />
      {note && <span className="text-xs text-muted">{tr(note)}</span>}
    </span>
  );
}

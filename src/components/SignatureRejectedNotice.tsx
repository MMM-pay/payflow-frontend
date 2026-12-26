"use client";

import { useI18n } from "@/i18n/provider";
import { Notice } from "@/components/ui";

/**
 * A cancelled wallet prompt is not a failed payment: nothing was sent, so the
 * notice is informational rather than an error, and the retry is right next to
 * the sentence that explains what happened.
 */
export function SignatureRejectedNotice({ onRetry }: { onRetry: () => void }) {
  const { t: tr } = useI18n();
  return (
    <Notice tone="info" role="status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{tr("You cancelled the signature. Nothing was sent.")}</span>
        <button type="button" className="btn-primary text-xs" onClick={onRetry}>
          {tr("Try again")}
        </button>
      </div>
    </Notice>
  );
}

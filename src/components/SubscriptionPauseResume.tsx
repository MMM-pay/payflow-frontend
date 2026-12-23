import React, { useState } from 'react';

export interface SubscriptionPauseResumeProps {
  mandateId: string | bigint;
  status: string;
  nextChargeDate?: string | null;
  supportsResume: boolean;
  isLoading?: boolean;
  error?: string | null;
  onPause: (mandateId: string | bigint) => Promise<void>;
  onResume: (mandateId: string | bigint) => Promise<void>;
}

export function SubscriptionPauseResume({
  mandateId,
  status,
  nextChargeDate,
  supportsResume,
  isLoading = false,
  error = null,
  onPause,
  onResume,
}: SubscriptionPauseResumeProps) {
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isPaused = status.toLowerCase() === 'paused';

  const handleAction = async () => {
    setActionError(null);
    setSubmitting(true);
    try {
      if (isPaused) {
        await onResume(mandateId);
      } else {
        await onPause(mandateId);
      }
    } catch (err) {
      setActionError((err as Error).message || 'Failed to update subscription status');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div aria-busy="true" className="p-4 rounded border border-edge bg-panel text-muted">
        Loading subscription status...
      </div>
    );
  }

  const displayError = error || actionError;

  return (
    <div className="p-4 rounded border border-edge bg-panel text-fg">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">Subscription #{String(mandateId)}</h3>
          <p className="text-sm text-muted">
            Status: <span className="font-semibold capitalize">{status}</span>
          </p>
          {nextChargeDate && (
            <p className="text-sm text-muted">
              Next Charge Date: {nextChargeDate}
            </p>
          )}
        </div>
        <div>
          {isPaused ? (
            supportsResume ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleAction}
                aria-label={`Resume subscription ${String(mandateId)}`}
                className="px-4 py-2 bg-accent text-white rounded hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-accent"
              >
                {submitting ? 'Resuming...' : 'Resume Subscription'}
              </button>
            ) : (
              <span className="text-sm text-muted">Resume not supported</span>
            )
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleAction}
              aria-label={`Pause subscription ${String(mandateId)}`}
              className="px-4 py-2 bg-warn text-white rounded hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-warn"
            >
              {submitting ? 'Pausing...' : 'Pause Subscription'}
            </button>
          )}
        </div>
      </div>
      {displayError && (
        <div role="alert" className="mt-3 p-2 bg-danger/10 text-danger text-sm rounded">
          {displayError}
        </div>
      )}
    </div>
  );
}

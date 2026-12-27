"use client";

export function TransactionProgress({
  step,
  stepError,
}: {
  step?: 1 | 2 | 3 | 4 | 5 | undefined;
  stepError?: string | null | undefined;
}) {
  if (!step) return null;

  const steps = [
    { num: 1, label: "Building transaction" },
    { num: 2, label: "Awaiting wallet signature" },
    { num: 3, label: "Submitting to network" },
    { num: 4, label: "Waiting for confirmation" },
    { num: 5, label: "Done" },
  ];

  return (
    <div className="my-4 space-y-2 rounded-lg border border-edge p-3" aria-live="polite">
      {steps.map((s) => {
        const isCurrent = step === s.num;
        const isComplete = step > s.num;
        const hasError = isCurrent && Boolean(stepError);

        return (
          <div key={s.num} className="flex flex-col">
            <div className="flex items-center gap-2 text-sm transition-all motion-safe:duration-300">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-all ${
                  hasError
                    ? "bg-danger text-white"
                    : isComplete
                    ? "bg-accent text-white"
                    : isCurrent
                    ? "bg-accent/20 text-accent ring-2 ring-accent"
                    : "bg-fg/10 text-muted"
                }`}
              >
                {isComplete ? "✓" : s.num}
              </span>
              <span className={isCurrent ? "font-medium text-fg" : isComplete ? "text-fg" : "text-muted"}>
                {s.label}
              </span>
            </div>
            {isCurrent && stepError && (
              <p role="alert" className="ml-8 mt-1 text-xs text-danger">
                {stepError}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

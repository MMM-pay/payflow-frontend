import { useCallback, useState } from "react";
import type { SignXdr } from "./payflow-core";

/**
 * 1 building, 2 awaiting the wallet signature, 3 submitting to the network,
 * 4 waiting for confirmation, 5 done.
 */
type Step = 1 | 2 | 3 | 4 | 5;

/**
 * Progress through one wallet transaction, driven by what actually happens:
 * the wallet prompt opening (2), the signature coming back (3) and the write
 * returning (5). `payflow` submits and then polls for confirmation inside one
 * call, so step 3 stays current until the write settles; nothing here pauses to
 * fake the in-between steps.
 */
export function useTransactionProgress() {
  const [step, setStep] = useState<Step | undefined>(undefined);
  const [stepError, setStepError] = useState<string | null>(null);

  /** Begin a transaction: building it, no error. */
  const start = useCallback(() => {
    setStepError(null);
    setStep(1);
  }, []);

  /** Wrap the wallet signer so the signature prompt and its result move the steps. */
  const trackSigner = useCallback(
    (sign: SignXdr): SignXdr =>
      async (xdr, description) => {
        setStep(2);
        const signed = await sign(xdr, description);
        setStep(3);
        return signed;
      },
    [],
  );

  const succeed = useCallback(() => setStep(5), []);

  /** Keep the failing step on screen and show the error inline on it. */
  const fail = useCallback((message: string) => {
    setStep((current) => current ?? 1);
    setStepError(message);
  }, []);

  const reset = useCallback(() => {
    setStep(undefined);
    setStepError(null);
  }, []);

  return { step, stepError, start, trackSigner, succeed, fail, reset };
}

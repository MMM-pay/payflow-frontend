/**
 * Tracks whether the user has already seen the first-subscription confetti
 * celebration, so it fires exactly once per browser.
 *
 * The flag is intentionally stored under a user-visible key so it can be
 * cleared in DevTools during development without digging through opaque blobs.
 */

export const FIRST_SUB_KEY = "payflow.first_subscription_celebrated";

/**
 * Returns true when the confetti has already been shown (or when localStorage
 * is unavailable — fail-safe: silence is better than a broken page).
 */
export function hasFirstSubscriptionBeenCelebrated(): boolean {
  try {
    return window.localStorage.getItem(FIRST_SUB_KEY) === "true";
  } catch {
    return true;
  }
}

/** Persists the flag so the celebration is not repeated on future visits. */
export function markFirstSubscriptionCelebrated(): void {
  try {
    window.localStorage.setItem(FIRST_SUB_KEY, "true");
  } catch {
    // localStorage is optional; silently ignore quota / security errors.
  }
}

/**
 * Returns true when the confetti should be shown: the user just completed
 * their first-ever subscription and has not seen the animation yet.
 */
export function shouldShowConfetti(): boolean {
  return !hasFirstSubscriptionBeenCelebrated();
}

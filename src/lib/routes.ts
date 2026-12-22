/**
 * Typed builders for every internal route in the app.
 *
 * Paths are app-relative: Next's `Link` and `useRouter` add the configured
 * base path (`/payflow-frontend` on GitHub Pages) themselves. Build internal
 * links here instead of in string templates, so query values are always
 * encoded and a renamed route changes in one place.
 */

function segment(value: string | number): string {
  return encodeURIComponent(String(value));
}

export const routes = {
  home: (): string => "/",
  subscribe: (planId?: string | number): string =>
    planId === undefined ? "/subscribe" : `/subscribe/?plan=${segment(planId)}`,
  /** The whole catalogue, with the trailing slash the back link has always used. */
  catalogue: (): string => "/subscribe/",
  account: (address?: string): string =>
    address === undefined ? "/account" : `/account/?address=${segment(address)}`,
  merchant: (): string => "/merchant",
  /** The public catalogue for a merchant address. */
  merchantPublic: (address: string): string => `/m/?address=${segment(address)}`,
  plan: (id: string | number): string => `/plans/${segment(id)}`,
  mandate: (id: string | number): string => `/mandates/?id=${segment(id)}`,
  receipt: (txHash: string, mandateId: string | number): string =>
    `/receipt/?tx=${segment(txHash)}&mandate=${segment(mandateId)}`,
  status: (): string => "/status",
} as const;

export type Routes = typeof routes;

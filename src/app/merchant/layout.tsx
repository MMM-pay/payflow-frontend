import type { Metadata } from "next";
import { PAGES, pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata(PAGES.merchant);

import { SkeletonRows } from "@/components/ui";

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function MerchantLoading() {
  return (
    <div className="space-y-6">
      <div className="panel">
        <div className="h-6 w-32 bg-fg/10 rounded animate-pulse mb-4" />
        <SkeletonRows rows={2} />
      </div>
    </div>
  );
}

import { Suspense } from "react";

import { TableSkeleton } from "@/components/shared/loading-state";
import { VisitsPage } from "@/components/visits/visits-page";

export default function CheckOutPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4">
          <TableSkeleton />
        </div>
      }
    >
      <VisitsPage />
    </Suspense>
  );
}

import { Suspense } from "react";

import { RackCentreCheckoutFlow } from "@/components/rack-centre/kiosk/checkout-flow";
import { TableSkeleton } from "@/components/shared/loading-state";

export default function CheckOutPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4">
          <TableSkeleton />
        </div>
      }
    >
      <div className="rc-kiosk-embed">
        <RackCentreCheckoutFlow />
      </div>
    </Suspense>
  );
}

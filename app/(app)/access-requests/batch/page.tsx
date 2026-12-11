import { Suspense } from "react";

import { BatchRegistrationPage } from "@/components/rack-centre/access-requests/batch-registration-page";

export default function BatchRegistrationRoutePage() {
  return (
    <Suspense fallback={<p className="empty">Loading batch registration…</p>}>
      <BatchRegistrationPage />
    </Suspense>
  );
}

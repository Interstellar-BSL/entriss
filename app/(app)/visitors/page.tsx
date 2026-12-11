import { Suspense } from "react";

import { VisitorsPage } from "@/components/visitors/visitors-page";

export default function VisitorsRoutePage() {
  return (
    <Suspense fallback={null}>
      <VisitorsPage />
    </Suspense>
  );
}

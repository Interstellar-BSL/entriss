import { redirect } from "next/navigation";

import { VisitDetailPage } from "@/components/rack-centre/visits/visit-detail-page";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";

export default async function VisitDetailRoute({
  params,
}: {
  params: Promise<{ visitId: string }>;
}) {
  const { visitId } = await params;
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;
  if (!rackCentre) {
    redirect(`/visits?visit=${encodeURIComponent(visitId)}`);
  }
  return <VisitDetailPage visitId={visitId} />;
}

import { redirect } from "next/navigation";

import { VisitorProfilePage } from "@/components/rack-centre/visitors/visitor-profile-page";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";

export default async function VisitorProfileRoute({
  params,
}: {
  params: Promise<{ visitorId: string }>;
}) {
  const { visitorId } = await params;
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;
  if (!rackCentre) {
    redirect(`/visitors?visitor=${encodeURIComponent(visitorId)}`);
  }
  return <VisitorProfilePage visitorId={visitorId} />;
}

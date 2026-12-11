import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { KioskProductChrome } from "@/components/kiosk/kiosk-product-chrome";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";

export async function generateMetadata(): Promise<Metadata> {
  const user = await getSessionUser();
  if (user?.organizationId && (await isRackCentrePocEnabled(user.organizationId))) {
    return { title: "Rack Centre — Visitor Self Check-In" };
  }
  return {};
}

export default async function KioskLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();

  if (!user) {
    redirect("/login?callbackUrl=/kiosk");
  }

  const rackCentre = Boolean(
    user.organizationId && (await isRackCentrePocEnabled(user.organizationId)),
  );

  return <KioskProductChrome rackCentre={rackCentre}>{children}</KioskProductChrome>;
}

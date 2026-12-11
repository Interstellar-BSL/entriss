"use client";

import { useParams } from "next/navigation";

import { PreCheckInExperience } from "@/components/rack-centre/precheckin/precheckin-experience";

export default function PreCheckInPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  if (!token) {
    return null;
  }

  return <PreCheckInExperience token={token} />;
}

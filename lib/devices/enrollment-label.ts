import type { BiometricEnrollmentRecord } from "@/lib/devices/types";

export function enrollmentLabel(
  record: BiometricEnrollmentRecord | null,
  readerAvailable: boolean,
): "Not available" | "Not enrolled" | "Enrolled" {
  if (record?.status === "enrolled") {
    return "Enrolled";
  }
  if (!readerAvailable) {
    return "Not available";
  }
  return "Not enrolled";
}

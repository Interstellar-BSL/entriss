import {
  resolveStatusBadge,
  visitStatusBadge,
  type StatusBadgeModel,
} from "@/lib/rack-centre/status-badge";

export function RackCentreStatusBadge({
  label,
  tone,
  status,
  visitStatus,
}: {
  label?: string;
  tone?: StatusBadgeModel["tone"];
  /** Free-form operational text (Find My Visit, reception, etc.). */
  status?: string | null;
  /** Entriss Visit.status enum value. */
  visitStatus?: string | null;
}) {
  const resolved = visitStatus
    ? visitStatusBadge(visitStatus)
    : status
      ? resolveStatusBadge(status)
      : { label: label ?? "Unknown", tone: tone ?? "neutral" };
  const text = label ?? resolved.label;
  const className = `status ${resolved.tone === "neutral" ? "" : resolved.tone}`.trim();

  return (
    <span className={className} title={text}>
      <i aria-hidden="true" />
      {text}
    </span>
  );
}

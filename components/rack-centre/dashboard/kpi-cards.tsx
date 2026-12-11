import { Clock3, FileText, LogOut, UserCheck, type LucideIcon } from "lucide-react";

import type { CommandCentreKpi } from "@/lib/rack-centre/command-centre-data";

const ACCENTS: Record<string, { icon: LucideIcon; accent: string }> = {
  "Active Requests": { icon: FileText, accent: "" },
  "Visitors Onsite": { icon: UserCheck, accent: "teal" },
  "Pending Pre-Check-In": { icon: Clock3, accent: "purple" },
  "Pending Check-Out": { icon: LogOut, accent: "orange" },
};

export function CommandCentreKpiCards({ kpis }: { kpis: CommandCentreKpi[] }) {
  return (
    <div className="metrics">
      {kpis.map((kpi) => {
        const accent = ACCENTS[kpi.label] ?? ACCENTS["Active access requests"];
        const Icon = accent.icon;
        return (
          <article className="metric-card" key={kpi.label}>
            <div className="metric-top">
              <span>{kpi.label}</span>
              <span className={`metric-icon ${accent.accent}`.trim()}>
                <Icon size={18} aria-hidden />
              </span>
            </div>
            <div className="metric-value">{kpi.value === null ? "—" : kpi.value}</div>
            <div className="metric-foot">
              <span>{kpi.note}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

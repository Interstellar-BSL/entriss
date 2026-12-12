import { RackIcon } from "@/components/rack-centre/shell/icon";
import type { CommandCentreKpi } from "@/lib/rack-centre/command-centre-data";

const TONES: Record<string, { tone: string; icon: string }> = {
  "Active Requests": { tone: "blue", icon: "file" },
  "Visitors Onsite": { tone: "green", icon: "users" },
  "Pending Pre-Check-In": { tone: "amber", icon: "history" },
  "Pending Check-Out": { tone: "red", icon: "logout" },
};

export function CommandCentreKpiCards({ kpis }: { kpis: CommandCentreKpi[] }) {
  return (
    <div className="metrics-grid">
      {kpis.map((kpi) => {
        const tone = TONES[kpi.label] ?? TONES["Active Requests"];
        return (
          <div className="metric" key={kpi.label}>
            <div className={`metric-icon ${tone.tone === "blue" ? "" : tone.tone}`.trim()}>
              <RackIcon name={tone.icon} />
            </div>
            <div>
              <span>{kpi.label}</span>
              <strong>{kpi.value === null ? "—" : kpi.value}</strong>
              <small>{kpi.note}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

import type { ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";

const WIDTH = 1100;
const HEIGHT = 230;
const PAD = { left: 36, right: 24, top: 16, bottom: 28 };

const SERIES = [
  { key: "accessRequests" as const, label: "Access Requests", stroke: "#0876c9", fill: "#0876c9" },
  { key: "checkIns" as const, label: "Check-Ins", stroke: "#0e4f86", fill: "#0e4f86" },
  { key: "checkOuts" as const, label: "Check-Outs", stroke: "#5aa6de", fill: "#5aa6de" },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothPath(points: Array<{ x: number; y: number }>, floor: number, ceiling: number) {
  const firstPoint = points[0];
  if (!firstPoint) {
    return "";
  }
  let path = `M ${firstPoint.x} ${firstPoint.y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    if (!current || !next) {
      continue;
    }
    const previous = points[index - 1] ?? current;
    const after = points[index + 2] ?? next;
    const control1 = {
      x: current.x + (next.x - previous.x) / 6,
      y: clamp(current.y + (next.y - previous.y) / 6, ceiling, floor),
    };
    const control2 = {
      x: next.x - (after.x - current.x) / 6,
      y: clamp(next.y - (after.y - current.y) / 6, ceiling, floor),
    };
    path += ` C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${next.x} ${next.y}`;
  }
  return path;
}

export function VisitorActivityTrend({
  points,
  note,
  includeAccessRequests,
}: {
  points: ActivityTrendPoint[];
  note: string | null;
  includeAccessRequests: boolean;
}) {
  const series = includeAccessRequests ? SERIES : SERIES.filter((item) => item.key !== "accessRequests");
  const total = points.reduce((sum, point) => {
    const requests = includeAccessRequests ? point.accessRequests : 0;
    return sum + requests + point.checkIns + point.checkOuts;
  }, 0);
  const peak = Math.max(1, ...points.flatMap((point) => series.map((item) => point[item.key])));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const baseline = PAD.top + innerHeight;
  const xAt = (index: number) =>
    PAD.left + (points.length <= 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth);
  const yAt = (value: number) => baseline - (value / peak) * innerHeight;
  const ticks = peak <= 4 ? Array.from({ length: peak + 1 }, (_, index) => index) : [0, Math.round(peak / 2), peak];
  const summary = points
    .map((point) => {
      const requests = includeAccessRequests ? `${point.accessRequests} access requests, ` : "";
      return `${point.label}: ${requests}${point.checkIns} check-ins, ${point.checkOuts} check-outs`;
    })
    .join(". ");

  return (
    <section className="panel trend-panel">
      <div className="panel-header">
        <div>
          <h2>Visitor Activity Trend</h2>
          <p>{total === 0 && !note ? "No activity in the last 7 days" : "Last 7 days"}</p>
        </div>
        <ul className="trend-legend">
          {series.map((item) => (
            <li key={item.key}>
              <span style={{ background: item.stroke }} />
              {item.label}
            </li>
          ))}
        </ul>
      </div>
      {note || points.length === 0 ? (
        <p className="empty">{note ?? "The activity trend is unavailable."}</p>
      ) : (
        <svg
          className="trend-chart"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`Visitor activity for the last 7 days. ${summary}`}
        >
          {ticks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y} y2={y} className="trend-grid" />
                <text x={PAD.left - 8} y={y + 3} textAnchor="end">
                  {tick}
                </text>
              </g>
            );
          })}
          {series.map((item) => {
            const coords = points.map((point, index) => ({ x: xAt(index), y: yAt(point[item.key]) }));
            const line = smoothPath(coords, baseline, PAD.top);
            const last = coords[coords.length - 1];
            const first = coords[0];
            const area = `${line} L ${last?.x ?? PAD.left} ${baseline} L ${first?.x ?? PAD.left} ${baseline} Z`;
            return (
              <g key={item.key}>
                <path d={area} fill={item.fill} opacity="0.12" />
                <path d={line} fill="none" stroke={item.stroke} strokeWidth="2.4" strokeLinejoin="round" />
                {coords.map((coord, index) =>
                  (points[index]?.[item.key] ?? 0) > 0 ? (
                    <circle key={`${item.key}-${points[index]?.label ?? index}`} cx={coord.x} cy={coord.y} r="3" fill={item.stroke} />
                  ) : null,
                )}
              </g>
            );
          })}
          {points.map((point, index) => (
            <text key={point.label} x={xAt(index)} y={HEIGHT - 8} textAnchor="middle">
              {point.label}
            </text>
          ))}
        </svg>
      )}
    </section>
  );
}

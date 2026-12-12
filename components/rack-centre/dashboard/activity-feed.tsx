import type { CommandCentreFeedItem } from "@/lib/rack-centre/command-centre-data";

function feedInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "—";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ActivityFeed({
  items,
  note,
}: {
  items: CommandCentreFeedItem[];
  note: string | null;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Recent Visitor Activity</h2>
          <p>Live events from reception and kiosk</p>
        </div>
        <span className="text-btn">
          Recent <span className="live-dot" />
        </span>
      </div>
      {note ? (
        <p className="empty">{note}</p>
      ) : items.length === 0 ? (
        <p className="empty">No invitations, check-ins, or check-outs yet.</p>
      ) : (
        <div className="activity-list">
          {items.map((item) => (
            <div className="activity" key={item.id}>
              <span className="avatar md">{feedInitials(item.label)}</span>
              <div>
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </div>
              <time>{item.time}</time>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

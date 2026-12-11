import type { CommandCentreFeedItem } from "@/lib/rack-centre/command-centre-data";

export function ActivityFeed({
  items,
  note,
}: {
  items: CommandCentreFeedItem[];
  note: string | null;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Recent activity</h2>
          <p>Invitations, arrivals, and departures</p>
        </div>
      </div>
      {note ? (
        <p className="empty">{note}</p>
      ) : items.length === 0 ? (
        <p className="empty">No invitations, check-ins, or check-outs yet.</p>
      ) : (
        <ol className="activity-list">
          {items.map((item) => (
            <li key={item.id}>
              <span className="activity-mark" data-kind={item.kind} />
              <div className="activity-copy">
                <strong>{item.label}</strong>
                <span>{item.detail}</span>
              </div>
              <time>{item.time}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

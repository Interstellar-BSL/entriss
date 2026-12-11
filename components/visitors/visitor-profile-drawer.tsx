"use client";

import { useEffect, useState } from "react";

import { ActivityViewer } from "@/components/activity/activity-viewer";
import { Drawer } from "@/components/ui/drawer";
import { VisitorPreCheckInStatus } from "@/components/rack-centre/precheckin/visitor-precheck-status";
import { useRackCentreVisual } from "@/components/rack-centre/visual";
import { Visitor360Overview } from "@/components/visitors/visitor-360-overview";
import { VisitorDocumentsPanel } from "@/components/visitors/visitor-documents-panel";
import { VisitorIdentityPanel } from "@/components/visitors/visitor-identity-panel";
import { VisitorInsightsPanel } from "@/components/visitors/visitor-insights-panel";
import { VisitorNotesPanel } from "@/components/visitors/visitor-notes-panel";
import { VisitorPhotoPanel } from "@/components/visitors/visitor-photo-panel";
import { VisitorTagsPanel } from "@/components/visitors/visitor-tags-panel";
import { VisitorTimelinePanel } from "@/components/visitors/visitor-timeline-panel";
import { apiFetch } from "@/lib/api/client";
import { listHse, type HseRecord } from "@/lib/api/hse";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { listVisits } from "@/lib/api/visits";
import {
  getVisitorInsights,
  getVisitorTags,
  type VisitorInsightsData,
  type VisitorRecord,
} from "@/lib/api/visitors";
import type { VisitorTag } from "@/lib/visitors/tags";
import { cn } from "@/lib/utils/cn";

type Visitor360Tab =
  | "overview"
  | "identity"
  | "timeline"
  | "activity"
  | "insights"
  | "notes"
  | "hse";

const TABS: Array<{ id: Visitor360Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "identity", label: "Identity" },
  { id: "timeline", label: "Timeline" },
  { id: "activity", label: "Activity" },
  { id: "insights", label: "Insights" },
  { id: "notes", label: "Notes" },
];

export function VisitorProfileDrawer({
  visitor,
  open,
  onClose,
}: {
  visitor: VisitorRecord | null;
  open: boolean;
  onClose: () => void;
}) {
  const rackCentre = useRackCentreVisual();
  const [tab, setTab] = useState<Visitor360Tab>("overview");
  const [tags, setTags] = useState<VisitorTag[]>([]);
  const [insights, setInsights] = useState<VisitorInsightsData | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [hseHistory, setHseHistory] = useState<HseRecord[]>([]);
  const [identity, setIdentity] = useState<{
    status: string;
    provider: string | null;
    reference: string | null;
    checkedAt: string | null;
  } | null>(null);

  useEffect(() => {
    if (!visitor || !open) {
      return;
    }

    const visitorId = visitor.id;
    setTab("overview");
    let cancelled = false;

    async function loadOverviewData() {
      setInsightsLoading(true);
      setInsights(null);
      setTags([]);
      setIsCheckedIn(false);

      const [tagsResult, insightsResult, activeVisitsResult] =
        await Promise.allSettled([
          getVisitorTags(visitorId),
          getVisitorInsights(visitorId),
          listVisits({
            visitorId,
            status: "CHECKED_IN",
            limit: 1,
          }),
        ]);

      if (cancelled) {
        return;
      }

      if (tagsResult.status === "fulfilled") {
        setTags(tagsResult.value.tags);
      }

      if (insightsResult.status === "fulfilled") {
        setInsights(insightsResult.value.insights);
      }

      if (activeVisitsResult.status === "fulfilled") {
        setIsCheckedIn(activeVisitsResult.value.pagination.total > 0);
      }

      setInsightsLoading(false);
    }

    if (rackCentre) {
      void apiFetch<{
        identity: {
          status: string;
          provider: string | null;
          reference: string | null;
          checkedAt: string | null;
        };
      }>(`/api/v1/visitors/${visitorId}/identity`)
        .then((result) => {
          if (!cancelled) {
            setIdentity(result.identity);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setIdentity(null);
          }
        });
      void listHse({ visitorId })
        .then((result) => {
          if (!cancelled) {
            setHseHistory(result.items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHseHistory([]);
          }
        });
    } else {
      setHseHistory([]);
      setIdentity(null);
    }

    void loadOverviewData();

    return () => {
      cancelled = true;
    };
  }, [open, visitor, rackCentre]);

  if (!visitor) {
    return null;
  }

  const tabs = rackCentre
    ? [
        { id: "overview" as const, label: "Pre-check-in" },
        { id: "hse" as const, label: "HSE" },
      ]
    : TABS;
  const currentHse = hseHistory[0] ?? null;
  const fullName = `${visitor.firstName} ${visitor.lastName}`;
  const initials = `${visitor.firstName.charAt(0)}${visitor.lastName.charAt(0)}`.toUpperCase();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={rackCentre ? undefined : fullName}
      className={rackCentre ? "rc-detail w-full max-w-none" : "max-w-2xl"}
      overlayClassName={rackCentre ? "rc-workspace-drawer" : undefined}
    >
      <div className="space-y-4">
        {rackCentre ? (
          <div className="rc-profile">
            <div className="rc-profile-grid">
              <section className="panel">
                <div className="rc-identity">
                  <span className="rc-avatar" aria-hidden="true">
                    {initials}
                  </span>
                  <div>
                    <h2>{fullName}</h2>
                    <p>
                      {[visitor.company, visitor.email].filter(Boolean).join(" · ") ||
                        "No company or email on file"}
                    </p>
                    <span className={isCheckedIn ? "badge positive" : "badge"}>
                      {isCheckedIn ? "Checked in" : "Not on site"}
                    </span>
                  </div>
                </div>
                <dl className="rc-fields">
                  <div>
                    <dt>Phone</dt>
                    <dd>{visitor.phone || "—"}</dd>
                  </div>
                  <div>
                    <dt>HSE</dt>
                    <dd>{currentHse?.status ?? "Not started"}</dd>
                  </div>
                  <div>
                    <dt>HSE completed</dt>
                    <dd>{formatDisplayDateTime(currentHse?.completedAt) ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>HSE expiry</dt>
                    <dd>{formatDisplayDateTime(currentHse?.validUntil) ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Identity</dt>
                    <dd>{identity?.status ?? "Not started"}</dd>
                  </div>
                  <div>
                    <dt>Identity provider</dt>
                    <dd>{identity?.provider ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Identity reference</dt>
                    <dd>{identity?.reference ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Identity date</dt>
                    <dd>{formatDisplayDateTime(identity?.checkedAt) ?? "—"}</dd>
                  </div>
                </dl>
              </section>
            </div>
          </div>
        ) : null}
        <nav
          className={
            rackCentre
              ? "rc-underline-tabs"
              : "flex flex-wrap gap-1 border-b border-[var(--border)] pb-3"
          }
          aria-label="Visitor 360 sections"
        >
          {tabs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTab(entry.id)}
              className={cn(
                rackCentre
                  ? undefined
                  : "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                !rackCentre &&
                  (tab === entry.id
                    ? "bg-[var(--brand-primary)] text-[var(--on-brand)]"
                    : "text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"),
                rackCentre && tab === entry.id && "is-active",
              )}
            >
              {entry.label}
            </button>
          ))}
        </nav>

        {tab === "hse" ? (
          <section className="panel">
            <h3>HSE history</h3>
            {hseHistory.length === 0 ? (
              <p>No induction has been started for this visitor.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Completed</th>
                      <th>Valid until</th>
                      <th>Version</th>
                      <th>By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hseHistory.map((item) => (
                      <tr key={item.id}>
                        <td>{item.status}</td>
                        <td>{formatDisplayDateTime(item.completedAt) ?? "—"}</td>
                        <td>{formatDisplayDateTime(item.validUntil) ?? "—"}</td>
                        <td>{item.courseVersion}</td>
                        <td>{item.completedBy || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        {tab === "overview" ? (
          <>
            <VisitorPreCheckInStatus visitorId={visitor.id} />
            {rackCentre ? null : (
              <Visitor360Overview
                visitor={visitor}
                tags={tags}
                insights={insights}
                insightsLoading={insightsLoading}
                isCheckedIn={isCheckedIn}
              />
            )}
          </>
        ) : null}

        {tab === "identity" ? (
          <div className="space-y-4">
            <VisitorIdentityPanel visitor={visitor} />
            <VisitorPhotoPanel visitor={visitor} />
            <VisitorDocumentsPanel visitorId={visitor.id} />
          </div>
        ) : null}

        {tab === "timeline" ? (
          <VisitorTimelinePanel visitorId={visitor.id} />
        ) : null}

        {tab === "activity" ? (
          <ActivityViewer
            filters={{ visitorId: visitor.id }}
            emptyMessage="No activity recorded for this visitor yet."
          />
        ) : null}

        {tab === "insights" ? (
          <VisitorInsightsPanel
            visitorId={visitor.id}
            tags={tags}
            initialInsights={insights}
          />
        ) : null}

        {tab === "notes" ? (
          <div className="space-y-4">
            <VisitorTagsPanel
              visitorId={visitor.id}
              onTagsChange={setTags}
            />
            <VisitorNotesPanel visitorId={visitor.id} />
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}

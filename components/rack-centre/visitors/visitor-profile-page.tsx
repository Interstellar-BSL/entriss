"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useId, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { ApiError } from "@/lib/api/client";
import {
  getRackCentreVisitorProfile,
  updateRackCentreVisitorProfile,
  type RackCentreVisitorProfile,
} from "@/lib/api/visitors";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { hseBadge, identityCompliance } from "@/lib/rack-centre/visitor-compliance";
import {
  deviceComplianceIcon,
  fingerprintComplianceIcon,
  hseComplianceIcon,
  identityComplianceIcon,
  type ComplianceIcon,
} from "@/lib/rack-centre/visitor-profile";

import "@/components/rack-centre/access-requests/access-requests.css";
import "./visitor-profile.css";

const TABS = ["Overview", "Visits", "Compliance", "Devices", "Activity"] as const;
type ProfileTab = (typeof TABS)[number];

export function VisitorProfilePage({ visitorId }: { visitorId: string }) {
  const router = useRouter();
  const { data: session } = useSession();
  const canEdit = (session?.user?.permissions ?? []).includes(PERMISSIONS.VISITOR_UPDATE);
  const [profile, setProfile] = useState<RackCentreVisitorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>("Overview");
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProfile(await getRackCentreVisitorProfile(visitorId));
    } catch (err) {
      setProfile(null);
      setError(err instanceof ApiError ? err.message : "Could not load this visitor.");
    } finally {
      setLoading(false);
    }
  }, [visitorId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="visitor-profile">
      <Link className="back-link" href="/visitors">
        ← Visitor Directory
      </Link>
      {loading ? <p className="empty">Loading visitor…</p> : null}
      {!loading && error ? (
        <p className="notice alert" role="alert">
          {error}{" "}
          <button type="button" className="text-action" onClick={() => void load()}>
            Retry
          </button>
        </p>
      ) : null}
      {profile ? (
        <>
          <ProfileHeader
            profile={profile}
            canEdit={canEdit}
            onEdit={() => setEditing(true)}
          />
          <div className="tabs" role="tablist" aria-label="Visitor profile">
            {TABS.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                id={`profile-tab-${item}`}
                className={tab === item ? "active" : ""}
                aria-selected={tab === item}
                aria-controls={`profile-panel-${item}`}
                tabIndex={tab === item ? 0 : -1}
                onClick={() => setTab(item)}
                onKeyDown={(event) => {
                  const index = TABS.indexOf(item);
                  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                    event.preventDefault();
                    const next = event.key === "ArrowRight" ? index + 1 : index - 1;
                    const target = TABS[(next + TABS.length) % TABS.length] ?? item;
                    setTab(target);
                    document.getElementById(`profile-tab-${target}`)?.focus();
                  }
                }}
              >
                {item}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`profile-panel-${tab}`}
            aria-labelledby={`profile-tab-${tab}`}
          >
            {tab === "Overview" ? <Overview profile={profile} /> : null}
            {tab === "Visits" ? (
              <Visits
                profile={profile}
                onOpen={(id) => router.push(`/visits/${id}`)}
              />
            ) : null}
            {tab === "Compliance" ? <ComplianceTab profile={profile} /> : null}
            {tab === "Devices" ? <Devices profile={profile} /> : null}
            {tab === "Activity" ? <Activity profile={profile} /> : null}
          </div>
          {editing ? (
            <EditDialog
              profile={profile}
              onClose={() => setEditing(false)}
              onSaved={(next) => {
                setProfile(next);
                setEditing(false);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function ProfileHeader({
  profile,
  canEdit,
  onEdit,
}: {
  profile: RackCentreVisitorProfile;
  canEdit: boolean;
  onEdit: () => void;
}) {
  const name = `${profile.visitor.firstName} ${profile.visitor.lastName}`.trim();
  const subtitle = [profile.visitor.company?.trim() || "Company not specified", profile.visitor.email?.trim() || "Email not specified"].join(" · ");
  return (
    <div className="profile-head">
      <span className="avatar lg">
        {profile.visitor.photoUrl ? <img src={profile.visitor.photoUrl} alt="" /> : initials(name)}
      </span>
      <div>
        <div className="eyebrow">{profile.verification.eyebrow}</div>
        <h1>{name}</h1>
        <p>{subtitle}</p>
      </div>
      {canEdit ? (
        <button type="button" className="btn" onClick={onEdit}>
          Edit profile
        </button>
      ) : null}
    </div>
  );
}

function Overview({ profile }: { profile: RackCentreVisitorProfile }) {
  const visit = profile.currentVisit;
  const tone = visit?.statusLabel.startsWith("Onsite") ? "success" : visit ? "info" : "";
  return (
    <div className="profile-grid">
      <section className="panel profile-main">
        <h2>Current visit</h2>
        {visit ? (
          <div className="current-visit">
            <div>
              <span>Request</span>
              <strong>{visit.reference}</strong>
            </div>
            <div>
              <span>Access window</span>
              <strong>{visit.window}</strong>
            </div>
            <div>
              <span>Location</span>
              <strong>{visit.location}</strong>
            </div>
            <span className={`status ${tone}`.trim()}>
              <i />
              {visit.statusLabel}
            </span>
          </div>
        ) : (
          <p className="empty">No current or upcoming visit.</p>
        )}
        <h2>Contact information</h2>
        <div className="info-grid">
          <div>
            <span>Email</span>
            <strong>{profile.visitor.email?.trim() || "Email not specified"}</strong>
          </div>
          <div>
            <span>Phone</span>
            <strong>{profile.visitor.phone?.trim() || "Phone not specified"}</strong>
          </div>
          <div>
            <span>Company</span>
            <strong>{profile.visitor.company?.trim() || "Company not specified"}</strong>
          </div>
          <div>
            <span>Profile created</span>
            <strong>{profile.visitor.createdLabel}</strong>
          </div>
        </div>
      </section>
      <aside className="panel compliance-card">
        <h2>Compliance</h2>
        <ComplianceRow
          label="Identity verification"
          value={profile.verification.value}
          detail={profile.verification.checkedLabel}
          mark={identityComplianceIcon(profile.verification.status)}
        />
        <ComplianceRow
          label="HSE induction"
          value={profile.hse.status}
          detail={profile.hse.detail}
          mark={hseComplianceIcon(profile.hse.status)}
        />
        <ComplianceRow
          label="Fingerprint"
          value={profile.fingerprint.value}
          detail={profile.fingerprint.detail}
          mark={fingerprintComplianceIcon(profile.fingerprint.value)}
        />
        <ComplianceRow
          label="Device declaration"
          value={profile.devices.value}
          detail={profile.devices.detail}
          mark={deviceComplianceIcon(profile.devices.items.length > 0)}
        />
      </aside>
    </div>
  );
}

function ComplianceRow({
  label,
  value,
  detail,
  mark,
}: {
  label: string;
  value: string;
  detail: string;
  mark: ComplianceIcon;
}) {
  return (
    <div className="compliance-row">
      <span className={`check-circle ${mark.tone}`}>
        <RackIcon name={mark.icon} size={13} />
      </span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

function Visits({
  profile,
  onOpen,
}: {
  profile: RackCentreVisitorProfile;
  onOpen: (id: string) => void;
}) {
  if (profile.visits.length === 0) {
    return <p className="empty">No visits are recorded for this visitor.</p>;
  }
  return (
    <section className="panel table-panel">
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Request</th>
              <th>Location</th>
              <th>Approved window</th>
              <th>Visit status</th>
              <th>Check-in</th>
              <th>Check-out</th>
            </tr>
          </thead>
          <tbody>
            {profile.visits.map((visit) => (
              <tr key={visit.id} tabIndex={0} onClick={() => onOpen(visit.id)} onKeyDown={(event) => {
                if (event.key === "Enter") {
                  onOpen(visit.id);
                }
              }}>
                <td><strong>{visit.reference}</strong></td>
                <td>{visit.location}</td>
                <td>{visit.window}</td>
                <td>
                  <span className={`status ${visit.statusLabel.startsWith("Onsite") ? "success" : ""}`.trim()}>
                    <i />
                    {visit.statusLabel}
                  </span>
                </td>
                <td>{visit.checkedIn}</td>
                <td>{visit.checkedOut}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ComplianceTab({ profile }: { profile: RackCentreVisitorProfile }) {
  const identity = identityCompliance(profile.verification.status);
  const hse = hseBadge(profile.hse.status);
  return (
    <div className="profile-grid">
      <section className="panel profile-main compliance-detail">
        <h2>Identity verification</h2>
        <div className="info-grid">
          <div>
            <span>Status</span>
            <strong><span className={`status ${identity.tone}`.trim()}><i />{identity.label}</span></strong>
          </div>
          <div>
            <span>Provider</span>
            <strong>{profile.verification.provider?.trim() || "Not recorded"}</strong>
          </div>
          <div>
            <span>Verification reference</span>
            <strong>{profile.verification.reference?.trim() || "Not recorded"}</strong>
          </div>
          <div>
            <span>Verification date</span>
            <strong>{profile.verification.checkedLabel}</strong>
          </div>
        </div>
        <h2>HSE induction</h2>
        {profile.hse.history.length === 0 ? <p className="empty">No induction is recorded.</p> : (
          <div className="info-grid">
            {profile.hse.history.map((row, index) => (
              <div key={`${row.course}-${index}`}>
                <span>{row.course}</span>
                <strong><span className={`status ${hseBadge(row.status).tone}`.trim()}><i />{row.status}</span></strong>
                <small>Completed {row.completedLabel} · Valid {row.validLabel} · Version {row.courseVersion}</small>
              </div>
            ))}
          </div>
        )}
      </section>
      <aside className="panel compliance-card">
        <h2>Fingerprint</h2>
        <ComplianceRow
          label="Enrollment"
          value={profile.fingerprint.value}
          detail={profile.fingerprint.detail}
          mark={fingerprintComplianceIcon(profile.fingerprint.value)}
        />
        <p className="hint">Current induction: {hse.label}. {profile.hse.detail}</p>
      </aside>
    </div>
  );
}

function Devices({ profile }: { profile: RackCentreVisitorProfile }) {
  if (profile.devices.items.length === 0) {
    return <p className="empty">{profile.devices.value}. {profile.devices.detail}</p>;
  }
  return (
    <section className="panel profile-main">
      <h2>Declared devices</h2>
      <div className="info-grid">
        {profile.devices.items.map((item, index) => (
          <div key={`${item.reference}-${item.type}-${index}`}>
            <span>{item.reference}</span>
            <strong>{item.type}</strong>
            <small>{item.description} · Model {item.model} · Serial {item.serial}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function Activity({ profile }: { profile: RackCentreVisitorProfile }) {
  if (profile.activity.length === 0) {
    return <p className="empty">No activity is recorded for this visitor.</p>;
  }
  return (
    <section className="panel profile-main">
      <h2>Activity</h2>
      {profile.activity.map((event) => (
        <div className="event-line" key={event.id}>
          <span>
            <RackIcon name="history" size={16} />
          </span>
          <div>
            <strong>{event.label}</strong>
            <small>
              {event.actor} · {lagosStamp(event.at)} · {event.outcome}
            </small>
          </div>
        </div>
      ))}
    </section>
  );
}

function EditDialog({
  profile,
  onClose,
  onSaved,
}: {
  profile: RackCentreVisitorProfile;
  onClose: () => void;
  onSaved: (profile: RackCentreVisitorProfile) => void;
}) {
  const titleId = useId();
  const imported = profile.visitor.imported;
  const [firstName, setFirstName] = useState(profile.visitor.firstName);
  const [lastName, setLastName] = useState(profile.visitor.lastName);
  const [company, setCompany] = useState(profile.visitor.company ?? "");
  const [email, setEmail] = useState(profile.visitor.email ?? "");
  const [phone, setPhone] = useState(profile.visitor.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const emailLocked = imported && Boolean(profile.visitor.email);
  const phoneLocked = imported && Boolean(profile.visitor.phone);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="filter-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="filter-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>Edit profile</h2>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setSaving(true);
            setError(null);
            void updateRackCentreVisitorProfile(profile.visitor.id, {
              firstName,
              lastName,
              company,
              email,
              phone,
            })
              .then(onSaved)
              .catch((err: unknown) => {
                setError(err instanceof ApiError ? err.message : "Could not save this profile.");
              })
              .finally(() => setSaving(false));
          }}
        >
          <div className="filter-grid">
            <label>
              First name
              <input value={firstName} disabled={imported} onChange={(event) => setFirstName(event.target.value)} />
            </label>
            <label>
              Last name
              <input value={lastName} disabled={imported} onChange={(event) => setLastName(event.target.value)} />
            </label>
            <label>
              Company
              <input value={company} disabled={imported} onChange={(event) => setCompany(event.target.value)} />
            </label>
            <label>
              Email
              <input value={email} disabled={emailLocked} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label>
              Phone
              <input value={phone} disabled={phoneLocked} onChange={(event) => setPhone(event.target.value)} />
            </label>
          </div>
          {imported ? <p className="hint">Imported name, company, and existing contact details stay with the approved request.</p> : null}
          {error ? <p className="filter-error" role="alert">{error}</p> : null}
          <div className="filter-actions">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <div className="filter-actions-end">
              <button type="submit" className="btn primary" disabled={saving}>
                {saving ? "Saving…" : "Save profile"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function lagosStamp(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not recorded";
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

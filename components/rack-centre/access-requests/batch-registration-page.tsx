"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { ApiError } from "@/lib/api/client";
import {
  addAccessRequestVisitor,
  getAccessRequest,
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";

interface AddedVisitor {
  fullName: string;
  reference: string;
  requestId: string;
  reusedProfile: boolean;
  originalVisitorCount: number;
  visitorCount: number;
  invitationNote: string | null;
}

const EMPTY = {
  fullName: "",
  company: "",
  email: "",
  phone: "",
  designation: "",
  reason: "",
};

export function BatchRegistrationPage() {
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("request") ?? "";
  const [requests, setRequests] = useState<AccessRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [requestId, setRequestId] = useState(requestedId);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<AddedVisitor | null>(null);

  useEffect(() => {
    const now = Date.now();
    const open = (item: AccessRequestSummary) =>
      !item.windowEnd || new Date(item.windowEnd).getTime() >= now;
    void Promise.all([
      listAccessRequests({ limit: 100 }),
      requestedId
        ? getAccessRequest(requestedId).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([result, detail]) => {
        const items = result.items.filter(open);
        if (detail && open(detail.accessRequest) && !items.some((item) => item.id === detail.accessRequest.id)) {
          items.unshift(detail.accessRequest);
        }
        setRequests(items);
      })
      .catch(() => setRequests([]))
      .finally(() => setLoading(false));
  }, [requestedId]);

  useEffect(() => {
    if (requestedId) {
      setRequestId(requestedId);
    }
  }, [requestedId]);

  const selected = useMemo(
    () => requests.find((item) => item.id === requestId) ?? null,
    [requests, requestId],
  );
  const summary = added
    ? {
        reference: added.reference,
        original: added.originalVisitorCount,
        current: added.visitorCount,
      }
    : selected
      ? {
          reference: selected.reference || selected.odooId,
          original: selected.originalVisitorCount,
          current: selected.visitorCount,
        }
      : null;

  function update(field: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: string[] = [];
    if (!requestId) {
      nextErrors.push("Select an approved request.");
    }
    if (form.fullName.trim().split(/\s+/).filter(Boolean).length < 2) {
      nextErrors.push("Enter a first and last name.");
    }
    if (!form.email.trim()) {
      nextErrors.push("Enter an email address.");
    }
    if (form.phone.trim().length < 5) {
      nextErrors.push("Enter a phone number.");
    }
    if (form.reason.trim().length < 3) {
      nextErrors.push("Enter the reason this visitor is being added.");
    }
    setErrors(nextErrors);
    setAdded(null);
    if (nextErrors.length > 0 || !requestId) {
      return;
    }

    setBusy(true);
    try {
      const result = await addAccessRequestVisitor(requestId, form);
      const visitor = result.visitor;
      setAdded({
        fullName: visitor.fullName,
        reference: visitor.reference,
        requestId,
        reusedProfile: visitor.reusedProfile,
        originalVisitorCount: visitor.originalVisitorCount,
        visitorCount: visitor.visitorCount,
        invitationNote: visitor.invitation
          ? visitor.invitation.emailStatus === "sent" ||
            visitor.invitation.emailStatus === "delivered"
            ? `Invitation sent to ${form.email.trim()}.`
            : visitor.invitation.error ?? "The invitation email could not be sent."
          : "The invitation could not be created.",
      });
      setForm(EMPTY);
      setRequests((current) =>
        current.map((item) =>
          item.id === requestId
            ? {
                ...item,
                originalVisitorCount: visitor.originalVisitorCount,
                visitorCount: visitor.visitorCount,
              }
            : item,
        ),
      );
    } catch (err) {
      setErrors([
        err instanceof ApiError ? err.message : "This visitor could not be added.",
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <RackCentreScreen
      section="Batch registration"
      title="Batch registration"
      description="Add an unexpected visitor to an approved request. The Odoo source record is not changed. The addition is queued for outbound synchronisation."
    >
      <div className="page-grid">
        <section className="panel content-card">
          <h2>Additional visitor details</h2>
          <p className="rc-library-summary">
            The visitor is added only in this workspace. Pre-check-in, the visit QR, kiosk, and
            reception then follow the same path as an imported visitor.
          </p>
          {added ? (
            <div className="batch-success">
              <h3>{added.fullName} added to {added.reference}</h3>
              <p>
                {added.reusedProfile
                  ? "An existing visitor profile was used. A second profile was not created."
                  : "A visitor profile was created for this request."}
              </p>
              <p>
                Visitors on this request: {added.originalVisitorCount} / {added.visitorCount}
              </p>
              <p>{added.invitationNote}</p>
              <p>The visit QR is issued when pre-check-in is complete.</p>
              <div className="form-actions">
                <Link className="outline-btn" href={`/access-requests/${added.requestId}`}>
                  Open request
                </Link>
                <button type="button" className="primary-btn" onClick={() => setAdded(null)}>
                  Add another
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void submit(event)}>
              <div className="form-grid">
                <label className="field">
                  Approved request
                  <select
                    value={requestId}
                    onChange={(event) => setRequestId(event.target.value)}
                    disabled={loading}
                  >
                    <option value="">Select an approved request</option>
                    {requests.map((item) => (
                      <option key={item.id} value={item.id}>
                        {(item.reference || item.odooId) +
                          (item.companyName ? ` · ${item.companyName}` : "")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Full name
                  <input
                    value={form.fullName}
                    onChange={(event) => update("fullName", event.target.value)}
                    placeholder="First and last name"
                    autoComplete="name"
                  />
                </label>
                <label className="field">
                  Email address
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => update("email", event.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                  />
                </label>
                <label className="field">
                  Company
                  <input
                    value={form.company}
                    onChange={(event) => update("company", event.target.value)}
                    placeholder="Company name"
                    autoComplete="organization"
                  />
                </label>
                <label className="field">
                  Phone
                  <input
                    value={form.phone}
                    onChange={(event) => update("phone", event.target.value)}
                    placeholder="Phone number"
                    autoComplete="tel"
                  />
                </label>
                <label className="field">
                  Designation
                  <input
                    value={form.designation}
                    onChange={(event) => update("designation", event.target.value)}
                    placeholder="Role or title"
                  />
                </label>
                <label className="field wide">
                  Reason for addition
                  <textarea
                    value={form.reason}
                    onChange={(event) => update("reason", event.target.value)}
                    placeholder="Why is this visitor being added?"
                    rows={4}
                  />
                </label>
              </div>
              {errors.length > 0 ? (
                <div className="notice alert" role="alert">
                  {errors.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </div>
              ) : null}
              <div className="form-actions">
                <button type="submit" className="primary-btn" disabled={busy}>
                  {busy ? "Adding visitor…" : "Add visitor"}
                </button>
              </div>
            </form>
          )}
        </section>

        <aside className="panel content-card">
          <h2>Registration summary</h2>
          <p className="rc-library-summary">Request details</p>
          <div className="info-list">
            <div>
              <small>Request</small>
              <strong>{summary?.reference ?? "—"}</strong>
            </div>
            <div>
              <small>Approved / on request</small>
              <strong>
                {summary ? `${summary.original} / ${summary.current}` : "—"}
              </strong>
            </div>
          </div>
          <p className="notice">
            Approved is the count imported from Odoo. On request includes visitors added here.
            The live Odoo record is not changed. An outbound event is recorded for this addition.
          </p>
        </aside>
      </div>
    </RackCentreScreen>
  );
}

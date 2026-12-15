"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  ApprovedRequestPicker,
  approvedRequestOptionLabel,
} from "@/components/rack-centre/access-requests/approved-request-picker";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { ApiError } from "@/lib/api/client";
import {
  addAccessRequestVisitor,
  getAccessRequest,
  issuePreCheckInLink,
  resendPreCheckInInvitation,
  type AccessRequestDetail,
  type AccessRequestSummary,
  type InvitationEmailReceipt,
} from "@/lib/api/access-requests";
import {
  addBatchVisitorSchema,
  isInsideAccessWindow,
} from "@/lib/rack-centre/batch-registration";
import { formatApprovedWindow, requestWindowStatus } from "@/lib/rack-centre/request-window-status";

import "./batch-registration.css";

interface Draft {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  reason: string;
  confirmed: boolean;
}

interface FieldErrors {
  request?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  reason?: string;
  confirmed?: string;
}

interface AddedVisitor {
  fullName: string;
  reference: string;
  requestId: string;
  requestVisitorId: string;
  visitorCount: number;
  invitation: {
    emailStatus: InvitationEmailReceipt["status"];
    error: string | null;
  } | null;
  odooSync: {
    status: string;
    mode: string | null;
    odooVisitorId: string | null;
    errorSummary: string | null;
    invitationDeferred: boolean;
  } | null;
}

const EMPTY: Draft = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  reason: "",
  confirmed: false,
};

const FIELD_ORDER = ["request", "firstName", "lastName", "email", "phone", "reason", "confirmed"] as const;

export function BatchRegistrationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("request") ?? "";
  const dialogRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const selectedRef = useRef<AccessRequestSummary | null>(null);

  const [selected, setSelected] = useState<AccessRequestSummary | null>(null);
  const [detail, setDetail] = useState<AccessRequestDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [form, setForm] = useState<Draft>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<AddedVisitor | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [identityConflict, setIdentityConflict] = useState<{
    message: string;
    existingName: string | null;
    enteredName: string;
    matchedBy: string;
  } | null>(null);

  busyRef.current = busy;
  selectedRef.current = selected;
  const requestId = selected?.id ?? "";

  useEffect(() => {
    if (!requestId) {
      setDetail(null);
      setDetailState("idle");
      return;
    }
    let cancelled = false;
    setDetail(null);
    setDetailState("loading");
    void getAccessRequest(requestId)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setDetail(result.accessRequest);
        setDetailState("ready");
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setDetail(null);
        setDetailState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  useEffect(() => {
    if (!reviewOpen) {
      return;
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busyRef.current) {
        event.preventDefault();
        setReviewOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [reviewOpen]);

  function choose(request: AccessRequestSummary) {
    setSelected(request);
    setDetail(null);
    setDetailState("loading");
    setFieldErrors((current) => ({ ...current, request: undefined }));
    setFormError(null);
  }

  function update(patch: Partial<Draft>) {
    setForm((current) => ({ ...current, ...patch }));
    setFormError(null);
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as (keyof Draft)[]) {
        delete next[key === "confirmed" ? "confirmed" : key];
      }
      return next;
    });
  }

  function cancel() {
    if (requestedId) {
      router.push(`/access-requests/${requestedId}`);
      return;
    }
    router.push("/access-requests");
  }

  function review(event: FormEvent) {
    event.preventDefault();
    const next = validate(form, selected);
    setFieldErrors(next);
    if (Object.values(next).some(Boolean)) {
      focusField(next);
      return;
    }
    setFormError(null);
    setReviewOpen(true);
  }

  async function confirmAdd(identityResolution?: "reuse_confirmed" | "create_separate") {
    if (!selected || busyRef.current) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const result = await addAccessRequestVisitor(selected.id, {
        fullName: `${form.firstName.trim()} ${form.lastName.trim()}`,
        company: selected.companyName ?? "",
        email: form.email.trim(),
        phone: form.phone.trim(),
        reason: form.reason.trim(),
        operatorConfirmed: true,
        ...(identityResolution ? { identityResolution } : {}),
      });
      const visitor = result.visitor;
      setSelected((current) =>
        current
          ? {
              ...current,
              visitorCount: visitor.visitorCount,
              originalVisitorCount: visitor.originalVisitorCount,
            }
          : current,
      );
      setAdded({
        fullName: visitor.fullName,
        reference: visitor.reference,
        requestId: selected.id,
        requestVisitorId: visitor.requestVisitorId,
        visitorCount: visitor.visitorCount,
        invitation: visitor.invitation
          ? { emailStatus: visitor.invitation.emailStatus, error: visitor.invitation.error }
          : null,
        odooSync: visitor.odooSync ?? null,
      });
      setReviewOpen(false);
      setIdentityConflict(null);
      setRetryError(null);
    } catch (error) {
      if (error instanceof ApiError && error.code === "BATCH_IDENTITY_CONFLICT") {
        const details =
          error.details && typeof error.details === "object"
            ? (error.details as {
                existingName?: string | null;
                enteredName?: string;
                matchedBy?: string;
              })
            : {};
        setIdentityConflict({
          message: error.message,
          existingName: details.existingName ?? null,
          enteredName: details.enteredName ?? `${form.firstName} ${form.lastName}`.trim(),
          matchedBy: details.matchedBy ?? "email",
        });
        setReviewOpen(false);
        setFormError(null);
      } else {
        setFormError(error instanceof ApiError ? error.message : "The visitor could not be added.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function retryInvitation() {
    if (!added || retrying) {
      return;
    }
    setRetrying(true);
    setRetryError(null);
    try {
      const receipt = await sendInvitationAgain(added);
      setAdded({
        ...added,
        invitation: { emailStatus: receipt.email.status, error: receipt.email.error },
      });
    } catch (error) {
      setRetryError(error instanceof ApiError ? error.message : "The invitation could not be sent.");
    } finally {
      setRetrying(false);
    }
  }

  function addAnother() {
    setAdded(null);
    setForm(EMPTY);
    setFieldErrors({});
    setFormError(null);
    setReviewOpen(false);
    setRetryError(null);
    setIdentityConflict(null);
  }

  if (identityConflict) {
    return (
      <RackCentreScreen
        section="Visitor Operations"
        title="Identity conflict"
        description="An existing profile matched the contact details, but the name is different."
      >
        <section className="panel form-card" style={{ maxWidth: 640 }}>
          <div className="warning-box" role="alert">
            <RackIcon name="alert" />
            <div>
              <strong>Do not silently merge these visitors</strong>
              <span>{identityConflict.message}</span>
            </div>
          </div>
          <div className="approved-box" style={{ marginTop: 16 }}>
            <div>
              <span>Existing profile</span>
              <strong>{identityConflict.existingName ?? "Unknown"}</strong>
            </div>
            <div>
              <span>Entered name</span>
              <strong>{identityConflict.enteredName}</strong>
            </div>
            <div>
              <span>Matched by</span>
              <strong>{identityConflict.matchedBy}</strong>
            </div>
          </div>
          <p className="hint" style={{ marginTop: 16 }}>
            Choose an authorized resolution. Reusing keeps the original profile name unchanged.
            Creating a separate profile leaves the original visitor untouched.
          </p>
          <div className="portal-actions" style={{ marginTop: 20, gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void confirmAdd("reuse_confirmed")}
            >
              {busy ? "Saving…" : "Same person — reuse profile"}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void confirmAdd("create_separate")}
            >
              Different person — create separate profile
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setIdentityConflict(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      </RackCentreScreen>
    );
  }

  if (added) {
    const deferred = Boolean(added.odooSync?.invitationDeferred);
    const failed = !deferred && deliveryFailed(added.invitation);
    const odooFailed = added.odooSync?.status === "FAILED";
    return (
      <div className="batch-page">
        <div className="success-view">
          <div className="success-orbit">
            <RackIcon name="check" size={34} />
          </div>
          <div className="eyebrow">Registration complete</div>
          <h1>Visitor added successfully</h1>
          <p>
            {deferred
              ? "The visitor was saved locally. Invitation is deferred until Odoo confirms the addition."
              : failed
                ? "Invitation delivery failed."
                : `${added.fullName} has joined ${added.reference}. The original approval remains unchanged.`}
          </p>
          {odooFailed || deferred ? (
            <div className="warning-box" role="alert">
              <RackIcon name="history" />
              <div>
                <strong>
                  {odooFailed
                    ? "Odoo did not accept this visitor addition."
                    : "Waiting for Odoo acknowledgment."}
                </strong>
                <span>
                  {added.fullName} · {added.reference}
                  {added.odooSync?.errorSummary ? ` · ${added.odooSync.errorSummary}` : ""}
                  {added.odooSync?.odooVisitorId
                    ? ` · Odoo visitor ${added.odooSync.odooVisitorId}`
                    : ""}
                  . Local registration was kept for reconciliation.
                </span>
              </div>
            </div>
          ) : failed ? (
            <div className="warning-box" role="alert">
              <RackIcon name="history" />
              <div>
                <strong>Visitor added successfully. Invitation delivery failed.</strong>
                <span>
                  {added.fullName} · {added.reference} · {visitorsLabel(added.visitorCount)} registered.
                  The visitor was kept on this request.
                </span>
              </div>
            </div>
          ) : (
            <div className="audit-confirm">
              <RackIcon name="check" />
              <div>
                <strong>{added.fullName}</strong>
                <span>
                  {added.reference} · {visitorsLabel(added.visitorCount)} registered ·{" "}
                  {invitationStatus(added.invitation)}
                  {added.odooSync?.mode === "LIVE" && added.odooSync.odooVisitorId
                    ? ` · Odoo ${added.odooSync.odooVisitorId}`
                    : added.odooSync?.mode === "SIMULATED"
                      ? " · Odoo sync simulated"
                      : ""}
                </span>
              </div>
            </div>
          )}
          {retryError ? (
            <p className="field-error" role="alert">
              {retryError}
            </p>
          ) : null}
          <div className="success-actions">
            {failed && !deferred ? (
              <button type="button" className="btn" disabled={retrying} onClick={() => void retryInvitation()}>
                {retrying ? "Sending invitation…" : "Retry invitation"}
              </button>
            ) : null}
            <Link className="btn" href={`/access-requests/${added.requestId}`}>
              View Access Request
            </Link>
            <button type="button" className="btn primary" onClick={addAnother}>
              Add another visitor
            </button>
          </div>
        </div>
      </div>
    );
  }

  const window = selected ? requestWindowStatus(selected) : null;
  const company = selected?.companyName?.trim() || "Company not specified";

  return (
    <div className="batch-page">
      <RackCentreScreen section="Visitor Operations" title="Batch Registration">
        <form className="form-layout" noValidate onSubmit={review}>
          <section className="panel form-card">
            <div className="form-step">
              <span>1</span>
              <div>
                <h2>Select approved request</h2>
                <p>Add a visitor to an existing access approval.</p>
              </div>
            </div>
            <ApprovedRequestPicker
              selected={selected}
              pinnedId={requestedId}
              invalid={Boolean(fieldErrors.request)}
              message={fieldErrors.request}
              onChange={choose}
              onPinnedClosed={() => {
                if (selectedRef.current) {
                  return;
                }
                setFieldErrors((current) => ({
                  ...current,
                  request: "This request is no longer inside its access window.",
                }));
              }}
            />
            {selected && window ? (
              <div className="approved-box">
                <div>
                  <span>Approved count</span>
                  <strong>{visitorsLabel(selected.originalVisitorCount)}</strong>
                </div>
                <div>
                  <span>Currently registered</span>
                  <strong>{visitorsLabel(selected.visitorCount)}</strong>
                </div>
                <span className={`status ${window.tone}`.trim()}>
                  <i />
                  Window {window.label.toLowerCase()}
                </span>
              </div>
            ) : null}

            <div className="form-step">
              <span>2</span>
              <div>
                <h2>Additional visitor</h2>
                <p>Enter the visitor’s confirmed details.</p>
              </div>
            </div>
            <div className="field-grid">
              <Field
                id="batch-first"
                label="First name"
                value={form.firstName}
                autoComplete="given-name"
                error={fieldErrors.firstName}
                onChange={(firstName) => update({ firstName })}
              />
              <Field
                id="batch-last"
                label="Last name"
                value={form.lastName}
                autoComplete="family-name"
                error={fieldErrors.lastName}
                onChange={(lastName) => update({ lastName })}
              />
              <Field
                id="batch-email"
                label="Email address"
                type="email"
                value={form.email}
                autoComplete="email"
                placeholder="name@company.com"
                error={fieldErrors.email}
                onChange={(email) => update({ email })}
              />
              <Field
                id="batch-phone"
                label="Phone number"
                type="tel"
                value={form.phone}
                autoComplete="tel"
                placeholder="+234 800 000 0000"
                error={fieldErrors.phone}
                onChange={(phone) => update({ phone })}
              />
            </div>
            {formError ? (
              <div className="warning-box" role="alert">
                <RackIcon name="history" />
                <div>
                  <strong>Visitor was not added</strong>
                  <span>{formError}</span>
                </div>
              </div>
            ) : null}
            <label htmlFor="batch-reason">
              Reason for addition
              <textarea
                id="batch-reason"
                value={form.reason}
                aria-invalid={Boolean(fieldErrors.reason) || undefined}
                aria-describedby={fieldErrors.reason ? "batch-reason-error" : undefined}
                onChange={(event) => update({ reason: event.target.value })}
              />
            </label>
            {fieldErrors.reason ? (
              <p id="batch-reason-error" className="field-error" role="alert">
                {fieldErrors.reason}
              </p>
            ) : null}
            <label className="checkbox">
              <input
                id="batch-confirmed"
                type="checkbox"
                checked={form.confirmed}
                aria-invalid={Boolean(fieldErrors.confirmed) || undefined}
                aria-describedby={fieldErrors.confirmed ? "batch-confirmed-error" : undefined}
                onChange={(event) => update({ confirmed: event.target.checked })}
              />
              <span>I confirm this visitor is authorized under the selected request.</span>
            </label>
            {fieldErrors.confirmed ? (
              <p id="batch-confirmed-error" className="field-error" role="alert">
                {fieldErrors.confirmed}
              </p>
            ) : null}
            <div className="form-actions">
              <button type="button" className="btn" onClick={cancel}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Review & add visitor <RackIcon name="arrow" />
              </button>
            </div>
          </section>

          <aside className="context-card">
            <span className="context-icon">
              <RackIcon name="shield" />
            </span>
            <h3>Approval context</h3>
            <p>The visitor will inherit the request’s location, access window and approved zones.</p>
            {selected ? (
              <dl>
                <dt>Company</dt>
                <dd>{company}</dd>
                <dt>Location</dt>
                <dd>{locationLabel(selected, detail, detailState)}</dd>
                <dt>Access window</dt>
                <dd>{formatApprovedWindow(selected.windowStart, selected.windowEnd)}</dd>
                <dt>Approved by</dt>
                <dd>{approvedByLabel(detail, detailState)}</dd>
              </dl>
            ) : (
              <p className="context-empty">Select an approved request.</p>
            )}
            <div className="context-note">This action does not create a new access request.</div>
          </aside>
        </form>
      </RackCentreScreen>

      {reviewOpen && selected ? (
        <div
          className="review-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setReviewOpen(false);
            }
          }}
        >
          <div
            ref={dialogRef}
            className="review-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="batch-review-title"
            tabIndex={-1}
          >
            <h2 id="batch-review-title">Review visitor</h2>
            <p>This visitor will be added to the selected request.</p>
            <dl className="review-facts">
              <div>
                <dt>Request</dt>
                <dd>{approvedRequestOptionLabel(selected)}</dd>
              </div>
              <div>
                <dt>Visitor</dt>
                <dd>
                  {form.firstName.trim()} {form.lastName.trim()}
                </dd>
              </div>
              <div>
                <dt>Company</dt>
                <dd>{company}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{form.email.trim()}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{form.phone.trim()}</dd>
              </div>
              <div>
                <dt>Reason for addition</dt>
                <dd>{form.reason.trim()}</dd>
              </div>
              <div>
                <dt>Access window</dt>
                <dd>{formatApprovedWindow(selected.windowStart, selected.windowEnd)}</dd>
              </div>
            </dl>
            {formError ? (
              <div className="warning-box" role="alert">
                <RackIcon name="history" />
                <div>
                  <strong>Visitor was not added</strong>
                  <span>{formError}</span>
                </div>
              </div>
            ) : null}
            <div className="review-actions">
              <button type="button" className="btn" disabled={busy} onClick={() => setReviewOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmAdd()}>
                {busy ? "Adding visitor…" : "Add Visitor"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({
  id,
  label,
  value,
  error,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <label htmlFor={id}>
      {label}
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function validate(form: Draft, selected: AccessRequestSummary | null): FieldErrors {
  const errors: FieldErrors = {};
  if (!selected) {
    errors.request = "Select an approved request.";
  } else if (!isInsideAccessWindow(selected.windowEnd, new Date())) {
    errors.request = "This request is no longer inside its access window.";
  }
  if (!form.firstName.trim()) {
    errors.firstName = "Enter a first name.";
  }
  if (!form.lastName.trim()) {
    errors.lastName = "Enter a last name.";
  }
  if (!form.email.trim()) {
    errors.email = "Enter an email address.";
  }
  if (!form.phone.trim()) {
    errors.phone = "Enter a phone number.";
  }
  if (!form.reason.trim()) {
    errors.reason = "Enter the reason this visitor is being added.";
  }
  if (!form.confirmed) {
    errors.confirmed = "Confirm that this visitor is authorized under the selected request.";
  }

  const parsed = addBatchVisitorSchema.safeParse({
    fullName: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
    company: selected?.companyName ?? "",
    email: form.email,
    phone: form.phone,
    reason: form.reason,
    operatorConfirmed: form.confirmed,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "email" && !errors.email) {
        errors.email = issue.message;
      }
      if (key === "phone" && !errors.phone) {
        errors.phone = issue.message;
      }
      if (key === "reason" && !errors.reason) {
        errors.reason = issue.message;
      }
      if (key === "operatorConfirmed" && !errors.confirmed) {
        errors.confirmed = issue.message;
      }
    }
  }
  return errors;
}

function focusField(errors: FieldErrors) {
  const key = FIELD_ORDER.find((name) => errors[name]);
  if (!key) {
    return;
  }
  if (key === "request") {
    document.querySelector<HTMLElement>(".batch-page .request-select")?.focus();
    return;
  }
  const id = key === "confirmed" ? "batch-confirmed" : key === "firstName" ? "batch-first" : key === "lastName" ? "batch-last" : key === "email" ? "batch-email" : key === "phone" ? "batch-phone" : "batch-reason";
  document.getElementById(id)?.focus();
}

function visitorsLabel(count: number) {
  return `${count} ${count === 1 ? "visitor" : "visitors"}`;
}

function locationLabel(
  selected: AccessRequestSummary,
  detail: AccessRequestDetail | null,
  state: "idle" | "loading" | "ready" | "error",
) {
  const code = selected.locationCode?.trim();
  if (code) {
    return code;
  }
  if (state === "loading" || state === "idle") {
    return "Loading location";
  }
  const areas = detail?.areasAccessed.map((area) => area.trim()).filter(Boolean) ?? [];
  return areas.length > 0 ? areas.join(" · ") : "Location not specified";
}

function approvedByLabel(
  detail: AccessRequestDetail | null,
  state: "idle" | "loading" | "ready" | "error",
) {
  if (state === "loading" || state === "idle") {
    return "Loading approval";
  }
  const name = detail?.approvedBy?.trim();
  if (name) {
    return name;
  }
  if (detail?.approvedAutomatically) {
    return "Automatically approved";
  }
  return "Not recorded";
}

function deliveryFailed(invitation: AddedVisitor["invitation"]) {
  return !invitation || invitation.emailStatus === "failed";
}

function invitationStatus(invitation: AddedVisitor["invitation"]) {
  if (!invitation || invitation.emailStatus === "failed") {
    return "Invitation delivery failed";
  }
  if (invitation.emailStatus === "pending") {
    return "Invitation pending";
  }
  return "Invitation sent";
}

async function sendInvitationAgain(added: AddedVisitor) {
  if (!added.invitation) {
    try {
      return await issuePreCheckInLink(added.requestId, added.requestVisitorId);
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVITATION_ACTIVE") {
        return resendPreCheckInInvitation(added.requestId, added.requestVisitorId, {
          acknowledgeReplacement: true,
        });
      }
      throw error;
    }
  }
  return resendPreCheckInInvitation(added.requestId, added.requestVisitorId, {
    acknowledgeReplacement: true,
  });
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";

import { PreCheckInShell } from "@/components/rack-centre/precheckin/precheckin-shell";
import { PreCheckInStepper } from "@/components/rack-centre/precheckin/precheckin-stepper";
import {
  readPreCheckDraft,
  writePreCheckDraft,
} from "@/components/rack-centre/precheckin/storage";
import {
  PRECHECK_STEPS,
  emptyDraft,
  type PreCheckInDraft,
} from "@/components/rack-centre/precheckin/types";
import {
  nextPreCheckStep,
  previousPreCheckStep,
  type ReturningAssessment,
} from "@/lib/rack-centre/returning-visitor";

interface Invitation {
  active: boolean;
  reference: string | null;
  company: string | null;
  host: string | null;
  location: string | null;
}

interface PreCheckInHse {
  status: string;
  title: string;
  courseVersion: string;
  validityDays: number;
  completedAt: string | null;
  validUntil: string | null;
}

interface PreCheckInIdentity {
  status: string;
  provider: string | null;
  reference: string | null;
  checkedAt: string | null;
}

interface ReturningView {
  recognised: boolean;
  identityReuse: ReturningAssessment["identityReuse"];
  hseReuse: boolean;
  hseValidUntil: string | null;
}

interface PreCheckInView {
  reference: string | null;
  company: string | null;
  host: string | null;
  location: string | null;
  draft: PreCheckInDraft;
  qrAvailable: boolean;
  hse?: PreCheckInHse | null;
  identity?: PreCheckInIdentity | null;
  identityRequired?: boolean;
  returning?: ReturningView | null;
}

function formatVisitDay(value: string | null | undefined) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function asAssessment(returning: ReturningView | null): ReturningAssessment {
  return {
    returning: returning?.recognised === true,
    identityReuse: returning?.identityReuse ?? "verify",
    hseReuse: returning?.hseReuse === true,
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice" role="status" style={{ marginTop: 16 }}>
      {children}
    </div>
  );
}

export function PreCheckInExperience({ token }: { token: string }) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [draft, setDraft] = useState<PreCheckInDraft>(emptyDraft());
  const [qrAvailable, setQrAvailable] = useState(false);
  const [hse, setHse] = useState<PreCheckInHse | null>(null);
  const [identity, setIdentity] = useState<PreCheckInIdentity | null>(null);
  const [identityRequired, setIdentityRequired] = useState(false);
  const [returning, setReturning] = useState<ReturningView | null>(null);
  const [identityNumber, setIdentityNumber] = useState("");
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useRef(false);
  const saveTimer = useRef<number | null>(null);

  function applyView(view: PreCheckInView) {
    setInvitation({
      active: true,
      reference: view.reference,
      company: view.company,
      host: view.host,
      location: view.location,
    });
    setDraft(view.draft);
    setQrAvailable(view.qrAvailable);
    setHse(view.hse ?? null);
    setIdentity(view.identity ?? null);
    setIdentityRequired(view.identityRequired === true);
    setReturning(view.returning ?? null);
    writePreCheckDraft(token, view.draft);
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(`/api/v1/pre-check-in/${encodeURIComponent(token)}`);
        const body = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: PreCheckInView;
          error?: { message?: string };
        } | null;
        if (cancelled) {
          return;
        }
        if (!response.ok || !body?.success || !body.data) {
          setInvitation({ active: false, reference: null, company: null, host: null, location: null });
          setNotice(body?.error?.message ?? "This pre-check-in link is not valid.");
          setReady(true);
          return;
        }
        applyView(body.data);
        hydrated.current = true;
        setReady(true);
      } catch {
        if (cancelled) {
          return;
        }
        const cached = readPreCheckDraft(token);
        setInvitation({
          active: true,
          reference: cached.reference || null,
          company: cached.company || null,
          host: null,
          location: null,
        });
        setDraft(cached);
        setNotice("Showing the copy saved in this browser. Progress will sync when the connection returns.");
        hydrated.current = true;
        setReady(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current);
      }
    };
  }, [token]);

  async function persist(next: PreCheckInDraft) {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    writePreCheckDraft(token, next);
    const response = await fetch(`/api/v1/pre-check-in/${encodeURIComponent(token)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft: next }),
    });
    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      data?: PreCheckInView;
      error?: { message?: string; code?: string };
    } | null;
    if (!response.ok || !body?.success || !body.data) {
      const code = body?.error?.code;
      if (code === "PRECHECK_INVALID" || code === "PRECHECK_EXPIRED" || code === "PRECHECK_REVOKED") {
        setInvitation({ active: false, reference: null, company: null, host: null, location: null });
      }
      setNotice(body?.error?.message ?? "Progress could not be saved.");
      return;
    }
    setQrAvailable(body.data.qrAvailable);
  }

  function scheduleSave(next: PreCheckInDraft) {
    writePreCheckDraft(token, next);
    if (!hydrated.current || next.submitted) {
      return;
    }
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(() => {
      void persist(next);
    }, 400);
  }

  function update(patch: Partial<PreCheckInDraft>) {
    setDraft((current) => {
      const next = { ...current, ...patch };
      scheduleSave(next);
      return next;
    });
    setNotice(null);
  }

  async function verifyIdentity() {
    const number = identityNumber.trim();
    if (!/^\d{11}$/.test(number)) {
      setNotice("Enter the 11-digit identity number. It is not stored.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/pre-check-in/${encodeURIComponent(token)}/identity`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number }),
      });
      const body = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: { identity?: PreCheckInIdentity; message?: string };
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.success || !body.data?.identity) {
        setNotice(body?.error?.message ?? "Identity verification could not be completed.");
        return;
      }
      setIdentity(body.data.identity);
      setIdentityNumber("");
      setDraft((current) => ({
        ...current,
        identityConfirmed: body.data?.identity?.status === "Verified",
      }));
      setNotice(body.data.message ?? "Identity verification finished.");
    } finally {
      setIdentityNumber("");
      setBusy(false);
    }
  }

  async function continueStep() {
    if (!invitation?.active) {
      setNotice("This pre-check-in link is not valid.");
      return;
    }

    if (draft.step === 0) {
      if (!draft.reference.trim() || !EMAIL_PATTERN.test(draft.email.trim())) {
        setNotice("Enter the request reference and a valid email address.");
        return;
      }
      setBusy(true);
      try {
        const response = await fetch(`/api/v1/pre-check-in/${encodeURIComponent(token)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reference: draft.reference, email: draft.email }),
        });
        const body = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: PreCheckInView;
          error?: { message?: string; code?: string };
        } | null;
        if (!response.ok || !body?.success || !body.data) {
          const code = body?.error?.code;
          if (code === "PRECHECK_INVALID" || code === "PRECHECK_EXPIRED" || code === "PRECHECK_REVOKED") {
            setInvitation({ active: false, reference: null, company: null, host: null, location: null });
          }
          setNotice(body?.error?.message ?? "No active visitor was found for an approved request.");
          return;
        }
        applyView(body.data);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (draft.step === 1) {
      const digits = draft.phone.replace(/\D/g, "");
      if (digits.length < 7) {
        setNotice("Enter a phone number to continue.");
        return;
      }
      const assessment = asAssessment(returning);
      const photo = draft.photoDataUrl?.trim() ?? "";
      const hasPhoto =
        photo.startsWith("data:image/") ||
        photo.startsWith("https://") ||
        photo.startsWith("http://") ||
        photo.startsWith("/");
      const photoName = draft.photoName || (hasPhoto ? "Visitor photo" : "");
      if (!hasPhoto) {
        setNotice("Upload a visitor photo to continue. A filename alone is not enough.");
        return;
      }
      if (assessment.identityReuse === "reuse" && !draft.policiesAcknowledged) {
        setNotice("Acknowledge the visitor policies.");
        return;
      }
      const next = {
        ...draft,
        photoName,
        identityConfirmed: assessment.identityReuse === "reuse" || draft.identityConfirmed,
        safetyAcknowledged: assessment.hseReuse || draft.safetyAcknowledged,
        step: nextPreCheckStep(1, assessment),
      };
      setDraft(next);
      await persist(next);
      return;
    }

    if (draft.step === 2) {
      if (!draft.policiesAcknowledged) {
        setNotice("Acknowledge the visitor policies.");
        return;
      }
      if (identityRequired && identity?.status !== "Verified") {
        setNotice("Identity verification is required before a visit QR can be issued.");
        return;
      }
      const next = { ...draft, identityConfirmed: identity?.status === "Verified", step: 3 };
      setDraft(next);
      await persist(next);
      return;
    }

    if (draft.step === 3) {
      if (!draft.safetyAcknowledged && hse?.status !== "Completed") {
        setNotice("Complete the site safety induction.");
        return;
      }
      const next = { ...draft, safetyAcknowledged: true, step: 4 };
      setDraft(next);
      await persist(next);
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/v1/pre-check-in/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "complete", draft }),
      });
      const body = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: PreCheckInView;
        error?: { message?: string; code?: string };
      } | null;
      if (!response.ok || !body?.success || !body.data) {
        const code = body?.error?.code;
        if (code === "PRECHECK_INVALID" || code === "PRECHECK_EXPIRED" || code === "PRECHECK_REVOKED") {
          setInvitation({ active: false, reference: null, company: null, host: null, location: null });
        }
        setNotice(body?.error?.message ?? "Pre-check-in could not be submitted.");
        return;
      }
      applyView(body.data);
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setNotice(null);
    const next = { ...draft, step: previousPreCheckStep(draft.step, asAssessment(returning)) };
    setDraft(next);
    void persist(next);
  }

  const step = PRECHECK_STEPS[draft.step] ?? PRECHECK_STEPS[0];
  const percent = Math.round(((draft.step + 1) / PRECHECK_STEPS.length) * 100);

  return (
    <PreCheckInShell>
      {!ready ? <p className="empty">Loading your invitation…</p> : null}

      {ready ? (
        <>
          <PreCheckInStepper step={draft.step} submitted={draft.submitted} />
          <main className="portal-main">
          <section className="portal-card">
            {draft.submitted ? (
              <div className="success-state">
                <CheckCircle2 size={38} aria-hidden />
                <h2>Pre-check-in submitted</h2>
                <p>
                  Show this code when you arrive. No facility access has been granted.
                  The identity number is not stored.
                </p>
                {qrAvailable ? (
                  <img
                    src={`/api/v1/pre-check-in/${encodeURIComponent(token)}/qr`}
                    alt="Pre-check-in QR code"
                    width={180}
                    height={180}
                  />
                ) : (
                  <p>A QR code is available after pre-check-in is complete.</p>
                )}
              </div>
            ) : invitation && !invitation.active ? (
              notice ? <Notice>{notice}</Notice> : null
            ) : (
              <>
                <div className="wizard-top">
                  <span>
                    STEP {draft.step + 1} OF {PRECHECK_STEPS.length}
                  </span>
                  <strong>{percent}% complete</strong>
                </div>
                <div className="progress-track">
                  <span style={{ width: `${percent}%` }} />
                </div>
                <h2>{step.title}</h2>
                <p>{step.hint}</p>
                {returning?.recognised ? (
                  <Notice>
                    <p><strong>Returning Visitor</strong></p>
                    <p>Existing profile found</p>
                    {returning.hseReuse && returning.hseValidUntil ? (
                      <p>HSE valid until {formatVisitDay(returning.hseValidUntil)}</p>
                    ) : null}
                  </Notice>
                ) : null}

                {draft.step === 0 ? (
                  <div className="form-grid">
                    <label className="field">
                      Request reference
                      <input
                        value={draft.reference}
                        onChange={(event) => update({ reference: event.target.value })}
                        placeholder="Request reference"
                        autoComplete="off"
                      />
                    </label>
                    <label className="field">
                      Email address
                      <input
                        type="email"
                        value={draft.email}
                        onChange={(event) => update({ email: event.target.value })}
                        placeholder="visitor@example.com"
                        autoComplete="email"
                      />
                    </label>
                  </div>
                ) : null}

                {draft.step === 1 ? (
                  <>
                    <p>
                      Details for {draft.visitorName || "this visitor"}
                      {draft.company.trim() ? ` at ${draft.company.trim()}` : ""}.
                    </p>
                    <div className="form-grid">
                      <label className="field">
                        Phone number
                        <input
                          value={draft.phone}
                          onChange={(event) => update({ phone: event.target.value })}
                          placeholder="Phone number"
                          autoComplete="tel"
                        />
                      </label>
                      <label className="field">
                        Designation
                        <input
                          value={draft.designation}
                          onChange={(event) => update({ designation: event.target.value })}
                          placeholder="Designation"
                          autoComplete="organization-title"
                        />
                      </label>
                      <label className="field">
                        Photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (!file) {
                              update({ photoName: "", photoDataUrl: "" });
                              return;
                            }
                            if (file.size > 1_200_000) {
                              setNotice("Choose a photo smaller than about 1 MB.");
                              event.target.value = "";
                              return;
                            }
                            const reader = new FileReader();
                            reader.onload = () => {
                              const result = typeof reader.result === "string" ? reader.result : "";
                              if (!result.startsWith("data:image/")) {
                                setNotice("That file could not be read as an image.");
                                return;
                              }
                              update({ photoName: file.name, photoDataUrl: result });
                              setNotice(null);
                            };
                            reader.onerror = () => setNotice("The photo could not be read.");
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                    </div>
                    {draft.photoDataUrl?.startsWith("data:image/") ? (
                      <div className="photo-profile" style={{ marginTop: 12 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={draft.photoDataUrl}
                          alt="Uploaded visitor photo"
                          width={72}
                          height={72}
                          style={{ borderRadius: 10, objectFit: "cover" }}
                        />
                        <span className="field-hint">Photo ready for arrival check-in.</span>
                      </div>
                    ) : null}
                    <label className="field" style={{ marginTop: 15 }}>
                      Identification document (optional)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (!file) {
                            update({ documents: [] });
                            return;
                          }
                          if (file.size > 1_200_000) {
                            setNotice("Choose a document image smaller than about 1 MB.");
                            event.target.value = "";
                            return;
                          }
                          const reader = new FileReader();
                          reader.onload = () => {
                            const result = typeof reader.result === "string" ? reader.result : "";
                            if (!result.startsWith("data:image/")) {
                              setNotice("That document could not be read as an image.");
                              return;
                            }
                            update({
                              documents: [{ label: file.name || "Identification document", imageUrl: result }],
                            });
                            setNotice(null);
                          };
                          reader.onerror = () => setNotice("The document could not be read.");
                          reader.readAsDataURL(file);
                        }}
                      />
                      <span className="field-hint">
                        Upload a government ID image when required by site policy.
                        {draft.documents.length > 0 ? " Document attached." : ""}
                      </span>
                    </label>
                    <label className="field" style={{ marginTop: 15 }}>
                      Device declaration
                      <textarea
                        value={draft.devices}
                        onChange={(event) => update({ devices: event.target.value })}
                        placeholder="List devices or leave blank for none"
                        maxLength={500}
                      />
                      <span className="field-hint">
                        The photo is stored securely for this visit.
                        {returning?.recognised ? " A returning visitor can keep the photo already on file." : ""}
                      </span>
                    </label>
                    {returning?.identityReuse === "reuse" ? (
                      <>
                        <div className="summary-line">
                          <span>Last verified</span>
                          <strong>{formatVisitDay(identity?.checkedAt) || "—"}</strong>
                        </div>
                        <div className="summary-line">
                          <span>Verification provider</span>
                          <strong>{identity?.provider ?? "—"}</strong>
                        </div>
                        <div className="summary-line">
                          <span>Status</span>
                          <strong>{identity?.status ?? "Verified"}</strong>
                        </div>
                        <label className="check-row">
                          <input
                            type="checkbox"
                            checked={draft.policiesAcknowledged}
                            onChange={(event) => update({ policiesAcknowledged: event.target.checked })}
                          />
                          I acknowledge the visitor policies for this visit.
                        </label>
                      </>
                    ) : null}
                  </>
                ) : null}

                {draft.step === 2 ? (
                  <>
                    {returning?.identityReuse === "reverify" ? (
                      <Notice>
                        <p>Re-verification required</p>
                      </Notice>
                    ) : null}
                    {returning?.identityReuse === "reuse" ? (
                      <p>This verified identity is still valid and will be reused for this visit.</p>
                    ) : (
                      <p>
                        Prembly checks this identity number. The number is sent for the
                        check and is not stored.
                      </p>
                    )}
                    <div className="summary-line">
                      <span>Status</span>
                      <strong>{identity?.status ?? "Not started"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Provider</span>
                      <strong>{identity?.provider ?? "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Reference</span>
                      <strong>{identity?.reference ?? "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Date</span>
                      <strong>
                        {identity?.checkedAt ? new Date(identity.checkedAt).toLocaleString() : "—"}
                      </strong>
                    </div>
                    {returning?.identityReuse === "reuse" ? null : (
                      <>
                        <label className="field" style={{ marginTop: 15 }}>
                          Identity number
                          <input
                            value={identityNumber}
                            onChange={(event) => setIdentityNumber(event.target.value.replace(/\D/g, "").slice(0, 11))}
                            inputMode="numeric"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            maxLength={11}
                            placeholder="11 digits"
                          />
                        </label>
                        <div className="form-actions">
                          <button
                            type="button"
                            className="outline-btn"
                            disabled={busy}
                            onClick={() => void verifyIdentity()}
                          >
                            Verify identity
                          </button>
                        </div>
                      </>
                    )}
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={draft.policiesAcknowledged}
                        onChange={(event) => update({ policiesAcknowledged: event.target.checked })}
                      />
                      I acknowledge the visitor policies
                    </label>
                  </>
                ) : null}

                {draft.step === 3 ? (
                  <>
                    <p>
                      {hse?.title ?? "Site safety induction"}, version {hse?.courseVersion ?? "1"}.
                      Completing this step records an induction valid for {hse?.validityDays ?? 365} days.
                    </p>
                    {hse?.status === "Completed" && hse.validUntil ? (
                      <p>HSE valid until {formatVisitDay(hse.validUntil)}. The induction is not shown again.</p>
                    ) : hse?.status === "Expired" ? (
                      <p>The previous induction has expired. A new HSE completion is required before this visit.</p>
                    ) : (
                      <p>
                        Follow site instructions, wear required PPE, and report emergencies
                        {invitation?.host ? ` to your host, ${invitation.host.trim()}` : " to your host"}.
                      </p>
                    )}
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={draft.safetyAcknowledged || hse?.status === "Completed"}
                        onChange={(event) => update({ safetyAcknowledged: event.target.checked })}
                      />
                      I have completed the site safety induction
                    </label>
                  </>
                ) : null}

                {draft.step === 4 ? (
                  <>
                    <div className="summary-line">
                      <span>Visitor</span>
                      <strong>{draft.visitorName || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Request</span>
                      <strong>{draft.reference || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Email</span>
                      <strong>{draft.email || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Phone</span>
                      <strong>{draft.phone || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Company</span>
                      <strong>{draft.company || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Designation</span>
                      <strong>{draft.designation || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Photo</span>
                      <strong>
                        {draft.photoDataUrl?.startsWith("data:image/")
                          ? draft.photoName || "Uploaded"
                          : draft.photoName || "—"}
                      </strong>
                    </div>
                    <div className="summary-line">
                      <span>ID document</span>
                      <strong>
                        {draft.documents.length > 0
                          ? draft.documents.map((document) => document.label).join(", ")
                          : "Not provided"}
                      </strong>
                    </div>
                    <div className="summary-line">
                      <span>Devices</span>
                      <strong>{draft.devices.trim() || "None declared"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Location</span>
                      <strong>{invitation?.location || "—"}</strong>
                    </div>
                    <div className="summary-line">
                      <span>Identity</span>
                      <strong>
                        {identity
                          ? `${identity.status}${identity.reference ? ` · ${identity.reference}` : ""}`
                          : "Not started"}
                      </strong>
                    </div>
                    <div className="summary-line">
                      <span>HSE</span>
                      <strong>
                        {hse
                          ? `${hse.status}${hse.validUntil ? ` until ${new Date(hse.validUntil).toLocaleDateString()}` : ""}`
                          : "Not started"}
                      </strong>
                    </div>
                    <Notice>
                      The identity number is not stored. The safety induction is recorded in this workspace.
                      Submitting this form does not grant access.
                    </Notice>
                  </>
                ) : null}

                {notice ? <Notice>{notice}</Notice> : null}

                <div className="form-actions">
                  <button type="button" className="outline-btn" disabled={draft.step === 0 || busy} onClick={back}>
                    Back
                  </button>
                  <button type="button" className="primary-btn" disabled={busy} onClick={() => void continueStep()}>
                    {draft.step === 4 ? "Submit" : "Continue"} <ArrowRight size={14} aria-hidden />
                  </button>
                </div>
              </>
            )}
          </section>
          </main>
        </>
      ) : null}
    </PreCheckInShell>
  );
}

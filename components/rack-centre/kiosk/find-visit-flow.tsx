"use client";

import { useEffect, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { FIND_STEPS, KioskProgress, SecurityNote } from "@/components/rack-centre/kiosk/journey-shell";
import {
  RackCentreVisitConfirm,
  type ConfirmVisitContext,
} from "@/components/rack-centre/kiosk/visit-confirm";
import { RackCentreStatusBadge } from "@/components/rack-centre/status-badge";
import { ApiError } from "@/lib/api/client";
import { getOrganizationSettings } from "@/lib/api/settings";
import { getRackCentreVisitDetail, searchVisits } from "@/lib/api/visits";
import {
  kioskJourneyStates,
  kioskLookupInput,
  kioskVisitEligibility,
  type KioskLookupFields,
} from "@/lib/rack-centre/kiosk-find-visit";
import type { VisitWithRelations } from "@/lib/services/internal/visit-include";

type Requirements = {
  earlyMinutes: number;
  lateMinutes: number;
};

type ListedVisit = {
  visit: VisitWithRelations;
  reference: string;
  location: string;
  windowLabel: string;
  eligibility: string;
  destination: string;
};

const EMPTY_FIELDS: KioskLookupFields = {
  reference: "",
  name: "",
  email: "",
  phone: "",
};

function FindVisitVisual() {
  return (
    <div className="kiosk-find-visual" aria-hidden="true">
      <div className="scan-frame">
        <i />
        <i />
        <i />
        <i />
        <RackIcon name="search" size={100} />
      </div>
      <span>Search for your approved visitor booking</span>
    </div>
  );
}

export function RackCentreFindVisitFlow({ onBack }: { onBack: () => void }) {
  const [phase, setPhase] = useState<"search" | "results" | "confirm">("search");
  const [fields, setFields] = useState<KioskLookupFields>(EMPTY_FIELDS);
  const [formError, setFormError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ListedVisit[]>([]);
  const [selected, setSelected] = useState<ConfirmVisitContext | null>(null);
  const [requirements, setRequirements] = useState<Requirements | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getOrganizationSettings()
      .then((result) => {
        if (cancelled) {
          return;
        }
        setRequirements({
          earlyMinutes: result.config.checkIn.earlyArrivalGraceMinutes,
          lateMinutes: result.config.checkIn.lateArrivalGraceMinutes,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setRequirements(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function clearSelection() {
    setSelected(null);
  }

  async function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const lookup = kioskLookupInput(fields);
    if (!lookup.ok) {
      setFormError(lookup.message);
      return;
    }
    setFormError(null);
    setSearching(true);
    clearSelection();
    try {
      const found = await searchVisits(lookup.criteria);
      const grace = requirements ?? { earlyMinutes: 0, lateMinutes: 0 };
      const now = new Date();
      const eligible = found.visits.filter(
        (visit) => kioskVisitEligibility(visit, now, grace).listed,
      );
      const presented = await Promise.all(
        eligible.map(async (visit) => {
          try {
            const detail = await getRackCentreVisitDetail(visit.id);
            const eligibility = kioskVisitEligibility(visit, now, grace).status;
            return {
              visit,
              reference: detail.request.reference,
              location: detail.visit.location,
              windowLabel: detail.visit.window,
              eligibility,
              destination:
                detail.areas.length > 0
                  ? detail.areas.join(" · ")
                  : detail.visit.location || "Destination not recorded",
            } satisfies ListedVisit;
          } catch {
            return null;
          }
        }),
      );
      setResults(presented.filter((item): item is ListedVisit => item !== null));
      setPhase("results");
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "The visit search could not be completed.");
    } finally {
      setSearching(false);
    }
  }

  function selectVisit(item: ListedVisit) {
    clearSelection();
    setSelected({
      visit: item.visit,
      reference: item.reference,
      location: item.location,
      destination: item.destination,
      windowEnd: item.visit.windowEnd ? new Date(item.visit.windowEnd) : null,
    });
    setPhase("confirm");
  }

  function rejectVisit() {
    clearSelection();
    setPhase(results.length > 0 ? "results" : "search");
  }

  if (phase === "confirm" && selected) {
    return (
      <RackCentreVisitConfirm
        selected={selected}
        journey="find"
        onReject={rejectVisit}
        onBack={onBack}
      />
    );
  }

  if (phase === "results") {
    return (
      <main className="kiosk-flow">
        <KioskProgress steps={FIND_STEPS} states={kioskJourneyStates("identify")} />
        <div className="scanner-layout">
          <FindVisitVisual />
          <div className="scanner-copy">
            <div className="eyebrow">Step 1 of 6</div>
            <h1>Select your visit</h1>
            <p>Choose the visit that belongs to you. Nothing is checked in until you confirm it.</p>
            {results.length === 0 ? (
              <>
                <p className="kiosk-find-error" role="status">
                  No eligible visit found.
                </p>
                <button
                  type="button"
                  className="kiosk-btn primary"
                  onClick={() => {
                    setPhase("search");
                    setFormError(null);
                  }}
                >
                  Try Again
                  <RackIcon name="arrow" />
                </button>
                <SecurityNote />
              </>
            ) : (
              <>
                <div className="kiosk-find-results">
                  {results.map((item) => (
                    <button
                      type="button"
                      className="kiosk-find-result"
                      key={item.visit.id}
                      onClick={() => selectVisit(item)}
                    >
                      <strong>Request {item.reference}</strong>
                      <span>{item.windowLabel}</span>
                      <span>{item.location}</span>
                      <RackCentreStatusBadge status={item.eligibility} />
                      <RackCentreStatusBadge visitStatus={item.visit.status} />
                    </button>
                  ))}
                </div>
                <button type="button" className="kiosk-btn" onClick={() => setPhase("search")}>
                  Back
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="kiosk-flow">
      <KioskProgress steps={FIND_STEPS} states={kioskJourneyStates("identify")} />
      <div className="scanner-layout">
        <FindVisitVisual />
        <form className="scanner-copy" onSubmit={(event) => void handleSearch(event)}>
          <div className="eyebrow">Step 1 of 6</div>
          <h1>Find My Visit</h1>
          <p>Search for your approved visit.</p>
          <div className="kiosk-find-fields">
            <label>
              Access Request Reference
              <input
                name="reference"
                autoComplete="off"
                inputMode="text"
                placeholder="REQ0000058014"
                value={fields.reference}
                onChange={(event) => setFields({ ...fields, reference: event.target.value })}
              />
            </label>
            <label>
              Full Name
              <input
                name="name"
                autoComplete="name"
                inputMode="text"
                value={fields.name}
                onChange={(event) => setFields({ ...fields, name: event.target.value })}
              />
            </label>
            <label>
              Email Address
              <input
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={fields.email}
                onChange={(event) => setFields({ ...fields, email: event.target.value })}
              />
            </label>
            <label>
              Phone Number
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                value={fields.phone}
                onChange={(event) => setFields({ ...fields, phone: event.target.value })}
              />
            </label>
          </div>
          {formError ? (
            <p className="kiosk-find-error" role="alert">
              {formError}
            </p>
          ) : null}
          {searching ? <p className="kiosk-find-note">Finding your visit…</p> : null}
          <button type="submit" className="kiosk-btn primary" disabled={searching}>
            Find Visit
            <RackIcon name="arrow" />
          </button>
          <button type="button" className="kiosk-btn" onClick={onBack}>
            Back
          </button>
        </form>
      </div>
    </main>
  );
}

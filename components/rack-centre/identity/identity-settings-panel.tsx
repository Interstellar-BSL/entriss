"use client";

import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api/client";
import { getOrganizationSettings, updateOrganizationSettings } from "@/lib/api/settings";

export function IdentitySettingsPanel({ canEdit }: { canEdit: boolean }) {
  const [required, setRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void getOrganizationSettings()
      .then((result) => setRequired(result.settings.identityVerificationRequired))
      .catch(() => setMessage("Identity settings could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  async function save(next: boolean) {
    setRequired(next);
    setSaving(true);
    setMessage(null);
    try {
      await updateOrganizationSettings({ checkIn: { identityVerificationRequired: next } });
      setMessage(
        next
          ? "A visit QR is issued only after Prembly verification succeeds."
          : "A visit QR can be issued without identity verification.",
      );
    } catch (error) {
      setRequired(!next);
      setMessage(error instanceof ApiError ? error.message : "Identity settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <label className="policy-row">
      <span>
        <strong>Identity verification required</strong>
        <small>
          Prembly NIN Basic. The identity number is sent for the check and is not stored.
        </small>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label="Identity verification required"
        checked={required}
        disabled={!canEdit || saving || loading}
        onChange={(event) => void save(event.target.checked)}
      />
      {message ? <p className="notice">{message}</p> : null}
    </label>
  );
}

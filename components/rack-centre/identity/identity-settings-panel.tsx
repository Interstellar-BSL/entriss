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
    <>
      <h2>Identity verification</h2>
      <p className="rc-library-summary">
        Identity checks use Prembly NIN Basic. The identity number is sent for the check
        and is not stored. The workspace keeps the status, provider, reference, response code, and date.
      </p>
      {loading ? <p className="empty">Loading identity settings…</p> : null}
      {!loading ? (
        <label className="check-row">
          <input
            type="checkbox"
            checked={required}
            disabled={!canEdit || saving}
            onChange={(event) => void save(event.target.checked)}
          />
          Require identity verification before a visit QR is issued
        </label>
      ) : null}
      {message ? <p className="notice">{message}</p> : null}
    </>
  );
}

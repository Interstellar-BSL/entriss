"use client";

import { useEffect, useState } from "react";

import { ApiError } from "@/lib/api/client";
import { getOrganizationSettings, updateOrganizationSettings } from "@/lib/api/settings";

export function HseSettingsPanel({ canEdit }: { canEdit: boolean }) {
  const [required, setRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void getOrganizationSettings()
      .then((result) => setRequired(result.settings.hseRequired))
      .catch(() => setMessage("HSE settings could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  async function save(next: boolean) {
    setRequired(next);
    setSaving(true);
    setMessage(null);
    try {
      await updateOrganizationSettings({ checkIn: { hseRequired: next } });
      setMessage(
        next
          ? "Check-in now requires a completed induction that has not expired."
          : "Check-in no longer requires an HSE induction.",
      );
    } catch (error) {
      setRequired(!next);
      setMessage(error instanceof ApiError ? error.message : "HSE settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h2>HSE settings</h2>
      <p className="rc-library-summary">
        The current course is the site safety induction, version 1, valid for 365 days.
        Training content, scores, and site-specific courses are not available yet.
      </p>
      {loading ? <p className="empty">Loading HSE settings…</p> : null}
      {!loading ? (
        <label className="check-row">
          <input
            type="checkbox"
            checked={required}
            disabled={!canEdit || saving}
            onChange={(event) => void save(event.target.checked)}
          />
          Require a valid HSE induction before check-in
        </label>
      ) : null}
      {message ? <p className="notice">{message}</p> : null}
    </>
  );
}

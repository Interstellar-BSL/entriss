import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { draftHasPersistedPhoto, preCheckDraftProblems, sanitizePreCheckDraft } from "./precheckin-draft";

describe("pre-check-in photo persistence", () => {
  it("rejects filename-only photo drafts", () => {
    const draft = sanitizePreCheckDraft(
      {
        reference: "REQ1",
        email: "visitor@example.com",
        phone: "08031234567",
        photoName: "face.jpg",
        policiesAcknowledged: true,
        safetyAcknowledged: true,
      },
      "REQ1",
    );
    assert.equal(draftHasPersistedPhoto(draft), false);
    assert.match(preCheckDraftProblems(draft) ?? "", /filename alone|Upload a visitor photo/i);
  });

  it("accepts a stored data URL photo", () => {
    const draft = sanitizePreCheckDraft(
      {
        reference: "REQ1",
        email: "visitor@example.com",
        phone: "08031234567",
        photoName: "face.jpg",
        photoDataUrl: "data:image/jpeg;base64,abc123",
        policiesAcknowledged: true,
        safetyAcknowledged: true,
      },
      "REQ1",
    );
    assert.equal(draftHasPersistedPhoto(draft), true);
    assert.equal(preCheckDraftProblems(draft), null);
  });

  it("keeps optional identification documents when provided", () => {
    const draft = sanitizePreCheckDraft(
      {
        reference: "REQ1",
        email: "visitor@example.com",
        phone: "08031234567",
        photoDataUrl: "data:image/jpeg;base64,abc123",
        documents: [{ label: "NIN slip", imageUrl: "data:image/png;base64,doc" }],
        policiesAcknowledged: true,
        safetyAcknowledged: true,
      },
      "REQ1",
    );
    assert.equal(draft.documents.length, 1);
    assert.equal(draft.documents[0]?.label, "NIN slip");
  });
});

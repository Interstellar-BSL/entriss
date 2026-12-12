import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  capturedVisitPhoto,
  identificationDocumentStatus,
  storedImageUrl,
  visitQrState,
} from "./visit-detail-presentation";

const now = new Date("2026-12-12T12:00:00.000Z");

describe("storedImageUrl", () => {
  it("accepts an image URL and rejects a filename", () => {
    assert.equal(storedImageUrl("https://cdn.example/photo.jpg"), "https://cdn.example/photo.jpg");
    assert.equal(storedImageUrl("data:image/jpeg;base64,abc"), "data:image/jpeg;base64,abc");
    assert.equal(storedImageUrl("placeholder.jpg"), null);
    assert.equal(storedImageUrl("Profile on file"), null);
  });
});

describe("capturedVisitPhoto", () => {
  it("uses the newest captured image and ignores a filename", () => {
    assert.equal(
      capturedVisitPhoto([
        { payload: { photoUrl: "https://cdn.example/new.jpg" } },
        { payload: { photoUrl: "https://cdn.example/old.jpg" } },
      ]),
      "https://cdn.example/new.jpg",
    );
    assert.equal(capturedVisitPhoto([{ payload: { photoName: "face.jpg" } }]), null);
  });
});

describe("identificationDocumentStatus", () => {
  it("reports capture status without the document image", () => {
    assert.equal(
      identificationDocumentStatus([
        { payload: { documents: [{ imageUrl: "data:image/png;base64,secret", label: "Passport" }] } },
      ]),
      "Recorded · Passport",
    );
    assert.equal(identificationDocumentStatus([{ payload: { photoName: "id.jpg" } }]), "No identification document recorded");
  });
});

describe("visitQrState", () => {
  it("does not treat a missing token as an issued code", () => {
    assert.equal(
      visitQrState({ payload: null, expiresAt: null, revoked: false, now }),
      "not_issued",
    );
    assert.equal(
      visitQrState({ payload: null, expiresAt: null, revoked: true, now }),
      "revoked",
    );
    assert.equal(
      visitQrState({
        payload: "existing-token",
        expiresAt: new Date("2026-12-11T12:00:00.000Z"),
        revoked: false,
        now,
      }),
      "expired",
    );
    assert.equal(
      visitQrState({
        payload: "existing-token",
        expiresAt: new Date("2026-12-13T12:00:00.000Z"),
        revoked: false,
        now,
      }),
      "active",
    );
  });
});

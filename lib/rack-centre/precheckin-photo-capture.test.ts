import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isAcceptedPhotoDataUrl,
  presentBiometricJourneyStatus,
  validatePreCheckPhotoDataUrl,
  validatePreCheckPhotoFile,
} from "./precheckin-photo-capture";

describe("pre-check-in photo capture validation", () => {
  it("accepts jpeg data URLs and rejects filenames", () => {
    assert.equal(isAcceptedPhotoDataUrl("data:image/jpeg;base64,abc"), true);
    assert.equal(isAcceptedPhotoDataUrl("placeholder.jpg"), false);
    assert.equal(isAcceptedPhotoDataUrl("Profile on file"), false);
  });

  it("rejects filename-only values with a clear message", () => {
    const result = validatePreCheckPhotoDataUrl("face.jpg", "upload");
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.message, /filename alone/i);
    }
  });

  it("accepts reusable profile https URLs", () => {
    const result = validatePreCheckPhotoDataUrl(
      "https://cdn.example/visitor.jpg",
      "profile",
    );
    assert.equal(result.ok, true);
  });

  it("validates upload mime and size", () => {
    const ok = validatePreCheckPhotoFile(
      new File([new Uint8Array(12)], "face.jpg", { type: "image/jpeg" }),
    );
    assert.equal(ok.ok, true);

    const badType = validatePreCheckPhotoFile(
      new File([new Uint8Array(12)], "face.gif", { type: "image/gif" }),
    );
    assert.equal(badType.ok, false);

    const tooLarge = validatePreCheckPhotoFile(
      new File([new Uint8Array(1_200_001)], "face.jpg", { type: "image/jpeg" }),
    );
    assert.equal(tooLarge.ok, false);
  });
});

describe("biometric journey status presentation", () => {
  it("does not mark capture as enrollment or verification", () => {
    const status = presentBiometricJourneyStatus({
      captureSucceeded: true,
      enrollmentConfirmed: false,
      verificationSucceeded: false,
      enrollmentServiceAvailable: false,
      matchingServiceAvailable: false,
    });
    assert.equal(status.capture, "Captured");
    assert.equal(status.enrollment, "Enrollment unavailable");
    assert.equal(status.verification, "Verification unavailable");
    assert.match(status.limitation, /not available/i);
  });

  it("only reports enrolled when enrollment is externally confirmed", () => {
    const status = presentBiometricJourneyStatus({
      captureSucceeded: true,
      enrollmentConfirmed: true,
      enrollmentServiceAvailable: true,
      matchingServiceAvailable: true,
      verificationSucceeded: false,
    });
    assert.equal(status.enrollment, "Enrolled");
    assert.equal(status.verification, "Not verified");
  });
});

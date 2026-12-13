import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveVisitorPhotoUrl } from "./stored-image";

describe("resolveVisitorPhotoUrl", () => {
  it("accepts visitor profile data URLs", () => {
    assert.equal(
      resolveVisitorPhotoUrl({
        visitorPhotoUrl: "data:image/jpeg;base64,abc",
      }),
      "data:image/jpeg;base64,abc",
    );
  });

  it("rejects filename-only references", () => {
    assert.equal(
      resolveVisitorPhotoUrl({
        visitorPhotoUrl: "placeholder.jpg",
        draftPhotoDataUrl: "Profile on file",
      }),
      null,
    );
  });

  it("prefers visitor photo over draft", () => {
    assert.equal(
      resolveVisitorPhotoUrl({
        visitorPhotoUrl: "https://cdn.example/a.jpg",
        draftPhotoDataUrl: "data:image/png;base64,xyz",
      }),
      "https://cdn.example/a.jpg",
    );
  });

  it("falls back to draft when visitor photo is missing", () => {
    assert.equal(
      resolveVisitorPhotoUrl({
        visitorPhotoUrl: null,
        draftPhotoDataUrl: "data:image/png;base64,xyz",
      }),
      "data:image/png;base64,xyz",
    );
  });
});

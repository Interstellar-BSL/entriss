import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolvePostLoginPath } from "./post-login-path";

describe("resolvePostLoginPath", () => {
  it("uses the application home when no callback is present", () => {
    assert.equal(resolvePostLoginPath(null), "/");
    assert.equal(resolvePostLoginPath(undefined), "/");
    assert.equal(resolvePostLoginPath("   "), "/");
  });

  it("keeps an internal protected path", () => {
    assert.equal(resolvePostLoginPath("/"), "/");
    assert.equal(resolvePostLoginPath("/dashboard"), "/dashboard");
    assert.equal(resolvePostLoginPath("/visits?q=ada"), "/visits?q=ada");
    assert.equal(resolvePostLoginPath("/reception"), "/reception");
  });

  it("rejects values that would leave the application", () => {
    assert.equal(resolvePostLoginPath("https://evil.example/phish"), "/");
    assert.equal(resolvePostLoginPath("//evil.example"), "/");
    assert.equal(resolvePostLoginPath("/\\evil.example"), "/");
    assert.equal(resolvePostLoginPath("javascript:alert(1)"), "/");
  });
});

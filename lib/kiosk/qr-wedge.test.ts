import assert from "node:assert/strict";
import test from "node:test";

import {
  appendWedgeFragment,
  bufferLooksComplete,
  buildWedgeDiagnostics,
  createWedgeBufferState,
  extractQrTokenFromPayload,
  flushWedgeBuffer,
  reduceWedgeKey,
  sanitizeQrPreview,
  tokenDedupeKey,
  WEDGE_SESSION_ABANDON_MS,
} from "./qr-wedge";

const LONG_TOKEN =
  "entriss.v1.eyJ2aXNpdElkIjoiY2x4MTIzIiwiZXhwIjoxNzAwMDAwMDAwfQ.signaturepartabcdefghijklmnopqrstuvwxyz0123456789";

function typeKeys(token: string, startAt = 0, stepMs = 2) {
  let state = createWedgeBufferState(startAt);
  for (const [index, key] of token.split("").entries()) {
    const result = reduceWedgeKey(state, { key }, startAt + index * stepMs);
    assert.equal(result.kind, "buffer");
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  return state;
}

test("complete token with Enter submits immediately", () => {
  const state = typeKeys("entriss.v1.payload.signature");
  assert.equal(bufferLooksComplete(state.buffer), true);
  const submitted = reduceWedgeKey(state, { key: "Enter" }, state.lastAt + 5);
  assert.equal(submitted.kind, "submit");
  if (submitted.kind === "submit") {
    assert.equal(submitted.token, "entriss.v1.payload.signature");
    assert.equal(submitted.terminator, "enter");
  }
});

test("complete token with Tab submits", () => {
  const state = typeKeys("entriss.v1.payload.signature");
  const submitted = reduceWedgeKey(state, { key: "Tab" }, state.lastAt + 5);
  assert.equal(submitted.kind, "submit");
  if (submitted.kind === "submit") {
    assert.equal(submitted.terminator, "tab");
  }
});

test("complete token without Enter is complete after last character", () => {
  const state = typeKeys("entriss.v1.payload.signature");
  assert.equal(bufferLooksComplete(state.buffer), true);
  const flushed = flushWedgeBuffer(state, state.lastAt + 80, { requireComplete: true });
  assert.equal(flushed.kind, "submit");
  if (flushed.kind === "submit") {
    assert.equal(flushed.terminator, "idle");
  }
});

test("trailing Enter after empty buffer is ignored (keeps prior diagnostics)", () => {
  const result = reduceWedgeKey(createWedgeBufferState(10), { key: "Enter" }, 20);
  assert.equal(result.kind, "ignored");
});

test("ignores typed characters inside form fields", () => {
  const input = { tagName: "INPUT" } as unknown as HTMLElement;
  const result = reduceWedgeKey(createWedgeBufferState(), { key: "a", target: input }, 1);
  assert.equal(result.kind, "ignored");
});

test("allows a dedicated wedge capture input", () => {
  const input = {
    tagName: "INPUT",
    getAttribute: (name: string) => (name === "data-qr-wedge" ? "capture" : null),
  } as unknown as HTMLElement;
  const result = reduceWedgeKey(createWedgeBufferState(), { key: "a", target: input }, 1);
  assert.equal(result.kind, "buffer");
});

test("idle flush does NOT submit the first 10-character fragment", () => {
  let state = createWedgeBufferState(0);
  for (const [index, key] of "entriss.v1".split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index);
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  assert.equal(state.buffer.length, 10);
  const flushed = flushWedgeBuffer(state, state.lastAt + 200, { requireComplete: true });
  assert.equal(flushed.kind, "ignored");
});

test("accumulates a long token across bursts with a pause after the first 10 characters", () => {
  const firstBurst = LONG_TOKEN.slice(0, 10);
  const remainder = LONG_TOKEN.slice(10);
  assert.equal(firstBurst, "entriss.v1");

  let state = createWedgeBufferState(0);
  for (const [index, key] of firstBurst.split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index * 2);
    if (result.kind === "buffer") {
      state = result.state;
    }
  }

  const earlyFlush = flushWedgeBuffer(state, state.lastAt + 200, { requireComplete: true });
  assert.equal(earlyFlush.kind, "ignored");

  const resumeAt = state.lastAt + 500;
  for (const [index, key] of remainder.split("").entries()) {
    const result = reduceWedgeKey(state, { key }, resumeAt + index * 2);
    assert.equal(result.kind, "buffer");
    if (result.kind === "buffer") {
      state = result.state;
    }
  }

  assert.equal(state.buffer, LONG_TOKEN);
  assert.ok(state.burstCount >= 2);
  assert.equal(bufferLooksComplete(state.buffer), true);

  const flushed = flushWedgeBuffer(state, state.lastAt + 80, { requireComplete: true });
  assert.equal(flushed.kind, "submit");
});

test("immediate completeness after last character — no multi-second wait required", () => {
  const state = typeKeys(LONG_TOKEN, 0, 1);
  assert.equal(bufferLooksComplete(state.buffer), true);
  // Flush after only the short idle debounce, not 2.5s / 8s.
  const flushed = flushWedgeBuffer(state, state.lastAt + 80, { requireComplete: true });
  assert.equal(flushed.kind, "submit");
  if (flushed.kind === "submit") {
    assert.equal(flushed.token, LONG_TOKEN);
  }
});

test("incomplete Enter retains snapshot for diagnostics (not empty)", () => {
  let state = createWedgeBufferState(0);
  for (const [index, key] of "entriss.v1".split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index);
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  const ended = reduceWedgeKey(state, { key: "Enter" }, 50);
  assert.equal(ended.kind, "incomplete");
  if (ended.kind === "incomplete") {
    assert.equal(ended.snapshot, "entriss.v1");
    assert.equal(ended.burstCount >= 1, true);
    const diagnostics = buildWedgeDiagnostics(
      ended.snapshot,
      ended.terminator,
      ended.burstCount,
      "incomplete",
    );
    assert.equal(diagnostics.bufferedLength, 10);
    assert.equal(diagnostics.terminator, "enter");
    assert.equal(diagnostics.assembleStatus, "incomplete");
    assert.notEqual(diagnostics.sanitizedPreview, "(empty)");
  }
});

test("abandon incomplete after session silence with retained snapshot", () => {
  let state = createWedgeBufferState(0);
  for (const [index, key] of "entriss.v1.ab".split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index);
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  const abandoned = flushWedgeBuffer(state, state.lastAt + WEDGE_SESSION_ABANDON_MS + 10, {
    requireComplete: true,
    sessionAbandonMs: WEDGE_SESSION_ABANDON_MS,
    submitIdleMs: 0,
  });
  assert.equal(abandoned.kind, "incomplete");
  if (abandoned.kind === "incomplete") {
    assert.ok(abandoned.snapshot.startsWith("entriss.v1"));
  }
});

test("appendWedgeFragment joins capture-field chunks without early submit", () => {
  let state = createWedgeBufferState(0);
  state = appendWedgeFragment(state, "entriss.v1", 100);
  assert.equal(bufferLooksComplete(state.buffer), false);
  state = appendWedgeFragment(state, LONG_TOKEN.slice(10), 400);
  assert.equal(state.buffer, LONG_TOKEN);
  assert.equal(bufferLooksComplete(state.buffer), true);
});

test("sanitizes diagnostics and dedupe key without exposing the full token", () => {
  const preview = sanitizeQrPreview(LONG_TOKEN);
  assert.equal(preview.includes(LONG_TOKEN), false);
  const key = tokenDedupeKey(LONG_TOKEN);
  assert.equal(key.includes(LONG_TOKEN), false);
  assert.ok(key.length > 0);
});

test("token normalization extracts from URL payloads", () => {
  assert.equal(
    extractQrTokenFromPayload("https://example.com/kiosk?qr=entriss.v1.body.sig"),
    "entriss.v1.body.sig",
  );
  assert.equal(
    extractQrTokenFromPayload("prefix entriss.v1.body.sig suffix"),
    "entriss.v1.body.sig",
  );
});

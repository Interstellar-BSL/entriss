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
import { QR_CLASSIC_SIG_LENGTH, QR_COMPACT_SIG_LENGTH } from "@/lib/shared/qr-token-format";

const CLASSIC_SIG = "a".repeat(QR_CLASSIC_SIG_LENGTH);
const CLASSIC_TOKEN = `entriss.v1.eyJ2aXNpdElkIjoiY2x4MTIzIiwiZXhwIjoxNzAwMDAwMDAwfQ.${CLASSIC_SIG}`;

const COMPACT_SIG = "b".repeat(QR_COMPACT_SIG_LENGTH);
const COMPACT_TOKEN = `ev1.cmxo8fdfe0002x425z19bav9w.${COMPACT_SIG}`;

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

test("valid compact QR check-in path: complete token with Enter submits", () => {
  assert.equal(bufferLooksComplete(COMPACT_TOKEN), true);
  assert.ok(COMPACT_TOKEN.length <= 42);
  const state = typeKeys(COMPACT_TOKEN);
  const submitted = reduceWedgeKey(state, { key: "Enter" }, state.lastAt + 5);
  assert.equal(submitted.kind, "submit");
  if (submitted.kind === "submit") {
    assert.equal(submitted.token, COMPACT_TOKEN);
  }
});

test("valid compact QR checkout path: same completeness gate", () => {
  assert.equal(bufferLooksComplete(COMPACT_TOKEN), true);
  const flushed = flushWedgeBuffer(typeKeys(COMPACT_TOKEN), Date.now() + 80, {
    requireComplete: true,
  });
  assert.equal(flushed.kind, "submit");
});

test("truncated scanner input (42-char classic mid-body) stays incomplete", () => {
  const truncated = CLASSIC_TOKEN.slice(0, 42);
  assert.equal(bufferLooksComplete(truncated), false);
  const state = typeKeys(truncated);
  const ended = reduceWedgeKey(state, { key: "Enter" }, state.lastAt + 5);
  assert.equal(ended.kind, "incomplete");
});

test("truncated mid-signature classic token is incomplete (not resolvable)", () => {
  const truncatedSig = CLASSIC_TOKEN.slice(0, CLASSIC_TOKEN.length - 5);
  assert.equal(bufferLooksComplete(truncatedSig), false);
});

test("URL-wrapped compact QR extracts and looks complete", () => {
  const wrapped = `https://kiosk.example/scan?qr=${COMPACT_TOKEN}`;
  assert.equal(extractQrTokenFromPayload(wrapped), COMPACT_TOKEN);
  assert.equal(bufferLooksComplete(wrapped), true);
  assert.equal(buildWedgeDiagnostics(wrapped, "enter", 1).inputType, "url-embedded");
});

test("URL-wrapped classic QR extracts token", () => {
  assert.equal(
    extractQrTokenFromPayload(`https://example.com/kiosk?qr=${CLASSIC_TOKEN}`),
    CLASSIC_TOKEN,
  );
});

test("complete classic token with Tab submits", () => {
  const state = typeKeys(CLASSIC_TOKEN);
  const submitted = reduceWedgeKey(state, { key: "Tab" }, state.lastAt + 5);
  assert.equal(submitted.kind, "submit");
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

test("accumulates a long classic token across bursts", () => {
  const firstBurst = CLASSIC_TOKEN.slice(0, 10);
  const remainder = CLASSIC_TOKEN.slice(10);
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

  assert.equal(state.buffer, CLASSIC_TOKEN);
  assert.ok(state.burstCount >= 2);
  assert.equal(bufferLooksComplete(state.buffer), true);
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
    const diagnostics = buildWedgeDiagnostics(
      ended.snapshot,
      ended.terminator,
      ended.burstCount,
      "incomplete",
    );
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
  state = appendWedgeFragment(state, CLASSIC_TOKEN.slice(10), 400);
  assert.equal(state.buffer, CLASSIC_TOKEN);
  assert.equal(bufferLooksComplete(state.buffer), true);
});

test("sanitizes diagnostics and dedupe key without exposing the full token", () => {
  const preview = sanitizeQrPreview(COMPACT_TOKEN);
  assert.equal(preview.includes(COMPACT_TOKEN), false);
  const key = tokenDedupeKey(COMPACT_TOKEN);
  assert.equal(key.includes(COMPACT_TOKEN), false);
  assert.ok(key.length > 0);
});

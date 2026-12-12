import assert from "node:assert/strict";
import test from "node:test";

import { createWedgeBufferState, reduceWedgeKey } from "./qr-wedge";

test("submits a fast keyboard-wedge payload on Enter", () => {
  let state = createWedgeBufferState(0);
  for (const [index, key] of "entriss.v1.payload.signature".split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index);
    assert.equal(result.kind, "buffer");
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  const submitted = reduceWedgeKey(state, { key: "Enter" }, 40);
  assert.equal(submitted.kind, "submit");
  if (submitted.kind === "submit") {
    assert.equal(submitted.token, "entriss.v1.payload.signature");
  }
});

test("ignores typed characters inside form fields", () => {
  const input = { tagName: "INPUT" } as unknown as HTMLElement;
  const result = reduceWedgeKey(createWedgeBufferState(), { key: "a", target: input }, 1);
  assert.equal(result.kind, "ignored");
});

test("submits a fast keyboard-wedge payload on Tab", () => {
  let state = createWedgeBufferState(0);
  for (const [index, key] of "entriss.v1.payload.signature".split("").entries()) {
    const result = reduceWedgeKey(state, { key }, index);
    assert.equal(result.kind, "buffer");
    if (result.kind === "buffer") {
      state = result.state;
    }
  }
  const submitted = reduceWedgeKey(state, { key: "Tab" }, 40);
  assert.equal(submitted.kind, "submit");
  if (submitted.kind === "submit") {
    assert.equal(submitted.token, "entriss.v1.payload.signature");
  }
});

test("clears a stale buffer after the idle window", () => {
  let state = createWedgeBufferState(0);
  const first = reduceWedgeKey(state, { key: "a" }, 0);
  assert.equal(first.kind, "buffer");
  if (first.kind === "buffer") {
    state = first.state;
  }
  const next = reduceWedgeKey(state, { key: "b" }, 200);
  assert.equal(next.kind, "buffer");
  if (next.kind === "buffer") {
    assert.equal(next.state.buffer, "b");
  }
});

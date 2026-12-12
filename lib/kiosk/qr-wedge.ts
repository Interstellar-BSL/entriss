/**
 * USB QR scanners that behave as keyboard wedges emit characters rapidly,
 * then usually send Enter. This helper buffers those keystrokes without
 * treating normal typing as a scan.
 */

export const WEDGE_IDLE_MS = 80;
export const WEDGE_MIN_LENGTH = 10;
export const WEDGE_MAX_LENGTH = 2048;

export type WedgeKeyInput = {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
};

export type WedgeBufferState = {
  buffer: string;
  lastAt: number;
};

export type WedgeKeyResult =
  | { kind: "ignored" }
  | { kind: "buffer"; state: WedgeBufferState }
  | { kind: "submit"; token: string; state: WedgeBufferState };

function isEditableTarget(target: EventTarget | null | undefined) {
  if (!target || typeof target !== "object") {
    return false;
  }
  const element = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable === true;
}

export function createWedgeBufferState(now = 0): WedgeBufferState {
  return { buffer: "", lastAt: now };
}

/** Pure reducer for wedge keyboard events. */
export function reduceWedgeKey(
  state: WedgeBufferState,
  input: WedgeKeyInput,
  now: number,
  options: { idleMs?: number; minLength?: number; maxLength?: number } = {},
): WedgeKeyResult {
  if (input.ctrlKey || input.metaKey || input.altKey) {
    return { kind: "ignored" };
  }
  if (isEditableTarget(input.target)) {
    return { kind: "ignored" };
  }

  const idleMs = options.idleMs ?? WEDGE_IDLE_MS;
  const minLength = options.minLength ?? WEDGE_MIN_LENGTH;
  const maxLength = options.maxLength ?? WEDGE_MAX_LENGTH;
  const stale = state.buffer.length > 0 && now - state.lastAt > idleMs;
  const current = stale ? "" : state.buffer;

  // Many USB wedge scanners suffix with Enter; some (including CECON variants) use Tab.
  if (input.key === "Enter" || input.key === "Tab") {
    const token = current.trim();
    const cleared = { buffer: "", lastAt: now };
    if (token.length >= minLength) {
      return { kind: "submit", token, state: cleared };
    }
    return { kind: "buffer", state: cleared };
  }

  if (input.key.length !== 1) {
    return { kind: "ignored" };
  }

  const next = (current + input.key).slice(0, maxLength);
  return { kind: "buffer", state: { buffer: next, lastAt: now } };
}

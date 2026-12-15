/**
 * USB QR scanners (keyboard wedge) — CECON CEO01GT-OM and similar.
 *
 * Capture strategy:
 * - Accumulate every keystroke immediately into one session buffer.
 * - Submit as soon as a complete visit token is assembled:
 *   - compact: ev1.<visitId>.<sig10> (issued for CECON ~42-char limits)
 *   - classic: entriss.v1.<body>.<sig43>
 * - Enter/Tab submit if complete; otherwise report incomplete (never to resolver).
 * - Trailing Enter after a successful submit is ignored (keeps diagnostics).
 * - Short silence joins mid-token bursts; longer silence abandons incomplete scans.
 */

import {
  QR_CLASSIC_SIG_LENGTH,
  QR_COMPACT_PREFIX,
  QR_COMPACT_SIG_LENGTH,
  QR_TOKEN_PREFIX,
} from "@/lib/shared/qr-token-format";

/** Gap used only to count a new input burst (does not discard the buffer). */
export const WEDGE_INTER_CHAR_MS = 80;
/**
 * Gaps shorter than this still append to the same scan session.
 * Long enough for CECON mid-token pauses; short enough not to feel laggy.
 */
export const WEDGE_ASSEMBLE_GAP_MS = 750;
/** Abandon an incomplete buffer after this much silence. */
export const WEDGE_SESSION_ABANDON_MS = 2500;
/**
 * Debounce after the last character before idle-submit of an already-complete token.
 * Complete tokens normally submit on the final character; this is a safety net only.
 */
export const WEDGE_SUBMIT_IDLE_MS = 80;
export const WEDGE_MIN_LENGTH = 10;
export const WEDGE_MAX_LENGTH = 2048;
/** Suppress duplicate emit of the same token within this window. */
export const WEDGE_DEDUP_MS = 2000;

/** @deprecated Use WEDGE_INTER_CHAR_MS */
export const WEDGE_IDLE_MS = WEDGE_INTER_CHAR_MS;

export type WedgeTerminator = "enter" | "tab" | "idle" | "none";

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
  burstCount: number;
};

export type WedgeKeyResult =
  | { kind: "ignored" }
  | { kind: "buffer"; state: WedgeBufferState }
  | { kind: "submit"; token: string; state: WedgeBufferState; terminator: WedgeTerminator }
  | {
      kind: "incomplete";
      state: WedgeBufferState;
      terminator: WedgeTerminator;
      reason: string;
      /** Buffer contents at failure — for diagnostics only (never log raw in UI). */
      snapshot: string;
      burstCount: number;
    };

export type WedgeScanDiagnostics = {
  bufferedLength: number;
  burstCount: number;
  sanitizedPreview: string;
  looksLikeEntrissToken: boolean;
  completeTokenAssembled: boolean;
  terminator: WedgeTerminator;
  inputType: "raw-token" | "url-embedded" | "unknown" | "empty";
  assembleStatus: "accumulating" | "complete" | "incomplete" | "empty";
};

export function sanitizeQrPreview(raw: string): string {
  const token = extractQrTokenFromPayload(raw);
  if (!token) {
    return "(empty)";
  }
  if (token.startsWith(`${QR_COMPACT_PREFIX}.`)) {
    return `ev1…(${token.length} chars)`;
  }
  if (token.includes(`${QR_TOKEN_PREFIX}.`)) {
    return `entriss.v1…(${token.length} chars)`;
  }
  if (token.length <= 12) {
    return `(${token.length} chars)`;
  }
  return `${token.slice(0, 6)}…(${token.length} chars)`;
}

export function classifyQrPayload(raw: string): WedgeScanDiagnostics["inputType"] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "empty";
  }
  if (
    /^https?:\/\//i.test(trimmed) &&
    (trimmed.includes(`${QR_TOKEN_PREFIX}.`) ||
      trimmed.includes(`${QR_COMPACT_PREFIX}.`))
  ) {
    return "url-embedded";
  }
  if (
    trimmed.includes(`${QR_TOKEN_PREFIX}.`) ||
    trimmed.startsWith(QR_TOKEN_PREFIX) ||
    trimmed.startsWith(`${QR_COMPACT_PREFIX}.`)
  ) {
    return "raw-token";
  }
  return "unknown";
}

export function buildWedgeDiagnostics(
  raw: string,
  terminator: WedgeTerminator,
  burstCount = 1,
  assembleStatusOverride?: WedgeScanDiagnostics["assembleStatus"],
): WedgeScanDiagnostics {
  const token = extractQrTokenFromPayload(raw);
  const complete = bufferLooksComplete(raw);
  const looksLike =
    token.includes(`${QR_TOKEN_PREFIX}.`) ||
    token.startsWith(QR_TOKEN_PREFIX) ||
    token.startsWith(`${QR_COMPACT_PREFIX}.`) ||
    raw.trim().startsWith("entriss") ||
    raw.trim().startsWith(QR_COMPACT_PREFIX);
  let assembleStatus: WedgeScanDiagnostics["assembleStatus"] = "empty";
  if (assembleStatusOverride) {
    assembleStatus = assembleStatusOverride;
  } else if (!raw.trim()) {
    assembleStatus = "empty";
  } else if (complete) {
    assembleStatus = "complete";
  } else if (looksLike) {
    assembleStatus = "accumulating";
  } else {
    assembleStatus = "incomplete";
  }
  return {
    bufferedLength: raw.trim().length,
    burstCount,
    sanitizedPreview: sanitizeQrPreview(raw),
    looksLikeEntrissToken: looksLike,
    completeTokenAssembled: complete,
    terminator,
    inputType: classifyQrPayload(raw),
    assembleStatus,
  };
}

function isEditableTarget(target: EventTarget | null | undefined) {
  if (!target || typeof target !== "object") {
    return false;
  }
  const element = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
  };
  const tag = typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  if (tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable === true) {
    return true;
  }
  if (tag === "INPUT") {
    const role = element.getAttribute?.("data-qr-wedge");
    return role !== "capture";
  }
  return false;
}

export function createWedgeBufferState(now = 0): WedgeBufferState {
  return { buffer: "", lastAt: now, burstCount: 0 };
}

export function extractQrTokenFromPayload(raw: string): string {
  const trimmed = raw.trim().replace(/[\u0000-\u001f]+/g, "");
  if (!trimmed) {
    return "";
  }

  const candidates = [trimmed];
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const fromQuery =
        url.searchParams.get("qr") ||
        url.searchParams.get("token") ||
        url.searchParams.get("qrToken");
      if (fromQuery) {
        candidates.push(fromQuery.trim());
      }
      const pathParts = url.pathname.split("/").filter(Boolean);
      const last = pathParts[pathParts.length - 1];
      if (last) {
        candidates.push(decodeURIComponent(last));
      }
    }
  } catch {
    // Not a URL.
  }

  for (const candidate of candidates) {
    const value = candidate.trim();
    for (const marker of [`${QR_TOKEN_PREFIX}.`, `${QR_COMPACT_PREFIX}.`] as const) {
      if (value.includes(marker)) {
        const start = value.indexOf(marker);
        const fromToken = value.slice(start).trim();
        const end = fromToken.search(/[\s#?&<>"']/);
        return (end === -1 ? fromToken : fromToken.slice(0, end)).trim();
      }
    }
  }

  return trimmed;
}

function terminatorFromKey(key: string): WedgeTerminator | null {
  if (key === "Enter" || key === "\n" || key === "\r") {
    return "enter";
  }
  if (key === "Tab") {
    return "tab";
  }
  return null;
}

export function bufferLooksComplete(raw: string): boolean {
  const token = extractQrTokenFromPayload(raw);
  const parts = token.split(".");

  if (token.startsWith(`${QR_COMPACT_PREFIX}.`)) {
    return (
      parts.length === 3 &&
      parts[0] === QR_COMPACT_PREFIX &&
      parts[1].length >= 8 &&
      parts[2].length === QR_COMPACT_SIG_LENGTH
    );
  }

  if (!token.startsWith(`${QR_TOKEN_PREFIX}.`)) {
    return false;
  }

  return (
    parts.length === 4 &&
    parts[0] === "entriss" &&
    parts[1] === "v1" &&
    parts[2].length > 0 &&
    parts[3].length === QR_CLASSIC_SIG_LENGTH
  );
}

export function bufferLooksPartialEntriss(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  if (bufferLooksComplete(trimmed)) {
    return false;
  }
  return (
    trimmed.startsWith("entriss") ||
    trimmed.startsWith(QR_COMPACT_PREFIX) ||
    `${QR_TOKEN_PREFIX}.`.startsWith(trimmed) ||
    `${QR_COMPACT_PREFIX}.`.startsWith(trimmed) ||
    trimmed.includes(`${QR_TOKEN_PREFIX}.`) ||
    trimmed.includes(`${QR_COMPACT_PREFIX}.`)
  );
}

function resolveCurrentBuffer(
  state: WedgeBufferState,
  now: number,
  options: { assembleGapMs?: number; sessionAbandonMs?: number },
): { current: string; burstCount: number; abandoned: boolean } {
  const assembleGapMs = options.assembleGapMs ?? WEDGE_ASSEMBLE_GAP_MS;
  const sessionAbandonMs = options.sessionAbandonMs ?? WEDGE_SESSION_ABANDON_MS;
  if (!state.buffer) {
    return { current: "", burstCount: 0, abandoned: false };
  }
  const gap = now - state.lastAt;
  if (gap > sessionAbandonMs) {
    return { current: "", burstCount: 0, abandoned: true };
  }
  if (gap > assembleGapMs && !bufferLooksPartialEntriss(state.buffer)) {
    return { current: "", burstCount: 0, abandoned: true };
  }
  return {
    current: state.buffer,
    burstCount: state.burstCount || 1,
    abandoned: false,
  };
}

export function reduceWedgeKey(
  state: WedgeBufferState,
  input: WedgeKeyInput,
  now: number,
  options: {
    idleMs?: number;
    interCharMs?: number;
    assembleGapMs?: number;
    sessionAbandonMs?: number;
    maxLength?: number;
  } = {},
): WedgeKeyResult {
  if (input.ctrlKey || input.metaKey || input.altKey) {
    return { kind: "ignored" };
  }
  if (isEditableTarget(input.target)) {
    return { kind: "ignored" };
  }

  const interCharMs = options.interCharMs ?? options.idleMs ?? WEDGE_INTER_CHAR_MS;
  const maxLength = options.maxLength ?? WEDGE_MAX_LENGTH;
  const { current, burstCount, abandoned } = resolveCurrentBuffer(state, now, options);

  const terminator = terminatorFromKey(input.key);
  if (terminator) {
    // Trailing Enter/Tab after a successful immediate submit (buffer already cleared).
    if (!current) {
      return { kind: "ignored" };
    }
    const token = extractQrTokenFromPayload(current);
    const cleared = createWedgeBufferState(now);
    if (bufferLooksComplete(token)) {
      return { kind: "submit", token, state: cleared, terminator };
    }
    return {
      kind: "incomplete",
      state: cleared,
      terminator,
      reason:
        "Incomplete QR token (scan ended before the signed token finished). Hold steady and rescan.",
      snapshot: current,
      burstCount: burstCount || 1,
    };
  }

  if (input.key.length !== 1) {
    return { kind: "ignored" };
  }

  const gap = state.buffer && !abandoned ? now - state.lastAt : 0;
  const startingFresh = !current;
  const newBurst = startingFresh || gap > interCharMs;
  const nextBurstCount = startingFresh ? 1 : newBurst ? burstCount + 1 : Math.max(1, burstCount);
  const next = (current + input.key).slice(0, maxLength);
  return {
    kind: "buffer",
    state: { buffer: next, lastAt: now, burstCount: nextBurstCount },
  };
}

export function flushWedgeBuffer(
  state: WedgeBufferState,
  now: number,
  options: {
    submitIdleMs?: number;
    sessionAbandonMs?: number;
    requireComplete?: boolean;
    minLength?: number;
  } = {},
): WedgeKeyResult {
  const submitIdleMs = options.submitIdleMs ?? WEDGE_SUBMIT_IDLE_MS;
  const sessionAbandonMs = options.sessionAbandonMs ?? WEDGE_SESSION_ABANDON_MS;
  const requireComplete = options.requireComplete !== false;
  if (!state.buffer || now - state.lastAt < submitIdleMs) {
    return { kind: "ignored" };
  }
  const token = extractQrTokenFromPayload(state.buffer);
  const cleared = createWedgeBufferState(now);
  const gap = now - state.lastAt;

  if (requireComplete) {
    if (bufferLooksComplete(token)) {
      return { kind: "submit", token, state: cleared, terminator: "idle" };
    }
    if (bufferLooksPartialEntriss(state.buffer)) {
      if (gap >= sessionAbandonMs) {
        return {
          kind: "incomplete",
          state: cleared,
          terminator: "idle",
          reason:
            "Incomplete QR token (scan paused before the signed token finished). Hold steady and rescan.",
          snapshot: state.buffer,
          burstCount: state.burstCount || 1,
        };
      }
      return { kind: "ignored" };
    }
    return { kind: "buffer", state: cleared };
  }

  const minLength = options.minLength ?? WEDGE_MIN_LENGTH;
  if (token.length >= minLength) {
    return { kind: "submit", token, state: cleared, terminator: "idle" };
  }
  return { kind: "buffer", state: cleared };
}

export function appendWedgeFragment(
  state: WedgeBufferState,
  fragment: string,
  now: number,
  options: { assembleGapMs?: number; sessionAbandonMs?: number; maxLength?: number } = {},
): WedgeBufferState {
  const cleaned = fragment.replace(/[\u0000-\u001f]+/g, "");
  if (!cleaned) {
    return state;
  }
  const { current, burstCount, abandoned } = resolveCurrentBuffer(state, now, options);
  const maxLength = options.maxLength ?? WEDGE_MAX_LENGTH;
  const startingFresh = abandoned || !current;
  return {
    buffer: (current + cleaned).slice(0, maxLength),
    lastAt: now,
    burstCount: startingFresh ? 1 : burstCount + 1,
  };
}

/** Sanitized fingerprint for dedupe — never the raw token. */
export function tokenDedupeKey(token: string): string {
  const value = extractQrTokenFromPayload(token);
  if (!value) {
    return "";
  }
  return `${value.length}:${value.slice(0, 12)}:${value.slice(-8)}`;
}

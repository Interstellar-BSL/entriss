import type { QrScanHandler, QrScannerAdapter } from "@/lib/devices/qr/interface";
import { normalizeQrPayload, validateQrPayloadShape } from "@/lib/devices/qr/normalize";
import type { DeviceRuntimeStatus, NormalizedQrScan } from "@/lib/devices/types";
import {
  appendWedgeFragment,
  bufferLooksComplete,
  bufferLooksPartialEntriss,
  buildWedgeDiagnostics,
  createWedgeBufferState,
  extractQrTokenFromPayload,
  flushWedgeBuffer,
  reduceWedgeKey,
  tokenDedupeKey,
  WEDGE_ASSEMBLE_GAP_MS,
  WEDGE_DEDUP_MS,
  WEDGE_INTER_CHAR_MS,
  WEDGE_MAX_LENGTH,
  WEDGE_SESSION_ABANDON_MS,
  WEDGE_SUBMIT_IDLE_MS,
  type WedgeScanDiagnostics,
  type WedgeTerminator,
} from "@/lib/kiosk/qr-wedge";

/**
 * Keyboard-wedge USB QR scanners (CECON CEO01GT-OM and similar).
 * Submits immediately when a complete signed token is assembled.
 */
export class KeyboardWedgeQrAdapter implements QrScannerAdapter {
  readonly providerId = "keyboard-wedge";
  readonly displayName = "USB keyboard-wedge scanner";

  private listening = false;
  private lastError: string | null = null;
  private lastSuccessAt: string | null = null;
  private lastDiagnostics: WedgeScanDiagnostics | null = null;
  private buffer = createWedgeBufferState();
  private callback: QrScanHandler | null = null;
  private diagnosticsCallback: ((d: WedgeScanDiagnostics) => void) | null = null;
  private errorCallback: ((message: string | null) => void) | null = null;
  private keyHandler: ((event: KeyboardEvent) => void) | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastEmitKey: string | null = null;
  private lastEmitAt = 0;

  async initialize(): Promise<void> {
    this.lastError = null;
  }

  async detect(): Promise<DeviceRuntimeStatus> {
    return this.getStatus();
  }

  async startScan(onScan: QrScanHandler): Promise<void> {
    if (typeof window === "undefined") {
      this.lastError = "Keyboard wedge requires a browser window.";
      return;
    }
    this.callback = onScan;
    this.listening = true;
    this.buffer = createWedgeBufferState();
    this.lastError = null;

    if (this.keyHandler) {
      window.removeEventListener("keydown", this.keyHandler, true);
    }

    this.keyHandler = (event: KeyboardEvent) => {
      this.handleKeyEvent(event);
    };
    window.addEventListener("keydown", this.keyHandler, true);
  }

  handleScan(rawPayload: string): NormalizedQrScan {
    const scan = normalizeQrPayload(rawPayload, "keyboard-wedge", this.providerId);
    if (this.listening) {
      this.lastSuccessAt = scan.capturedAt;
      this.lastError = null;
      this.callback?.(scan);
    }
    return scan;
  }

  validatePayload(rawPayload: string) {
    return validateQrPayloadShape(rawPayload);
  }

  onDiagnostics(cb: ((d: WedgeScanDiagnostics) => void) | null) {
    this.diagnosticsCallback = cb;
  }

  onError(cb: ((message: string | null) => void) | null) {
    this.errorCallback = cb;
  }

  getLastDiagnostics(): WedgeScanDiagnostics | null {
    return this.lastDiagnostics;
  }

  private setError(message: string | null) {
    this.lastError = message;
    this.errorCallback?.(message);
  }

  ingestRawText(raw: string, terminator: WedgeTerminator = "idle") {
    const now = Date.now();
    this.buffer = appendWedgeFragment(this.buffer, raw, now, {
      assembleGapMs: WEDGE_ASSEMBLE_GAP_MS,
      sessionAbandonMs: WEDGE_SESSION_ABANDON_MS,
      maxLength: WEDGE_MAX_LENGTH,
    });
    this.publishDiagnostics(this.buffer.buffer, terminator, this.buffer.burstCount);
    this.clearFlushTimer();

    if (bufferLooksComplete(this.buffer.buffer)) {
      const token = extractQrTokenFromPayload(this.buffer.buffer);
      const bursts = this.buffer.burstCount;
      this.buffer = createWedgeBufferState(now);
      this.emitToken(token, terminator, bursts);
      return;
    }

    if (bufferLooksPartialEntriss(this.buffer.buffer)) {
      this.armAbandonTimer();
      return;
    }

    if (this.buffer.buffer.trim().length > 0) {
      this.publishDiagnostics(
        this.buffer.buffer,
        terminator,
        this.buffer.burstCount,
        "incomplete",
      );
      this.setError(
        "QR scan failed: payload is not an Entriss visit token. Use Find My Visit or rescan.",
      );
      this.buffer = createWedgeBufferState(now);
    }
  }

  private handleKeyEvent(event: KeyboardEvent) {
    if (!this.listening || !this.callback) {
      return;
    }

    const result = reduceWedgeKey(
      this.buffer,
      {
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        target: event.target,
      },
      Date.now(),
      {
        interCharMs: WEDGE_INTER_CHAR_MS,
        assembleGapMs: WEDGE_ASSEMBLE_GAP_MS,
        sessionAbandonMs: WEDGE_SESSION_ABANDON_MS,
        maxLength: WEDGE_MAX_LENGTH,
      },
    );

    if (result.kind === "ignored") {
      return;
    }

    const target = event.target as HTMLElement | null;
    const isCapture = target?.getAttribute?.("data-qr-wedge") === "capture";
    if (isCapture && (event.key === "Enter" || event.key === "Tab" || event.key.length === 1)) {
      event.preventDefault();
    }

    this.clearFlushTimer();

    if (result.kind === "incomplete") {
      this.buffer = result.state;
      this.publishDiagnostics(
        result.snapshot,
        result.terminator,
        result.burstCount,
        "incomplete",
      );
      this.setError(result.reason);
      return;
    }

    this.buffer = result.state;

    if (result.kind === "submit") {
      this.emitToken(result.token, result.terminator, this.buffer.burstCount || 1);
      return;
    }

    this.publishDiagnostics(this.buffer.buffer, "none", this.buffer.burstCount);

    if (bufferLooksComplete(this.buffer.buffer)) {
      const token = extractQrTokenFromPayload(this.buffer.buffer);
      const bursts = this.buffer.burstCount;
      this.buffer = createWedgeBufferState(Date.now());
      this.emitToken(token, "none", bursts);
      return;
    }

    if (this.buffer.buffer.length > 0) {
      this.armAbandonTimer();
    }
  }

  private armAbandonTimer() {
    this.clearFlushTimer();
    const delay = Math.max(WEDGE_SUBMIT_IDLE_MS, WEDGE_SESSION_ABANDON_MS);
    this.flushTimer = setTimeout(() => this.tryFlush(), delay);
  }

  private tryFlush() {
    const result = flushWedgeBuffer(this.buffer, Date.now(), {
      submitIdleMs: WEDGE_SUBMIT_IDLE_MS,
      sessionAbandonMs: WEDGE_SESSION_ABANDON_MS,
      requireComplete: true,
    });
    if (result.kind === "ignored") {
      if (bufferLooksPartialEntriss(this.buffer.buffer)) {
        this.publishDiagnostics(this.buffer.buffer, "none", this.buffer.burstCount);
        this.armAbandonTimer();
      }
      return;
    }
    if (result.kind === "incomplete") {
      this.buffer = result.state;
      this.publishDiagnostics(
        result.snapshot,
        result.terminator,
        result.burstCount,
        "incomplete",
      );
      this.setError(result.reason);
      return;
    }
    this.buffer = result.state;
    if (result.kind === "submit") {
      this.emitToken(result.token, result.terminator, 1);
    }
  }

  private clearFlushTimer() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private publishDiagnostics(
    raw: string,
    terminator: WedgeTerminator,
    burstCount = 1,
    assembleStatusOverride?: WedgeScanDiagnostics["assembleStatus"],
  ) {
    const diagnostics = buildWedgeDiagnostics(
      raw,
      terminator,
      burstCount,
      assembleStatusOverride,
    );
    this.lastDiagnostics = diagnostics;
    this.diagnosticsCallback?.(diagnostics);
  }

  private emitToken(token: string, terminator: WedgeTerminator, burstCount: number) {
    this.publishDiagnostics(token, terminator, burstCount, "complete");

    if (!bufferLooksComplete(token)) {
      this.setError(
        "Incomplete QR token. Keep the code steady and rescan, or use Find My Visit.",
      );
      return;
    }

    const dedupe = tokenDedupeKey(token);
    const now = Date.now();
    if (dedupe && dedupe === this.lastEmitKey && now - this.lastEmitAt < WEDGE_DEDUP_MS) {
      return;
    }

    const validated = validateQrPayloadShape(token);
    if (!validated.ok) {
      this.setError(`Invalid QR format: ${validated.reason ?? "unreadable payload"}`);
      return;
    }

    this.lastEmitKey = dedupe;
    this.lastEmitAt = now;
    const scan = normalizeQrPayload(validated.token, "keyboard-wedge", this.providerId);
    this.lastSuccessAt = scan.capturedAt;
    this.setError(null);
    this.callback?.(scan);
  }

  async stopScan(): Promise<void> {
    this.listening = false;
    this.callback = null;
    this.clearFlushTimer();
    this.buffer = createWedgeBufferState();
    if (this.keyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", this.keyHandler, true);
    }
    this.keyHandler = null;
  }

  async getStatus(): Promise<DeviceRuntimeStatus> {
    const listening = this.listening;
    return {
      deviceType: "qr_scanner",
      provider: this.providerId,
      model: "CECON / USB keyboard-wedge",
      connectionMethod: "usb-hid-keyboard",
      enabled: true,
      availability: listening ? "available" : "unavailable",
      health: this.lastError ? "error" : listening ? "ready" : "unknown",
      message: this.lastError
        ? this.lastError
        : listening
          ? this.lastDiagnostics
            ? `Listening · ${this.lastDiagnostics.sanitizedPreview} · bursts ${this.lastDiagnostics.burstCount} · ${this.lastDiagnostics.assembleStatus}`
            : "Listening for keyboard-wedge scans (CECON / USB barcode)."
          : "Not listening.",
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
      details: this.lastDiagnostics
        ? {
            bufferedLength: this.lastDiagnostics.bufferedLength,
            burstCount: this.lastDiagnostics.burstCount,
            inputType: this.lastDiagnostics.inputType,
            terminator: this.lastDiagnostics.terminator,
            looksLikeEntrissToken: this.lastDiagnostics.looksLikeEntrissToken,
            completeTokenAssembled: this.lastDiagnostics.completeTokenAssembled,
            assembleStatus: this.lastDiagnostics.assembleStatus,
          }
        : undefined,
    };
  }

  async disconnect(): Promise<void> {
    await this.stopScan();
  }
}

export function createKeyboardWedgeQrAdapter(): QrScannerAdapter {
  return new KeyboardWedgeQrAdapter();
}

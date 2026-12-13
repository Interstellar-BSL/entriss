import type {
  FingerprintAdapter,
  FingerprintEnrollInput,
  FingerprintVerifyInput,
} from "@/lib/devices/fingerprint/interface";
import type {
  DeviceRuntimeStatus,
  FingerprintCaptureResult,
  FingerprintEnrollResult,
  FingerprintVerifyResult,
} from "@/lib/devices/types";

export type DigitalPersonaHostSignals = {
  /** Windows PnP reports the U.are.U / DigitalPersona reader. */
  readerPresent?: boolean;
  /** Windows driver bound (Status=OK, not Code 28). May still be WBF-only. */
  windowsDriverOk?: boolean;
  /** @deprecated Use windowsDriverOk. */
  driverInstalled?: boolean;
  /** Bound driver is Windows Biometric Framework only. */
  wbfOnly?: boolean;
  /** Raw ConfigManagerErrorCode when known (28 = failed install). */
  configManagerErrorCode?: number | null;
  /** HID DigitalPersona Lite Client / Workstation agent running. */
  agentAvailable?: boolean;
  agentInstalled?: boolean;
  /** window.WebSdk (or equivalent) loaded in the page. */
  webSdkLoaded?: boolean;
  readerModel?: string | null;
  executionBoundary?: string | null;
  hostKind?: "local-windows" | "non-windows" | "probe-failed" | null;
  lastError?: string | null;
  probeNotes?: string | null;
};

/**
 * HID DigitalPersona fingerprint adapter (initial supported provider).
 *
 * Browser JavaScript cannot open the USB reader directly. Capture requires:
 * 1. Windows driver bound to the reader (WBF or HID) — Device Manager OK
 * 2. HID Authentication Device Client (formerly Lite Client) or Workstation —
 *    service DpHost + DPAgent provide the local channel
 * 3. Browser scripts: @digitalpersona/websdk + @digitalpersona/fingerprint
 *    (see lib/devices/fingerprint/browser/hid-fingerprint-client.ts)
 * 4. Matching via DigitalPersona Auth Server / enrollment APIs — not implemented yet
 *
 * WBF "working properly" ≠ enrollment-ready. Capture success ≠ enrolled.
 * This adapter never fabricates enrollment success or stores raw samples.
 */
export class DigitalPersonaFingerprintAdapter implements FingerprintAdapter {
  readonly providerId = "hid-digitalpersona";
  readonly displayName = "HID DigitalPersona";
  readonly templatesPortable = false;

  private signals: DigitalPersonaHostSignals = {};
  private cancelled = false;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;

  async initialize(): Promise<void> {
    this.cancelled = false;
    if (typeof window !== "undefined") {
      this.signals = {
        ...this.signals,
        webSdkLoaded: typeof window.WebSdk !== "undefined",
      };
    }
  }

  /** Merge workstation / Windows probe signals (from API or local probe). */
  applyHostSignals(signals: DigitalPersonaHostSignals) {
    this.signals = { ...this.signals, ...signals };
    if (signals.lastError) {
      this.lastError = signals.lastError;
    }
  }

  async detect(): Promise<DeviceRuntimeStatus> {
    return this.getStatus();
  }

  async connect(): Promise<DeviceRuntimeStatus> {
    await this.initialize();
    return this.getStatus();
  }

  async disconnect(): Promise<void> {
    this.cancelled = true;
  }

  async getStatus(): Promise<DeviceRuntimeStatus> {
    const model = this.signals.readerModel ?? "DigitalPersona 4500 (expected)";
    const readerPresent = this.signals.readerPresent === true;
    const windowsDriverOk =
      this.signals.windowsDriverOk === true || this.signals.driverInstalled === true;
    const wbfOnly = this.signals.wbfOnly === true;
    const code = this.signals.configManagerErrorCode;
    const agentInstalled = this.signals.agentInstalled === true;
    const agentAvailable = this.signals.agentAvailable === true;
    const webSdkLoaded =
      this.signals.webSdkLoaded === true ||
      (typeof window !== "undefined" && typeof window.WebSdk !== "undefined");
    const hostKind = this.signals.hostKind ?? null;

    let availability: DeviceRuntimeStatus["availability"] = "unavailable";
    let health: DeviceRuntimeStatus["health"] = "error";
    let message = "DigitalPersona reader not ready";
    let readiness:
      | "not_detected"
      | "driver_missing"
      | "driver_ok_sdk_unavailable"
      | "agent_unavailable"
      | "sdk_unavailable"
      | "ready"
      | "unknown_host" = "not_detected";

    if (hostKind === "non-windows") {
      availability = "unavailable";
      health = "unknown";
      readiness = "unknown_host";
      message =
        "Fingerprint USB cannot be probed from this host (not Windows / remote deploy). Open device status on the kiosk PC — do not treat this as a missing driver.";
    } else if (this.signals.readerPresent === false) {
      availability = "disconnected";
      readiness = "not_detected";
      message = "Fingerprint reader not detected on this workstation";
    } else if (readerPresent && code === 28) {
      availability = "driver_missing";
      readiness = "driver_missing";
      message =
        "DigitalPersona reader present but Windows reports ConfigManagerErrorCode 28 (driver install failed). Check Device Manager.";
    } else if (readerPresent && !windowsDriverOk) {
      availability = "driver_missing";
      readiness = "driver_missing";
      message = `DigitalPersona reader present but Windows driver is not OK (Status/error ${code ?? "unknown"}).`;
    } else if (readerPresent && windowsDriverOk && !agentAvailable) {
      // WBF working properly falls here — NOT Code 28.
      availability = "agent_missing";
      readiness = agentInstalled ? "agent_unavailable" : "driver_ok_sdk_unavailable";
      health = "degraded";
      message = wbfOnly
        ? "Driver installed (WBF). Windows reports the reader working, but HID DigitalPersona Lite Client/Workstation is required for app enrollment — WBF alone is not enough."
        : agentInstalled
          ? "Windows driver OK. Local HID DigitalPersona client is installed but not running."
          : "Windows driver OK. Local HID DigitalPersona client (Lite Client/Workstation) is not available.";
    } else if (readerPresent && windowsDriverOk && agentAvailable && !webSdkLoaded) {
      availability = "sdk_missing";
      readiness = "sdk_unavailable";
      health = "degraded";
      message =
        "Driver and local HID client look present, but DigitalPersona WebSDK is not loaded in this page.";
    } else if (readerPresent && windowsDriverOk && agentAvailable && webSdkLoaded) {
      availability = "available";
      health = "ready";
      readiness = "ready";
      message = "DigitalPersona stack reported ready for enrollment capture";
    } else if (this.signals.readerPresent === undefined) {
      availability = "unavailable";
      health = "unknown";
      readiness = "unknown_host";
      message =
        "Workstation has not reported DigitalPersona hardware status. Run a fresh probe on the kiosk PC.";
    }

    return {
      deviceType: "fingerprint_reader",
      provider: this.providerId,
      model,
      connectionMethod: "usb-sdk-agent",
      enabled: true,
      availability,
      health,
      message,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError ?? this.signals.lastError ?? null,
      details: {
        readerPresent: readerPresent || false,
        windowsDriverOk,
        driverInstalled: windowsDriverOk,
        wbfOnly,
        configManagerErrorCode: code ?? null,
        agentInstalled,
        agentAvailable,
        webSdkLoaded,
        readiness,
        hostKind,
        templatesPortable: false,
        probeNotes: this.signals.probeNotes ?? null,
        executionBoundary: this.signals.executionBoundary ?? null,
      },
    };
  }

  async capture(): Promise<FingerprintCaptureResult> {
    if (this.cancelled) {
      return {
        ok: false,
        code: "cancelled",
        message: "Fingerprint capture cancelled",
        provider: this.providerId,
      };
    }
    const status = await this.getStatus();
    if (status.availability !== "available") {
      return this.blockedCapture(status.availability, status.message);
    }
    this.lastError =
      "Capture must run in the browser via HidFingerprintBrowserClient (Integrations → HID fingerprint lab). Server-side Node cannot open the reader. Samples must not be posted to the API.";
    return {
      ok: false,
      code: "sdk_unavailable",
      message: this.lastError,
      provider: this.providerId,
    };
  }

  async enroll(input: FingerprintEnrollInput): Promise<FingerprintEnrollResult> {
    if (!input.consentConfirmed) {
      return {
        ok: false,
        code: "consent_required",
        message: "Biometric consent is required before enrollment",
        provider: this.providerId,
      };
    }
    const status = await this.getStatus();
    if (status.availability !== "available") {
      return {
        ok: false,
        code: this.mapAvailability(status.availability),
        message: status.message,
        provider: this.providerId,
      };
    }
    this.lastError =
      "Enrollment failed: HID Intermediate capture is not a BioStar template. This workstation has no licensed FingerJet/U.are.U enrollment SDK export for BioStar’s 384-byte format, and templatesPortable=false. Enrollment stays Not enrolled until a Suprema BioStar-managed scanner enrolls the visitor (or HID Auth Server matching is licensed separately).";
    return {
      ok: false,
      code: "sdk_unavailable",
      message: this.lastError,
      provider: this.providerId,
    };
  }

  async verify(input: FingerprintVerifyInput): Promise<FingerprintVerifyResult> {
    if (!input.enrollmentRef) {
      return {
        ok: false,
        code: "enrollment_missing",
        message: "No enrollment reference for this visitor/provider",
        matched: false,
        provider: this.providerId,
      };
    }
    const status = await this.getStatus();
    if (status.availability !== "available") {
      return {
        ok: false,
        code: this.mapAvailability(status.availability),
        message: status.message,
        matched: false,
        provider: this.providerId,
      };
    }
    this.lastError =
      "Enrollment failed: DigitalPersona matching engine / Auth Server path is not available in this environment.";
    return {
      ok: false,
      code: "sdk_unavailable",
      message: this.lastError,
      matched: false,
      provider: this.providerId,
    };
  }

  async cancelOperation(): Promise<void> {
    this.cancelled = true;
  }

  private blockedCapture(
    availability: DeviceRuntimeStatus["availability"],
    message: string,
  ): FingerprintCaptureResult {
    return {
      ok: false,
      code: this.mapAvailability(availability),
      message,
      provider: this.providerId,
    };
  }

  private mapAvailability(
    availability: DeviceRuntimeStatus["availability"],
  ): FingerprintCaptureResult["code"] {
    switch (availability) {
      case "disconnected":
        return "reader_disconnected";
      case "unsupported":
        return "unsupported_reader";
      case "driver_missing":
        return "driver_missing";
      case "agent_missing":
        return "agent_unavailable";
      case "sdk_missing":
        return "sdk_unavailable";
      default:
        return "sdk_unavailable";
    }
  }
}

export function createDigitalPersonaFingerprintAdapter(
  signals?: DigitalPersonaHostSignals,
): FingerprintAdapter {
  const adapter = new DigitalPersonaFingerprintAdapter();
  if (signals) {
    adapter.applyHostSignals(signals);
  }
  return adapter;
}

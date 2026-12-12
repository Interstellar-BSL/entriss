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
  /** ConfigManagerErrorCode 28 / failed install. */
  driverInstalled?: boolean;
  /** HID DigitalPersona Lite Client / Workstation agent running. */
  agentAvailable?: boolean;
  /** window.WebSdk (or equivalent) loaded in the page. */
  webSdkLoaded?: boolean;
  readerModel?: string | null;
  lastError?: string | null;
};

declare global {
  interface Window {
    WebSdk?: unknown;
  }
}

/**
 * HID DigitalPersona fingerprint adapter (initial supported provider).
 *
 * Browser JavaScript cannot open the USB reader directly. Capture requires:
 * 1. Non-WBF DigitalPersona driver installed for the reader
 * 2. HID DigitalPersona Workstation or Lite Client (local agent)
 * 3. DigitalPersona WebSDK script in the page
 * 4. @digitalpersona/devices (optional) talking to that agent
 * 5. Matching via DigitalPersona Auth Server or a separate matching engine
 *
 * This adapter never fabricates enrollment or verification success.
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
    const driverInstalled = this.signals.driverInstalled === true;
    const agentAvailable = this.signals.agentAvailable === true;
    const webSdkLoaded =
      this.signals.webSdkLoaded === true ||
      (typeof window !== "undefined" && typeof window.WebSdk !== "undefined");

    let availability: DeviceRuntimeStatus["availability"] = "unavailable";
    let health: DeviceRuntimeStatus["health"] = "error";
    let message = "DigitalPersona reader not ready";

    if (this.signals.readerPresent === false) {
      availability = "disconnected";
      message = "DigitalPersona reader not detected on this workstation";
    } else if (this.signals.driverInstalled === false) {
      availability = "driver_missing";
      message =
        "DigitalPersona reader present but Windows reports no driver (ConfigManagerErrorCode 28). Install the HID DigitalPersona driver — WBF alone is not enough for app enrollment.";
    } else if (!agentAvailable) {
      availability = "agent_missing";
      message =
        "Install HID DigitalPersona Workstation or Lite Client so the browser can reach the reader via WebSDK.";
    } else if (!webSdkLoaded) {
      availability = "sdk_missing";
      message =
        "DigitalPersona WebSDK is not loaded in the page. Add the WebSdk client script on the kiosk/reception workstation.";
    } else if (readerPresent && driverInstalled && agentAvailable && webSdkLoaded) {
      availability = "available";
      health = "ready";
      message = "DigitalPersona stack reported ready";
    } else if (this.signals.readerPresent === undefined) {
      availability = "unavailable";
      health = "unknown";
      message =
        "Workstation has not reported DigitalPersona hardware status. Run the Windows probe on the kiosk PC.";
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
        driverInstalled: driverInstalled || false,
        agentAvailable,
        webSdkLoaded,
        templatesPortable: false,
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
      "DigitalPersona capture API is not wired: WebSDK agent channel is required and not confirmed.";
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
      "Enrollment refused: DigitalPersona enrollment requires a live WebSDK/agent session and matching engine. Success was not confirmed.";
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
      "Verification refused: DigitalPersona matching engine / Auth Server path is not available in this environment.";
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

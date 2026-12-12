/**
 * Browser-only HID DigitalPersona fingerprint client.
 *
 * Loads @digitalpersona/websdk + @digitalpersona/fingerprint via <script> tags
 * (IIFE globals). Communicates with the local HID Authentication Device Client
 * (DpHost / DPAgent). Never runs in Node / on Vercel.
 *
 * Capture samples stay in-memory only long enough to confirm acquisition —
 * they are not persisted and must not be posted to the server.
 */

export type HidSdkLoadState =
  | "idle"
  | "loading"
  | "loaded"
  | "failed";

export type HidReaderDiscovery = {
  connected: boolean;
  deviceIds: string[];
  devices: Array<{
    deviceId: string;
    modality: number | null;
    technology: number | null;
  }>;
  message: string;
};

export type HidCaptureOutcome = {
  ok: boolean;
  code:
    | "ok"
    | "consent_required"
    | "sdk_unavailable"
    | "agent_unavailable"
    | "reader_disconnected"
    | "capture_timeout"
    | "poor_quality"
    | "cancelled"
    | "error";
  message: string;
  /** Opaque capture marker — never contains biometric sample bytes. */
  sampleRef?: string;
  deviceUid?: string;
  sampleFormat?: "Intermediate" | "Raw" | "Compressed" | "PngImage" | "unknown";
  /** Length of discarded sample payload (diagnostics only). */
  discardedPayloadLength?: number;
  quality?: number;
};

const WEBSDK_SRC = "/vendor/hid/websdk.client.ui.min.js";
const FINGERPRINT_SRC = "/vendor/hid/fingerprint.sdk.min.js";
const DEFAULT_CAPTURE_TIMEOUT_MS = 30_000;

let loadState: HidSdkLoadState = "idle";
let loadPromise: Promise<void> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") {
      reject(new Error("HID fingerprint SDK requires a browser document"));
      return;
    }
    const existing = document.querySelector(`script[data-hid-sdk="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.dataset.hidSdk = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load HID script: ${src}`));
    document.head.appendChild(script);
  });
}

export function getHidSdkLoadState(): HidSdkLoadState {
  return loadState;
}

/** Load WebSdk then Fingerprint IIFE scripts (browser only). */
export async function ensureHidFingerprintSdkLoaded(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("HID fingerprint SDK is browser-only");
  }
  if (window.Fingerprint?.WebApi && window.WebSdk) {
    loadState = "loaded";
    return;
  }
  if (loadPromise) {
    return loadPromise;
  }
  loadState = "loading";
  loadPromise = (async () => {
    await loadScript(WEBSDK_SRC);
    await loadScript(FINGERPRINT_SRC);
    if (!window.WebSdk) {
      throw new Error("WebSdk global missing after script load");
    }
    if (!window.Fingerprint?.WebApi) {
      throw new Error("Fingerprint.WebApi global missing after script load");
    }
    loadState = "loaded";
  })().catch((error) => {
    loadState = "failed";
    loadPromise = null;
    throw error;
  });
  return loadPromise;
}

function formatSampleFormat(format: number | undefined): HidCaptureOutcome["sampleFormat"] {
  switch (format) {
    case 1:
      return "Raw";
    case 2:
      return "Intermediate";
    case 3:
      return "Compressed";
    case 5:
      return "PngImage";
    default:
      return "unknown";
  }
}

export class HidFingerprintBrowserClient {
  private api: Fingerprint.WebApi | null = null;
  private capturing = false;
  private cancelled = false;

  async initialize(): Promise<{ ok: boolean; message: string }> {
    try {
      await ensureHidFingerprintSdkLoaded();
      this.api = new window.Fingerprint!.WebApi();
      return {
        ok: true,
        message: "HID WebSdk + Fingerprint.WebApi initialized in the browser",
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : "SDK initialization failed",
      };
    }
  }

  /**
   * Discover readers through the local Authentication Device Client channel.
   */
  async discoverReaders(): Promise<HidReaderDiscovery> {
    if (!this.api) {
      const init = await this.initialize();
      if (!init.ok || !this.api) {
        return {
          connected: false,
          deviceIds: [],
          devices: [],
          message: init.message,
        };
      }
    }

    try {
      const deviceIds = await this.api.enumerateDevices();
      const devices = [];
      for (const deviceId of deviceIds) {
        try {
          const info = await this.api.getDeviceInfo(deviceId);
          devices.push({
            deviceId,
            modality: info?.eDeviceModality ?? null,
            technology: info?.eDeviceTech ?? null,
          });
        } catch {
          devices.push({ deviceId, modality: null, technology: null });
        }
      }
      if (deviceIds.length === 0) {
        return {
          connected: true,
          deviceIds: [],
          devices: [],
          message:
            "Connected to HID Authentication Device Client, but no fingerprint readers were reported. Check the DP4500 USB connection.",
        };
      }
      return {
        connected: true,
        deviceIds,
        devices,
        message: `Discovered ${deviceIds.length} fingerprint reader(s) via HID Authentication Device Client`,
      };
    } catch (error) {
      return {
        connected: false,
        deviceIds: [],
        devices: [],
        message:
          error instanceof Error
            ? `Local HID client communication failed: ${error.message}`
            : "Local HID client communication failed",
      };
    }
  }

  /**
   * Controlled capture test with explicit consent.
   * Samples are discarded immediately after measuring length — never stored or uploaded.
   */
  async captureSample(options: {
    consentConfirmed: boolean;
    timeoutMs?: number;
    deviceUid?: string;
  }): Promise<HidCaptureOutcome> {
    if (!options.consentConfirmed) {
      return {
        ok: false,
        code: "consent_required",
        message: "Explicit biometric consent is required before capture",
      };
    }

    if (!this.api) {
      const init = await this.initialize();
      if (!init.ok || !this.api) {
        return { ok: false, code: "sdk_unavailable", message: init.message };
      }
    }

    const discovery = await this.discoverReaders();
    if (!discovery.connected) {
      return {
        ok: false,
        code: "agent_unavailable",
        message: discovery.message,
      };
    }
    if (discovery.deviceIds.length === 0) {
      return {
        ok: false,
        code: "reader_disconnected",
        message: discovery.message,
      };
    }

    const deviceUid = options.deviceUid ?? discovery.deviceIds[0];
    const timeoutMs = options.timeoutMs ?? DEFAULT_CAPTURE_TIMEOUT_MS;
    this.cancelled = false;
    this.capturing = true;

    return new Promise<HidCaptureOutcome>((resolve) => {
      let settled = false;
      let lastQuality: number | undefined;
      const api = this.api!;

      const cleanup = async () => {
        api.onSamplesAcquired = undefined;
        api.onQualityReported = undefined;
        api.onErrorOccurred = undefined;
        api.onDeviceDisconnected = undefined;
        api.onCommunicationFailed = undefined;
        try {
          await api.stopAcquisition(deviceUid);
        } catch {
          // ignore stop errors after settle
        }
        this.capturing = false;
      };

      const finish = (outcome: HidCaptureOutcome) => {
        if (settled) {
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        void cleanup().finally(() => resolve(outcome));
      };

      const timer = window.setTimeout(() => {
        finish({
          ok: false,
          code: "capture_timeout",
          message: `No fingerprint sample within ${timeoutMs}ms. Keep your finger on the reader and try again.`,
          deviceUid,
          quality: lastQuality,
        });
      }, timeoutMs);

      api.onCommunicationFailed = () => {
        finish({
          ok: false,
          code: "agent_unavailable",
          message:
            "Communication with HID Authentication Device Client failed. Ensure DpHost/DPAgent is running.",
          deviceUid,
        });
      };

      api.onDeviceDisconnected = (event) => {
        if (event.deviceUid === deviceUid) {
          finish({
            ok: false,
            code: "reader_disconnected",
            message: "Fingerprint reader disconnected during capture",
            deviceUid,
          });
        }
      };

      api.onQualityReported = (event) => {
        lastQuality = event.quality;
      };

      api.onErrorOccurred = (event) => {
        finish({
          ok: false,
          code: "error",
          message: `Fingerprint capture error (code ${event.error})`,
          deviceUid,
          quality: lastQuality,
        });
      };

      api.onSamplesAcquired = (event) => {
        // Discard biometric payload immediately — never return or upload it.
        const payload = typeof event.samples === "string" ? event.samples : "";
        const discardedPayloadLength = payload.length;
        const sampleRef = `hid-capture:${event.deviceUid}:${Date.now()}:${discardedPayloadLength}`;
        finish({
          ok: true,
          code: "ok",
          message:
            "Fingerprint sample acquired from the reader. Sample discarded in-browser — not enrolled and not uploaded. Matching/template storage is not configured yet.",
          sampleRef,
          deviceUid: event.deviceUid,
          sampleFormat: formatSampleFormat(event.sampleFormat),
          discardedPayloadLength,
          quality: lastQuality,
        });
      };

      const sampleFormat =
        window.Fingerprint?.SampleFormat?.Intermediate ??
        (2 as Fingerprint.SampleFormat);

      void api
        .startAcquisition(sampleFormat, deviceUid)
        .catch((error: unknown) => {
          finish({
            ok: false,
            code: "error",
            message:
              error instanceof Error
                ? `Failed to start acquisition: ${error.message}`
                : "Failed to start fingerprint acquisition",
            deviceUid,
          });
        });
    });
  }

  async cancelCapture(): Promise<void> {
    this.cancelled = true;
    if (!this.api || !this.capturing) {
      return;
    }
    try {
      await this.api.stopAcquisition();
    } catch {
      // ignore
    }
    this.capturing = false;
  }

  isCapturing(): boolean {
    return this.capturing;
  }
}

export function createHidFingerprintBrowserClient(): HidFingerprintBrowserClient {
  return new HidFingerprintBrowserClient();
}

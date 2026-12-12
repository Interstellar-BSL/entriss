import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type WindowsQrProbe = {
  present: boolean;
  status: string | null;
  name: string | null;
  instanceId: string | null;
  className: string | null;
  notes: string;
};

export type WindowsFingerprintProbe = {
  present: boolean;
  status: string | null;
  name: string | null;
  instanceId: string | null;
  configManagerErrorCode: number | null;
  /** Windows reports a driver (may be WBF-only). */
  driverInstalled: boolean;
  /** True when only the Windows Biometric Framework path is present. */
  wbfOnly: boolean;
  agentInstalled: boolean;
  agentRunning: boolean;
  webSdkPathPresent: boolean;
  notes: string;
};

export type WindowsDeviceProbeResult = {
  platform: string;
  probedAt: string;
  executionBoundary: string;
  qr: WindowsQrProbe;
  fingerprint: WindowsFingerprintProbe;
};

const CECON_VID_PID = "VID_9901&PID_0301";
const DP4500_VID_PID = "VID_05BA&PID_000A";

function emptyQr(notes: string): WindowsQrProbe {
  return {
    present: false,
    status: null,
    name: null,
    instanceId: null,
    className: null,
    notes,
  };
}

function emptyFp(notes: string): WindowsFingerprintProbe {
  return {
    present: false,
    status: null,
    name: null,
    instanceId: null,
    configManagerErrorCode: null,
    driverInstalled: false,
    wbfOnly: false,
    agentInstalled: false,
    agentRunning: false,
    webSdkPathPresent: false,
    notes,
  };
}

/**
 * Probe USB devices from the machine running the Node process.
 * When the API is hosted remotely (Neon/Azure/etc.), this will NOT see the
 * developer's USB ports — callers must treat that as an execution boundary.
 */
export async function probeWindowsDevices(): Promise<WindowsDeviceProbeResult> {
  const probedAt = new Date().toISOString();
  if (process.platform !== "win32") {
    return {
      platform: process.platform,
      probedAt,
      executionBoundary:
        "Node process is not Windows. USB devices attached to a Windows laptop are not visible here.",
      qr: emptyQr("Not on Windows"),
      fingerprint: emptyFp("Not on Windows"),
    };
  }

  try {
    const script = `
$ErrorActionPreference = 'SilentlyContinue'
$qr = Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPDeviceID -match '${CECON_VID_PID}' } | Select-Object -First 1 Name, Status, PNPClass, PNPDeviceID
$fp = Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPDeviceID -match '${DP4500_VID_PID}' } | Select-Object -First 1 Name, Status, PNPDeviceID, ConfigManagerErrorCode
$agentPaths = @(
  'C:\\Program Files\\HID Global',
  'C:\\Program Files (x86)\\HID Global',
  'C:\\Program Files\\DigitalPersona',
  'C:\\Program Files (x86)\\DigitalPersona'
) | Where-Object { Test-Path $_ }
$agentProc = Get-Process | Where-Object { $_.ProcessName -match 'DigitalPersona|DPAgent|WebSdk|HidFp|UareU' } | Select-Object -First 1 ProcessName
[pscustomobject]@{
  qrName = $qr.Name
  qrStatus = $qr.Status
  qrClass = $qr.PNPClass
  qrId = $qr.PNPDeviceID
  fpName = $fp.Name
  fpStatus = $fp.Status
  fpId = $fp.PNPDeviceID
  fpCode = $fp.ConfigManagerErrorCode
  agentPath = [bool]$agentPaths
  agentProc = [bool]$agentProc
} | ConvertTo-Json -Compress
`;
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { timeout: 20_000, windowsHide: true },
    );
    const parsed = JSON.parse(stdout.trim() || "{}") as {
      qrName?: string;
      qrStatus?: string;
      qrClass?: string;
      qrId?: string;
      fpName?: string;
      fpStatus?: string;
      fpId?: string;
      fpCode?: number;
      agentPath?: boolean;
      agentProc?: boolean;
    };

    const qrPresent = Boolean(parsed.qrId);
    const fpPresent = Boolean(parsed.fpId);
    const fpCode = typeof parsed.fpCode === "number" ? parsed.fpCode : null;
    // Error code 28 = drivers not installed (CM_PROB_FAILED_INSTALL)
    const driverInstalled = fpPresent && parsed.fpStatus === "OK" && fpCode !== 28;
    const wbfOnly = Boolean(parsed.fpName && /\(WBF\)/i.test(parsed.fpName));

    return {
      platform: process.platform,
      probedAt,
      executionBoundary:
        "Node process is running on Windows. Probe reflects USB devices visible to this host only.",
      qr: {
        present: qrPresent,
        status: parsed.qrStatus ?? null,
        name: parsed.qrName ?? null,
        instanceId: parsed.qrId ?? null,
        className: parsed.qrClass ?? null,
        notes: qrPresent
          ? "Windows enumerates this USB device as a keyboard/HID input device (keyboard-wedge compatible)."
          : "No CECON VID_9901&PID_0301 device reported by Win32_PnPEntity.",
      },
      fingerprint: {
        present: fpPresent,
        status: parsed.fpStatus ?? null,
        name: parsed.fpName ?? null,
        instanceId: parsed.fpId ?? null,
        configManagerErrorCode: fpCode,
        driverInstalled,
        wbfOnly,
        agentInstalled: Boolean(parsed.agentPath),
        agentRunning: Boolean(parsed.agentProc),
        webSdkPathPresent: Boolean(parsed.agentPath),
        notes: !fpPresent
          ? "No DigitalPersona 4500 (VID_05BA&PID_000A) reported by Win32_PnPEntity."
          : !driverInstalled
            ? `Reader present with Status=${parsed.fpStatus ?? "unknown"}, ConfigManagerErrorCode=${fpCode ?? "n/a"}. Application-level enrollment needs the HID DigitalPersona driver + Lite Client/Workstation + WebSDK.`
            : wbfOnly
              ? "Windows Biometric Framework (WBF) driver is present. WBF alone does not provide DigitalPersona WebSDK enrollment — install HID DigitalPersona Workstation or Lite Client + WebSDK."
              : !parsed.agentPath
                ? "Driver appears OK but HID DigitalPersona Workstation/Lite Client was not found under Program Files."
                : "Reader and agent path signals look present; confirm WebSDK in the browser before claiming capture.",
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Probe failed";
    return {
      platform: process.platform,
      probedAt,
      executionBoundary: "Windows probe failed to execute.",
      qr: emptyQr(message),
      fingerprint: emptyFp(message),
    };
  }
}

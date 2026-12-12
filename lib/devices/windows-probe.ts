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
  /** Windows PnP Status=OK and ConfigManagerErrorCode is not 28. */
  windowsDriverOk: boolean;
  /** @deprecated Prefer windowsDriverOk — kept for older callers. */
  driverInstalled: boolean;
  /** True when the bound driver is Windows Biometric Framework (WBF). */
  wbfOnly: boolean;
  agentInstalled: boolean;
  agentRunning: boolean;
  webSdkPathPresent: boolean;
  /** How many matching PnP instances were found (failed + healthy). */
  instanceCount: number;
  notes: string;
};

export type WindowsDeviceProbeResult = {
  platform: string;
  probedAt: string;
  /**
   * Where this probe ran. Remote hosts (Vercel) cannot see the kiosk USB bus —
   * only the Node process host's devices are visible.
   */
  executionBoundary: string;
  hostKind: "local-windows" | "non-windows" | "probe-failed";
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
    windowsDriverOk: false,
    driverInstalled: false,
    wbfOnly: false,
    agentInstalled: false,
    agentRunning: false,
    webSdkPathPresent: false,
    instanceCount: 0,
    notes,
  };
}

type ParsedFpRow = {
  Name?: string;
  Status?: string;
  Code?: number;
  Id?: string;
  Class?: string;
};

/**
 * Prefer a healthy PnP instance over a failed sibling (Code 28 ghost entries).
 */
export function pickPreferredFingerprintInstance(rows: ParsedFpRow[]): ParsedFpRow | null {
  if (!rows.length) {
    return null;
  }
  const healthy = rows.find(
    (row) => row.Status === "OK" && (row.Code === 0 || row.Code === undefined || row.Code === null),
  );
  if (healthy) {
    return healthy;
  }
  const named = rows.find((row) => row.Name && /U\.are\.U|DigitalPersona|4500/i.test(row.Name));
  return named ?? rows[0] ?? null;
}

/**
 * Probe USB devices from the machine running the Node process.
 * When the API is hosted remotely (Vercel), this will NOT see the
 * kiosk laptop's USB ports — callers must treat that as an execution boundary.
 */
export async function probeWindowsDevices(): Promise<WindowsDeviceProbeResult> {
  const probedAt = new Date().toISOString();
  if (process.platform !== "win32") {
    return {
      platform: process.platform,
      probedAt,
      executionBoundary:
        "Node process is not Windows (e.g. Vercel/Linux). USB devices on the kiosk laptop are not visible here. Run device status on the Windows kiosk host, or report workstation signals from a local agent.",
      hostKind: "non-windows",
      qr: emptyQr("Not on Windows — cannot enumerate kiosk USB devices from this host."),
      fingerprint: emptyFp(
        "Not on Windows — cannot enumerate DigitalPersona USB from this host. Do not treat this as ConfigManagerErrorCode 28.",
      ),
    };
  }

  try {
    const script = `
$ErrorActionPreference = 'SilentlyContinue'
$qr = Get-CimInstance Win32_PnPEntity | Where-Object { $_.PNPDeviceID -match '${CECON_VID_PID}' } | Select-Object -First 1 Name, Status, PNPClass, PNPDeviceID
$fps = @(Get-CimInstance Win32_PnPEntity | Where-Object {
  $_.PNPDeviceID -match '${DP4500_VID_PID}' -or ($_.Name -match 'U\\.are\\.U|DigitalPersona 4500|Fingerprint Reader \\(WBF\\)')
} | Select-Object Name, Status, PNPDeviceID, ConfigManagerErrorCode, PNPClass)
$agentPaths = @(
  'C:\\Program Files\\HID Global\\Authentication Device Client',
  'C:\\Program Files (x86)\\HID Global\\Authentication Device Client',
  'C:\\Program Files\\HID Global',
  'C:\\Program Files (x86)\\HID Global',
  'C:\\Program Files\\DigitalPersona',
  'C:\\Program Files (x86)\\DigitalPersona'
) | Where-Object { Test-Path $_ }
$agentProc = Get-Process | Where-Object { $_.ProcessName -match 'DPAgent|DpHostW|DigitalPersona|WebSdk|HidFp|UareU' } | Select-Object -First 1 ProcessName
$dpHost = Get-Service -Name 'DpHost' -ErrorAction SilentlyContinue
[pscustomobject]@{
  qrName = $qr.Name
  qrStatus = $qr.Status
  qrClass = $qr.PNPClass
  qrId = $qr.PNPDeviceID
  fpRows = @($fps | ForEach-Object {
    [pscustomobject]@{
      Name = $_.Name
      Status = $_.Status
      Code = $_.ConfigManagerErrorCode
      Id = $_.PNPDeviceID
      Class = $_.PNPClass
    }
  })
  agentPath = [bool]$agentPaths
  agentProc = [bool]$agentProc
  dpHostRunning = [bool]($dpHost -and $dpHost.Status -eq 'Running')
  authDeviceClient = [bool](Test-Path 'C:\\Program Files\\HID Global\\Authentication Device Client')
} | ConvertTo-Json -Compress -Depth 5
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
      fpRows?: ParsedFpRow | ParsedFpRow[];
      agentPath?: boolean;
      agentProc?: boolean;
      dpHostRunning?: boolean;
      authDeviceClient?: boolean;
    };

    const qrPresent = Boolean(parsed.qrId);
    const fpRowsRaw = parsed.fpRows;
    const fpRows: ParsedFpRow[] = !fpRowsRaw
      ? []
      : Array.isArray(fpRowsRaw)
        ? fpRowsRaw
        : [fpRowsRaw];
    const preferred = pickPreferredFingerprintInstance(fpRows);
    const fpPresent = Boolean(preferred?.Id || preferred?.Name);
    const fpCode =
      typeof preferred?.Code === "number"
        ? preferred.Code
        : preferred?.Code == null
          ? null
          : Number(preferred.Code);
    const fpStatus = preferred?.Status ?? null;
    const fpName = preferred?.Name ?? null;
    // Code 0 / OK = Windows driver bound. Code 28 = CM_PROB_FAILED_INSTALL.
    const windowsDriverOk =
      fpPresent && fpStatus === "OK" && (fpCode === null || fpCode === 0);
    const wbfOnly = Boolean(fpName && /\(WBF\)/i.test(fpName));
    const agentInstalled =
      Boolean(parsed.agentPath) || Boolean(parsed.authDeviceClient);
    const agentRunning =
      Boolean(parsed.agentProc) || Boolean(parsed.dpHostRunning);

    let notes: string;
    if (!fpPresent) {
      notes =
        "No DigitalPersona / U.are.U 4500 (VID_05BA&PID_000A) reported by Win32_PnPEntity on this Windows host.";
    } else if (fpCode === 28) {
      notes = `Reader present but Windows ConfigManagerErrorCode 28 (driver install failed). Status=${fpStatus ?? "unknown"}.`;
    } else if (!windowsDriverOk) {
      notes = `Reader present with Status=${fpStatus ?? "unknown"}, ConfigManagerErrorCode=${fpCode ?? "n/a"}.`;
    } else if (wbfOnly && !agentInstalled) {
      notes =
        "Windows driver OK (WBF). Install HID Authentication Device Client (or Workstation) so the browser WebSDK can reach the reader.";
    } else if (agentInstalled && !agentRunning) {
      notes = parsed.authDeviceClient
        ? "Windows driver OK. HID Authentication Device Client is installed but DpHost/DPAgent is not running."
        : "Windows driver OK. HID DigitalPersona client files found but the local agent process is not running.";
    } else if (!agentInstalled) {
      notes =
        "Windows driver OK. HID Authentication Device Client / Workstation was not found under Program Files.";
    } else {
      notes = parsed.authDeviceClient
        ? "Windows driver OK and HID Authentication Device Client (DpHost/DPAgent) signals look present; load @digitalpersona/websdk + @digitalpersona/fingerprint in the browser to capture."
        : "Windows driver OK and local DigitalPersona agent path/process signals look present; confirm WebSDK in the browser before claiming capture.";
    }

    return {
      platform: process.platform,
      probedAt,
      executionBoundary:
        "Node process is running on Windows. Probe reflects USB devices visible to this host only (not a remote Vercel runtime).",
      hostKind: "local-windows",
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
        status: fpStatus,
        name: fpName,
        instanceId: preferred?.Id ?? null,
        configManagerErrorCode: Number.isFinite(fpCode as number) ? (fpCode as number) : null,
        windowsDriverOk,
        driverInstalled: windowsDriverOk,
        wbfOnly,
        agentInstalled,
        agentRunning,
        webSdkPathPresent: agentInstalled,
        instanceCount: fpRows.length,
        notes,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Probe failed";
    return {
      platform: process.platform,
      probedAt,
      executionBoundary: "Windows probe failed to execute on this host.",
      hostKind: "probe-failed",
      qr: emptyQr(message),
      fingerprint: emptyFp(message),
    };
  }
}

import type { DigitalPersonaHostSignals } from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";
import type { WindowsDeviceProbeResult } from "@/lib/devices/windows-probe";

/**
 * Map a Windows probe (+ optional browser signals) into adapter host signals.
 *
 * IMPORTANT: WBF-only must NOT be mapped as "driver missing / Code 28".
 * Windows may report Status=OK for "U.are.U 4500 Fingerprint Reader (WBF)" while
 * DigitalPersona WebSDK enrollment still requires Lite Client / Workstation + WebSDK.
 */
export function signalsFromProbe(
  probe: WindowsDeviceProbeResult,
  clientSignals?: DigitalPersonaHostSignals,
): DigitalPersonaHostSignals {
  const fp = probe.fingerprint;
  return {
    readerPresent: clientSignals?.readerPresent ?? fp.present,
    windowsDriverOk: clientSignals?.windowsDriverOk ?? fp.windowsDriverOk,
    /** @deprecated — kept for older call sites; equals windowsDriverOk. */
    driverInstalled: clientSignals?.driverInstalled ?? fp.windowsDriverOk,
    wbfOnly: clientSignals?.wbfOnly ?? fp.wbfOnly,
    configManagerErrorCode:
      clientSignals?.configManagerErrorCode ?? fp.configManagerErrorCode,
    agentAvailable:
      clientSignals?.agentAvailable ?? (fp.agentInstalled && fp.agentRunning),
    agentInstalled: clientSignals?.agentInstalled ?? fp.agentInstalled,
    webSdkLoaded: clientSignals?.webSdkLoaded ?? false,
    readerModel: clientSignals?.readerModel ?? fp.name,
    executionBoundary: clientSignals?.executionBoundary ?? probe.executionBoundary,
    hostKind: clientSignals?.hostKind ?? probe.hostKind,
    lastError: clientSignals?.lastError ?? null,
    probeNotes: clientSignals?.probeNotes ?? fp.notes,
  };
}

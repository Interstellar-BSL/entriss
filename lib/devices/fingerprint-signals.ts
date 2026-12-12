import type { DigitalPersonaHostSignals } from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";
import type { WindowsDeviceProbeResult } from "@/lib/devices/windows-probe";

/** Map a Windows probe (+ optional browser signals) into adapter host signals. */
export function signalsFromProbe(
  probe: WindowsDeviceProbeResult,
  clientSignals?: DigitalPersonaHostSignals,
): DigitalPersonaHostSignals {
  const appDriverReady = probe.fingerprint.driverInstalled && !probe.fingerprint.wbfOnly;
  return {
    readerPresent: clientSignals?.readerPresent ?? probe.fingerprint.present,
    driverInstalled: clientSignals?.driverInstalled ?? appDriverReady,
    agentAvailable:
      clientSignals?.agentAvailable ??
      (probe.fingerprint.agentInstalled && probe.fingerprint.agentRunning),
    webSdkLoaded: clientSignals?.webSdkLoaded ?? false,
    readerModel: clientSignals?.readerModel ?? probe.fingerprint.name,
    lastError: clientSignals?.lastError ?? probe.fingerprint.notes,
  };
}

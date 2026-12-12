import type { IntegrationConnectionStatus } from "@prisma/client";

import { prisma } from "@/lib/db/client";
import {
  DEVICE_FP_CONNECTION_KEY,
  DEVICE_QR_CONNECTION_KEY,
  resolveFingerprintDeviceConfig,
  resolveQrDeviceConfig,
} from "@/lib/devices/config";
import {
  createFingerprintAdapter,
  isFingerprintProviderSupported,
  listFingerprintProviderIds,
} from "@/lib/devices/fingerprint/registry";
import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import { isQrProviderSupported, listQrProviderIds } from "@/lib/devices/qr/registry";
import type { DeviceRuntimeStatus } from "@/lib/devices/types";
import { probeWindowsDevices } from "@/lib/devices/windows-probe";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

function toConnectionStatus(health: DeviceRuntimeStatus["health"]): IntegrationConnectionStatus {
  if (health === "ready") {
    return "CONNECTED";
  }
  if (health === "degraded") {
    return "DEGRADED";
  }
  if (health === "disabled") {
    return "DISCONNECTED";
  }
  if (health === "error") {
    return "DISCONNECTED";
  }
  return "UNKNOWN";
}

async function loadOrgSettings(organizationId: string) {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  return org?.settings ?? {};
}

async function upsertDeviceConnection(
  organizationId: string,
  key: string,
  status: DeviceRuntimeStatus,
) {
  await prisma.integrationConnection.upsert({
    where: {
      organizationId_key: { organizationId, key },
    },
    create: {
      organizationId,
      key,
      status: toConnectionStatus(status.health),
      lastSuccessAt: status.lastSuccessAt ? new Date(status.lastSuccessAt) : null,
      lastError: status.lastError ?? (status.health === "ready" ? null : status.message),
    },
    update: {
      status: toConnectionStatus(status.health),
      lastSuccessAt: status.lastSuccessAt ? new Date(status.lastSuccessAt) : undefined,
      lastError: status.lastError ?? (status.health === "ready" ? null : status.message),
    },
  });
}

export async function getDeviceIntegrationStatus(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);

  const settings = await loadOrgSettings(ctx.organizationId);
  const qrConfig = resolveQrDeviceConfig(settings);
  const fpConfig = resolveFingerprintDeviceConfig(settings);
  const probe = await probeWindowsDevices();

  const qrSupported = isQrProviderSupported(qrConfig.provider);
  const fpSupported = isFingerprintProviderSupported(fpConfig.provider);

  const qrStatus: DeviceRuntimeStatus = {
    deviceType: "qr_scanner",
    provider: qrConfig.provider,
    model: qrConfig.model ?? (probe.qr.present ? probe.qr.name : null),
    connectionMethod: qrConfig.connectionMethod,
    enabled: qrConfig.enabled,
    availability: !qrConfig.enabled
      ? "unavailable"
      : !qrSupported
        ? "unsupported"
        : probe.qr.present
          ? "available"
          : qrConfig.provider === "browser-camera"
            ? "available"
            : process.platform === "win32"
              ? "disconnected"
              : "unavailable",
    health: !qrConfig.enabled
      ? "disabled"
      : !qrSupported
        ? "error"
        : probe.qr.present || qrConfig.provider === "browser-camera"
          ? "ready"
          : "unknown",
    message: !qrSupported
      ? `QR provider "${qrConfig.provider}" has no registered adapter`
      : qrConfig.provider === "keyboard-wedge"
        ? probe.qr.present
          ? probe.qr.notes
          : `${probe.executionBoundary} ${probe.qr.notes}`
        : "Browser camera adapter selected — device is the workstation webcam",
    lastSuccessAt: null,
    lastError: null,
    details: {
      windowsPresent: probe.qr.present,
      windowsStatus: probe.qr.status,
      windowsClass: probe.qr.className,
      instanceId: probe.qr.instanceId,
    },
  };

  let fpStatus: DeviceRuntimeStatus;
  if (!fpConfig.enabled) {
    fpStatus = {
      deviceType: "fingerprint_reader",
      provider: fpConfig.provider,
      model: fpConfig.model,
      connectionMethod: fpConfig.connectionMethod,
      enabled: false,
      availability: "unavailable",
      health: "disabled",
      message: "Fingerprint reader disabled in device configuration",
      lastSuccessAt: null,
      lastError: null,
    };
  } else if (!fpSupported) {
    fpStatus = {
      deviceType: "fingerprint_reader",
      provider: fpConfig.provider,
      model: fpConfig.model,
      connectionMethod: fpConfig.connectionMethod,
      enabled: true,
      availability: "unsupported",
      health: "error",
      message: `Fingerprint provider "${fpConfig.provider}" has no registered adapter. Do not expect capture until an adapter is implemented.`,
      lastSuccessAt: null,
      lastError: `Unsupported provider: ${fpConfig.provider}`,
    };
  } else {
    const adapter = createFingerprintAdapter(fpConfig.provider, signalsFromProbe(probe));
    await adapter.initialize();
    fpStatus = await adapter.getStatus();
    fpStatus.enabled = fpConfig.enabled;
    if (fpConfig.model) {
      fpStatus.model = fpConfig.model;
    }
  }

  await upsertDeviceConnection(ctx.organizationId, DEVICE_QR_CONNECTION_KEY, qrStatus);
  await upsertDeviceConnection(ctx.organizationId, DEVICE_FP_CONNECTION_KEY, fpStatus);

  return {
    organizationId: ctx.organizationId,
    probedAt: probe.probedAt,
    /** Always a live probe for this request — not a cached USB snapshot. */
    freshness: "live" as const,
    hostKind: probe.hostKind,
    executionBoundary: probe.executionBoundary,
    probe,
    qr: qrStatus,
    fingerprint: fpStatus,
    supported: {
      qrProviders: listQrProviderIds(),
      fingerprintProviders: listFingerprintProviderIds(),
    },
    replacement: {
      qr: "Compatible USB keyboard-wedge scanners reuse the keyboard-wedge adapter. Camera scanners reuse browser-camera. No visitor lifecycle changes required.",
      fingerprint:
        "A new reader needs an existing compatible adapter or a newly registered provider adapter. Templates are not assumed portable across vendors — re-enrollment is required when changing providers. Browser enrollment requires HID DigitalPersona Lite Client/Workstation + WebSDK on the kiosk PC — Vercel cannot access local USB.",
    },
  };
}

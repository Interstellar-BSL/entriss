import {
  createDigitalPersonaFingerprintAdapter,
  type DigitalPersonaHostSignals,
} from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";
import type { FingerprintAdapter } from "@/lib/devices/fingerprint/interface";

type FingerprintFactory = (signals?: DigitalPersonaHostSignals) => FingerprintAdapter;

const factories: Record<string, FingerprintFactory> = {
  "hid-digitalpersona": (signals) => createDigitalPersonaFingerprintAdapter(signals),
};

export function listFingerprintProviderIds(): string[] {
  return Object.keys(factories);
}

export function isFingerprintProviderSupported(providerId: string): boolean {
  return providerId in factories;
}

export function createFingerprintAdapter(
  providerId: string,
  signals?: DigitalPersonaHostSignals,
): FingerprintAdapter {
  const factory = factories[providerId];
  if (!factory) {
    throw new Error(
      `Unsupported fingerprint provider: ${providerId}. Implement and register a provider adapter before use.`,
    );
  }
  return factory(signals);
}

/** Register a future vendor adapter without touching visitor lifecycle services. */
export function registerFingerprintProvider(providerId: string, factory: FingerprintFactory) {
  factories[providerId] = factory;
}

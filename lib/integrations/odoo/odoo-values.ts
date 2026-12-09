import type { OdooLinkDto } from "./odoo-dto";

/** Rack Centre uses `false` for empty text. Links and dates use `null`. */
export function isOdooEmpty(value: unknown): boolean {
  return (
    value === false ||
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  );
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

export function readOdooId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  return null;
}

/** Text field. `false`, `null`, and blank strings are empty. Booleans are not text. */
export function readOdooText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Link object `{ id, name }`. `null` and `false` mean no link. */
export function readOdooLink(value: unknown): OdooLinkDto | null {
  if (isOdooEmpty(value)) {
    return null;
  }
  const record = asRecord(value);
  if (!record) {
    return null;
  }
  const id = readOdooId(record.id);
  if (!id) {
    return null;
  }
  return { id, name: readOdooText(record.name) };
}

export function readOdooBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

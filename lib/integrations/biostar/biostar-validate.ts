import type { BioStarCard, BioStarDevice, BioStarUser } from "./biostar-dto";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true" || value === "1") {
    return true;
  }
  if (value === "false" || value === "0") {
    return false;
  }
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** BioStar response.code "0" or "1003" commonly means success. */
export function readBioStarResponseCode(body: unknown): string | null {
  const root = asRecord(body);
  if (!root) {
    return null;
  }
  const response = asRecord(root.Response) ?? asRecord(root.response);
  if (!response) {
    return asString(root.code);
  }
  return asString(response.code);
}

export function isBioStarSuccessCode(code: string | null): boolean {
  return code === "0" || code === "1003" || code === null;
}

export function parseBioStarUser(raw: unknown): BioStarUser | null {
  const root = asRecord(raw);
  if (!root) {
    return null;
  }
  const user =
    asRecord(root.User) ??
    asRecord(root.user) ??
    (asString(root.user_id) ? root : null);
  if (!user) {
    return null;
  }
  const userId = asString(user.user_id) ?? asString(user.userId);
  if (!userId) {
    return null;
  }
  const fingerprintTemplateCount = asNumber(
    user.fingerprint_template_count ?? user.fingerprintTemplateCount,
  );
  return {
    userId,
    name: asString(user.name),
    loginId: asString(user.login_id) ?? asString(user.loginId),
    disabled: asBoolean(user.disabled),
    startDatetime: asString(user.start_datetime) ?? asString(user.startDatetime),
    expiryDatetime:
      asString(user.expiry_datetime) ?? asString(user.expiryDatetime),
    cards: parseBioStarCards(user.cards),
    fingerprintTemplateCount: fingerprintTemplateCount ?? 0,
  };
}

export function parseBioStarDevice(raw: unknown): BioStarDevice | null {
  const item = asRecord(raw);
  if (!item) {
    return null;
  }
  const id =
    asString(item.id) ??
    asString(item.device_id) ??
    asString(item.deviceId);
  if (!id) {
    return null;
  }
  return {
    id,
    name: asString(item.name),
    status: asNumber(item.status),
  };
}

export function parseBioStarDeviceCollection(payload: unknown): BioStarDevice[] {
  const root = asRecord(payload);
  if (!root) {
    return [];
  }
  const collection = asRecord(root.DeviceCollection) ?? root;
  const rows = collection.rows ?? collection.Device ?? collection.devices;
  if (!Array.isArray(rows)) {
    return [];
  }
  const devices: BioStarDevice[] = [];
  for (const row of rows) {
    const parsed = parseBioStarDevice(row);
    if (parsed) {
      devices.push(parsed);
    }
  }
  return devices;
}

export function parseFingerprintScanTemplate0(payload: unknown): string | null {
  const root = asRecord(payload);
  if (!root) {
    return null;
  }
  const scan =
    asRecord(root.FingerprintTemplate) ??
    asRecord(root.Template) ??
    asRecord(root.Fingerprint) ??
    root;
  const template0 =
    asString(scan.template0) ??
    asString(scan.template) ??
    asString(scan.Template0);
  if (!template0) {
    return null;
  }
  // Strip accidental "Base64:" prefix if a client echoed docs literally.
  return template0.replace(/^Base64:/i, "").trim() || null;
}

export function parseBioStarCard(payload: unknown): BioStarCard | null {
  const root = asRecord(payload);
  if (!root) {
    return null;
  }
  const card = asRecord(root.Card) ?? root;
  const id = asString(card.id);
  const cardId =
    asString(card.card_id) ??
    asString(card.cardId) ??
    asString(card.display_card_id);
  if (!cardId && !id) {
    return null;
  }
  return {
    id,
    cardId: cardId ?? id!,
    displayCardId: asString(card.display_card_id) ?? asString(card.displayCardId),
  };
}

export function parseBioStarCards(raw: unknown): BioStarCard[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const cards: BioStarCard[] = [];
  for (const row of raw) {
    const parsed = parseBioStarCard(row);
    if (parsed) {
      cards.push(parsed);
    }
  }
  return cards;
}

export function parseBioStarCardCollection(payload: unknown): BioStarCard[] {
  const root = asRecord(payload);
  if (!root) {
    return [];
  }
  const collection =
    asRecord(root.CardCollection) ??
    asRecord(root.CardList) ??
    root;
  const rows = collection.rows ?? collection.Card ?? collection.cards;
  if (Array.isArray(rows)) {
    return parseBioStarCards(rows);
  }
  if (rows && typeof rows === "object") {
    return parseBioStarCards([rows]);
  }
  return [];
}

export function parseBioStarUserCollection(raw: unknown): BioStarUser[] {
  const root = asRecord(raw);
  if (!root) {
    return [];
  }
  const collection =
    asRecord(root.UserCollection) ??
    asRecord(root.userCollection) ??
    root;
  const rows =
    (collection && (collection.rows as unknown)) ??
    (collection && (collection.User as unknown)) ??
    (root.User as unknown);
  if (Array.isArray(rows)) {
    return rows
      .map((row) => parseBioStarUser({ User: row }))
      .filter((user): user is BioStarUser => Boolean(user));
  }
  if (rows && typeof rows === "object") {
    const single = parseBioStarUser({ User: rows });
    return single ? [single] : [];
  }
  return [];
}

export function parseCreatedUserId(raw: unknown): string | null {
  const direct = parseBioStarUser(raw);
  if (direct?.userId) {
    return direct.userId;
  }
  const root = asRecord(raw);
  if (!root) {
    return null;
  }
  return asString(root.user_id);
}

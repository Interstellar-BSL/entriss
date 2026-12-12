export type StoredSnapshotVisitor = {
  name: string | null;
  email: string | null;
  checkInStatus: string | null;
};

/** Fields read back from `OdooAccessRequest.rawSnapshot`. */
export type StoredAccessRequestSnapshot = {
  purpose: string | null;
  description: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  /** True when the stored snapshot says the request was approved with no approver. */
  approvedAutomatically: boolean;
  areasAccessed: string[];
  visitors: StoredSnapshotVisitor[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readLinkName(value: unknown): string | null {
  return readText(asRecord(value)?.name);
}

function readAreas(record: Record<string, unknown>): string[] {
  const value = Array.isArray(record.areasAccessed) ? record.areasAccessed : record.areas_accessed;
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    const text = readText(entry);
    return text ? [text] : [];
  });
}

function readCheckInStatus(value: unknown): string | null {
  const status = readText(value)?.toLowerCase() ?? null;
  if (status === "checked_in" || status === "checked_out") {
    return status;
  }
  return null;
}

export function readStoredAccessRequestSnapshot(
  value: unknown,
): StoredAccessRequestSnapshot | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const visitors = Array.isArray(record.visitors)
    ? record.visitors.flatMap((entry) => {
        const visitor = asRecord(entry);
        if (!visitor) {
          return [];
        }
        return [
          {
            name: readText(visitor.name),
            email: readText(visitor.email),
            checkInStatus: readCheckInStatus(visitor.checkInStatus),
          },
        ];
      })
    : [];

  const approvedBy = readLinkName(record.approvedBy);
  const state = readText(record.state)?.toLowerCase() ?? null;

  return {
    purpose: readText(record.purposeOfAccess) ?? readText(record.description),
    description: readText(record.description),
    requestedBy: readLinkName(record.requestedBy),
    approvedBy,
    approvedAutomatically:
      approvedBy === null &&
      state === "approved" &&
      Object.prototype.hasOwnProperty.call(record, "approvedBy"),
    areasAccessed: readAreas(record),
    visitors,
  };
}

/**
 * Business purpose for a Rack Centre visit.
 * Reads the stored Odoo request only. The projected Visit.purpose
 * (`company · reference`) is not a purpose.
 */
export function readRackCentreVisitPurpose(value: unknown): string {
  const record = asRecord(value);
  if (!record) {
    return "Purpose not specified";
  }
  return (
    readText(record.purposeOfAccess) ??
    readText(record.purpose_of_access) ??
    readText(record.reasonForVisit) ??
    readText(record.reason_for_visit) ??
    readText(record.description) ??
    "Purpose not specified"
  );
}

function sameEmail(left: string | null, right: string | null) {
  if (!left || !right) {
    return false;
  }
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function sameName(left: string | null, right: string) {
  if (!left) {
    return false;
  }
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * Pairs each stored visitor with the check-in value from the snapshot.
 * `known` is false when this person is not in the snapshot.
 * A known null status means the visitor had not arrived.
 */
export function matchVisitorCheckIns<T extends { name: string; email: string | null }>(
  people: readonly T[],
  snapshot: StoredAccessRequestSnapshot | null,
): Array<T & { checkInStatus: string | null; checkInKnown: boolean }> {
  const used = new Set<number>();
  const visitors = snapshot?.visitors ?? [];

  return people.map((person) => {
    const byEmail = visitors.findIndex(
      (visitor, index) =>
        !used.has(index) && sameEmail(visitor.email, person.email),
    );
    const byName =
      byEmail >= 0
        ? byEmail
        : visitors.findIndex(
            (visitor, index) =>
              !used.has(index) && sameName(visitor.name, person.name),
          );
    if (byName < 0) {
      return { ...person, checkInStatus: null, checkInKnown: false };
    }
    used.add(byName);
    return {
      ...person,
      checkInStatus: visitors[byName].checkInStatus,
      checkInKnown: true,
    };
  });
}

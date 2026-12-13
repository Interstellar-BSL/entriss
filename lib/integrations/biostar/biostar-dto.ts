export type BioStarSession = {
  sessionId: string;
  obtainedAt: number;
};

export type BioStarAccessStatus =
  | "user_synced"
  | "card_assigned"
  | "access_active"
  | "revocation_pending"
  | "revoked";

export type BioStarCard = {
  id: string | null;
  cardId: string;
  displayCardId: string | null;
};

export type BioStarUser = {
  userId: string;
  name: string | null;
  loginId: string | null;
  disabled: boolean | null;
  startDatetime: string | null;
  expiryDatetime: string | null;
  cards: BioStarCard[];
  /** BioStar fingerprint_template_count — never includes template bytes. */
  fingerprintTemplateCount: number;
};

export type BioStarDevice = {
  id: string;
  name: string | null;
  status: number | null;
};

export type BioStarFingerprintScan = {
  /** Presence only in Entriss logs — bytes stay in-process for the enroll call. */
  template0Base64: string;
  quality: number | null;
};

export type BioStarCreateUserInput = {
  userId: string;
  loginId: string;
  name: string;
  startDatetime: string;
  expiryDatetime: string;
  userGroupId: number;
  disabled?: boolean;
};

export type BioStarCardAssignment = {
  /** Raw Entriss AccessCard.cardNumber — never invented. */
  cardNumber: string;
  /** BioStar card_type id: 0=CSN (default for lab). */
  cardTypeId?: string;
};

export type BioStarUpdateUserInput = {
  name?: string;
  startDatetime?: string;
  expiryDatetime?: string;
  disabled?: boolean;
  userGroupId?: number;
  /**
   * When set, replaces User.cards with enrolled BioStar card DB ids.
   * Empty array clears assigned credentials (checkout revoke).
   */
  cardIds?: string[] | null;
};

export type BioStarVisitorMapInput = {
  visitorId: string;
  firstName: string;
  lastName: string;
  windowStart: Date | null;
  windowEnd: Date | null;
  scheduledAt: Date | null;
  userGroupId: number;
};

export type BioStarLinkRecord = {
  visitorId: string;
  biostarUserId: string;
  loginId: string;
  lastVisitId: string | null;
  lastSyncedAt: string;
  lastError?: string | null;
  accessStatus?: BioStarAccessStatus;
  entrissAccessCardId?: string | null;
  cardNumber?: string | null;
  cardAssignedAt?: string | null;
  revokedAt?: string | null;
  /** ISO start of the access window last written to BioStar. */
  lastSyncedWindowStart?: string | null;
  /** ISO end of the access window last written to BioStar. */
  lastSyncedWindowEnd?: string | null;
  /** Visitor display name last written to BioStar. */
  lastSyncedName?: string | null;
};

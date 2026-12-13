export const PRECHECK_STEPS = [
  { id: "registration", title: "Registration", hint: "Confirm the request and email on this invitation." },
  { id: "details", title: "Visitor Details", hint: "Phone, take a photo, and devices you are bringing." },
  { id: "identity", title: "Identity Verification", hint: "Prembly checks the identity number. The number is not stored." },
  { id: "safety", title: "Safety & Compliance", hint: "Complete the site safety induction." },
  { id: "review", title: "Review & Submit", hint: "Check the details before submitting." },
] as const;

export interface PreCheckInDocumentDraft {
  label: string;
  imageUrl: string;
}

export interface PreCheckInDraft {
  step: number;
  reference: string;
  email: string;
  visitorName: string;
  company: string;
  phone: string;
  designation: string;
  photoName: string;
  /** Persisted image data URL used for kiosk photo requirements. */
  photoDataUrl: string;
  /** Optional identification documents captured during pre-check-in. */
  documents: PreCheckInDocumentDraft[];
  devices: string;
  identityConfirmed: boolean;
  policiesAcknowledged: boolean;
  safetyAcknowledged: boolean;
  submitted: boolean;
}

export function emptyDraft(reference = ""): PreCheckInDraft {
  return {
    step: 0,
    reference,
    email: "",
    visitorName: "",
    company: "",
    phone: "",
    designation: "",
    photoName: "",
    photoDataUrl: "",
    documents: [],
    devices: "",
    identityConfirmed: false,
    policiesAcknowledged: false,
    safetyAcknowledged: false,
    submitted: false,
  };
}

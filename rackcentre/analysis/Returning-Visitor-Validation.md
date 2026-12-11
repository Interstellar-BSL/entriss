# Returning visitor validation

Date: 11 December 2026

A returning visitor confirms the stored profile, keeps a verified identity and a current induction, and reaches a visit QR without repeating those steps.

## What was exercised

Samuel Adebanji on REQ0000058014, in the Rack Centre workspace. The stored identity was already Verified with Prembly, last checked 11 December 2026. The site induction was already completed and valid until 11 December 2027. A new pre-check-in was opened for that same visitor. The earlier invitation was left in place.

## Visitor experience

The pre-check-in page showed:

- Returning Visitor
- Existing profile found
- HSE valid until 11 Dec 2027

The stored profile was filled in: name, email, phone, company, and designation (Visitor). Identity showed last verified 11 Dec 2026, provider Prembly, status Verified. No identity number was requested and Prembly was not called.

Confirming the request and the details moved straight to review. The identity step and the induction step were not shown. Review listed the same profile, identity Verified, and HSE completed until 11 December 2027. Submit issued a QR. The page showed the code and “Pre-check-in submitted”.

## Audit

Recorded on that pre-check-in when the visitor confirmed the invitation:

- RETURNING_VISITOR_RECOGNISED
- HSE_REUSED
- IDENTITY_REUSED

IDENTITY_REVERIFICATION_REQUIRED was not written for this visit because the stored result was Verified. A Failed or Manual review result still stops reuse and asks for a new check. That rule is covered by the returning-visitor tests.

## Reporting

Reports & analytics, signed in to Rack Centre, shows the split above the report library:

- New visitors: 2,226
- Returning visitors: 3

A visitor is returning when they already have a completed pre-check-in, a previous check-in, a verified identity, or an induction that is still inside its one-year window. Everyone else on an access request is counted as new.

## Remaining notes

An expired induction still requires a new completion, and the induction text is shown again. A failed or manual-review identity still requires a new Prembly check before a QR can be issued. The existing Next.js hydration notice was visible on the pre-check-in page and did not block confirmation or QR issuance.

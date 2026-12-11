# POC acceptance test

Visitor: Samuel Adebanji  
Request: REQ0000058014  
Window end: 12 December 2026, 07:00 UTC  
Workspace: Entriss Demo  
Date: 11 December 2026

Identity verification is required before a visit QR. HSE is required before check-in. Odoo outbound mode is LIVE.

The owner account rejected sign-in, so Batch Registration, Reception, the kiosk, and Reports could not be clicked. Samuel was added through the same batch-registration operation that screen uses, and the public pre-check-in link was then opened in a phone-sized browser.

No identity number was entered. Prembly was not called.

## Checklist

| Step | Result | Evidence |
|---|---|---|
| 1. Access request exists | PASS | REQ0000058014 was already approved and still inside its access window. Samuel Adebanji is now a visitor on that request. The visit status is APPROVED. |
| 2. Invitation generated | PASS | A pre-check-in invitation was issued. It expires when the request window ends. Reopening the link resumed the wizard. |
| 3. Invitation email sent | FAIL | Issuing the invitation returns a link to the operator. It does not create an email. Samuel has no email delivery record. |
| 4. Email received on a real mailbox | BLOCKED | No invitation email was sent, and this session has no mailbox that can confirm receipt. Other email types have been sent before, including visitor-approved mail, but not this pre-check-in link. |
| 5. Link opened on a mobile phone | PASS | The link opened at 390×844. Step 1 showed the request reference. Step 2 showed Samuel Adebanji. This was a phone-sized browser, not a physical handset. |
| 6. Pre-check-in completed | FAIL | Registration and visitor details were saved. The wizard is still in progress at the identity step, 60 percent, and has no completion time. |
| 7. Prembly verification completed | BLOCKED | The identity step shows Not started, with no provider, reference, or date. There is no identity row. The configured Prembly key is a live secret, so completing this step requires the visitor to enter their own number. That number was not submitted. |
| 8. HSE completed | BLOCKED | The identity step stops the wizard with “Identity verification is required before a visit QR can be issued.” HSE was not reached. Samuel has no HSE completion. |
| 9. QR issued | FAIL | The same message was shown on the identity step. The pre-check-in record and the visit both have no QR. |
| 10. QR reopened later | BLOCKED | There is no QR to reopen. Reloading the invitation returned to Identity Verification, still Not started, with no QR image. |
| 11. QR available from visitor history | BLOCKED | No QR was issued. The visitor profile could not be opened because sign-in failed. |
| 12. Kiosk check-in | BLOCKED | The visit is still APPROVED and has no QR. The kiosk requires a signed-in operator, and sign-in failed. |
| 13. Reception processing | BLOCKED | Samuel has not arrived. Reception requires the same signed-in operator. |
| 14. Check-out | BLOCKED | The visit has no check-in and no check-out time. Check-out is also hidden in the Rack Centre menu. |
| 15. Audit verification | FAIL | A VISITOR_ADDED audit row exists for this visitor. There is no audit row for identity, HSE, arrival, or departure, because those steps did not happen. The Audit Log item is not shown in the menu. |
| 16. Reporting verification | BLOCKED | Reports & Analytics exists, but it requires a signed-in operator. This journey could not be confirmed on that screen. |

## Remaining demonstration blockers

1. The pre-check-in invitation is a link on the operator screen. It is not emailed, so a visitor cannot receive it in a real mailbox.
2. Prembly is configured with a live secret key, and identity verification is required. A demonstration cannot reach HSE or a QR until the visitor enters their own number and Prembly returns Verified. This test did not submit a number.
3. The owner sign-in was rejected, so the operator screens for batch registration, reception, kiosk check-in, and reports could not be shown.
4. The link was proven in a phone-sized browser only. It has not been opened on a physical phone.
5. Odoo outbound is LIVE. Adding Samuel recorded VISITOR_ADDED as FAILED, because the Rack Centre Odoo API has no write endpoint. A demonstration cannot show the new visitor appearing in Odoo.
6. There is no Audit Log screen in the Rack Centre menu. The audit row exists in the database only.
7. Check-out is not a menu item. It is only available inside the kiosk after a check-in, which this visit has not reached.
8. HSE is required at check-in. Even after a verified identity and a QR, check-in stays closed until the HSE step is completed.

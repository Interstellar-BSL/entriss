# Hardening sprint validation

Date: 11 December 2026  
Workspace: Entriss Demo

## Authentication

The owner sign-in failure is reproducible with the seed password. That password does not match the stored hash. The account itself is active, the organization is approved, and the membership is the Owner role.

The same account signed in successfully on 11 December 2026 at 04:29 UTC. During this check, a wrong password was submitted on the sign-in form and the page stayed on sign-in with “Invalid email or password. Please try again.” A correct password was not reset.

`RACK_CENTRE_POC` does not take part in sign-in. Auth routes stay public. After sign-in, the flag only switches the workspace shell. A platform administrator with no active membership is sent to the admin portal. The owner has an active membership, so the session stays in Entriss Demo.

The session is a JWT that lasts eight hours. A page the role cannot open returns to the overview. It no longer redirects through `/dashboard` in a loop.

Entriss Demo now has Owner, Organization Administrator, Admin, Receptionist, Security, Host, and Viewer, and each role’s permissions match the catalog. Only the owner account exists in this workspace. The other roles can be assigned, and they were not given new passwords.

| Role | Sign-in on Entriss Demo | What that role can open |
|---|---|---|
| Owner | Works with the current password. The seed password is rejected. | Overview, access requests, batch registration, reception, kiosk, reports |
| Admin | No account in this workspace. The role is provisioned. | Access requests, batch registration, reception, kiosk, reports |
| Receptionist | No account in this workspace. The role is provisioned. | Reception, kiosk, visitors, reports. Not access requests. |
| Security | No account in this workspace. The role is provisioned. | Reception and kiosk. Not access requests. |
| Host | No account in this workspace. The role is provisioned. | Overview, visitors, visits, reports. Not reception or kiosk. |
| Viewer | No account in this workspace. The role is provisioned. | Overview, visitors, visits, reports. Not reception or kiosk. |

Reception and the kiosk now require check-in permission, so Host and Viewer are not shown those operator screens.

The dev server also logged a database authentication timeout while pages were loading. That can make a signed-in session fail to open a screen until the database answers again. It is separate from the password check.

## Dashboard

The Command Centre is now the operational view:

- KPI row: Active Requests, Visitors Onsite, Pending Pre-Check-In, Pending Check-Out
- Active requests: the five ending soonest, with reference, visitor count, access window, and status
- Activity: check-ins, check-outs, invitation sent or resent, and visitors added to a request
- Quick actions: Access Requests, Batch Registration, Reception, Reports

Removed from this screen: the visitor chart, integration examples, the invitation resend table, outbound retry, and the sync-mode controls. Invitation resend remains on the access request. Sync history, abandoned runs, outbound mode, and retry are on the Access Requests page.

The signed-in browser in this session was on Reception while the change was made. This check opened the sign-in page in a browser without that session, so the new Command Centre was not clicked through while signed in.

## Odoo status

The import history is two abandoned runs and one failed run. None is marked succeeded. Approved requests are still in the workspace, so the Command Centre card uses those records: last successful sync, requests imported, and last import time. An abandoned run is not the headline. Abandoned and failed runs are listed under Sync history on Access Requests.

## Remaining blockers

1. The owner’s current password is not the seed password. Sign-in works with the current password. It was not changed.
2. Admin, Receptionist, Security, Host, and Viewer have no user on Entriss Demo, so those sign-ins were not exercised here.
3. A database timeout can still interrupt a signed-in page.
4. Odoo has no succeeded sync run on record. The card reflects the imported requests. A new import is still required before a run itself can show as completed.
5. The invitation link in email uses this machine’s app address. A phone opens it when it can reach that address.
6. Prembly remains a live key, and identity verification is still required before a visit QR.

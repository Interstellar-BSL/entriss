# Rack Centre environment setup

Date: 11 December 2026

The demonstration workspace is now a separate organization. Entriss Demo was not renamed, deleted, or edited. It still holds its own copy of the imported requests.

## Organization

- Name: Rack Centre
- Slug: `rack-centre`
- Status: approved
- Kind: production-like POC environment
- `RACK_CENTRE_POC` is on for this organization. No switch has to be flipped before a demonstration.
- Landing page: Command Centre
- Shell, navigation, and logo: Rack Centre

## Users

All five accounts are active members of Rack Centre only.

| Account | Role | Why this role |
|---|---|---|
| admin@rackcentre.local | Owner | Full workspace, including settings |
| reception@rackcentre.local | Receptionist | Reception and self check-in |
| security@rackcentre.local | Security | Check-in and check-out at the desk |
| commandcentre@rackcentre.local | Admin | Command Centre, access requests, and reports. There is no separate Command Centre role. |
| hse@rackcentre.local | Viewer | HSE register, visitors, and the overview. There is no separate HSE role. This account cannot open the reception desk. |

The shared demonstration password was set when the accounts were created. It is not written here, and it is not the Entriss Demo owner password. Later runs of the setup script do not change a password that is already stored.

## Data copied

Copied from Entriss Demo into Rack Centre. The source rows were left in place.

| Record | Count in Rack Centre |
|---|---|
| Access requests | 1880 |
| Request visitors | 3540 |
| Visits | 3540 |
| Pre-check-ins | 6 |
| Identity verification records | 2 |
| HSE completions | 2 |
| Batch registration records | 2 |
| Outbound sync events | 2 |
| Invitation delivery logs | 1 |

Entriss Demo still has 1880 access requests.

Branches used by those requests were copied. Visit hosts on the copies point at the Rack Centre owner. The host name stored on each request was kept.

Invitation links and QR secrets are unique, so the original links and QR codes stay with Entriss Demo. Completed pre-check-ins on Rack Centre received a new QR when identity verification already allowed it: 2 issued, 1 left without a QR because identity verification is still required. In-progress pre-check-ins kept their draft and status. Their previous email links do not open the Rack Centre copies.

Sync-run history was not copied. Access Requests on Rack Centre therefore shows the imported requests, and sync history starts empty.

## Validation

Signed in through the application for each account. Each session opened Rack Centre, not Entriss Demo, and the home page returned successfully.

| Check | Result |
|---|---|
| Owner sign-in | Pass. Role Owner. |
| Reception sign-in | Pass. Role Receptionist. |
| Security sign-in | Pass. Role Security. |
| Command Centre sign-in | Pass. Role Admin. |
| HSE sign-in | Pass. Role Viewer. |
| Dashboard | Pass. Command Centre, Rack Centre logo, crumb “Rack Centre / Command Centre”. The signed-in page did not contain the word Entriss. |
| Access requests | Pass. Request list loaded, including REQ0000058014 on the Command Centre and the request register. |
| Pre-check-in | Pass for the public page. Title is Rack Centre — Pre-check-in. An unknown link shows “This pre-check-in link is not valid.” |
| Invitation email | Not re-sent. One historical delivery record was copied. Sending a new invitation replaces the active pre-check-in, so the copied drafts were left as they are. |
| QR issuance | Pass for 2 completed pre-check-ins whose identity check already allowed a QR. |
| Kiosk | Pass. Self-service check-in opened. |
| Reception | Pass. Reception dashboard opened, including arrivals and departures. |
| Check-out | The reception desk includes departures. A live check-out was not submitted, so visitors who are on site stay on site for the demonstration. |

## Remaining demo blockers

1. The shared sign-in page still says Entriss. After sign-in, the Rack Centre workspace does not.
2. Email links that were already sent open the Entriss Demo pre-check-in, because those secrets were not moved. A new invitation has to be sent from Rack Centre when a visitor should use this workspace.
3. One completed pre-check-in still has no QR because identity verification is required and that visitor is not verified.
4. Sync history on Rack Centre is empty until the next import. The requests themselves are already there. Do not run a new import unless a fresh Odoo pull is intended.
5. Check-out is available from reception. It was not executed against a visitor.
6. HSE and Command Centre use Viewer and Admin. The product does not have roles with those exact names.

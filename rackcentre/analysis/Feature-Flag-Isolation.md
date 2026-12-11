# Feature flag isolation

Date: 11 December 2026

Rack Centre POC is the Rack Centre organization. It is no longer a feature flag that another organization can see, turn on, or read.

## What decides the experience

The staff shell, Command Centre, access requests, HSE, identity, pre-check-in, and outbound Odoo follow the organization slug `rack-centre`. A `RACK_CENTRE_POC` row in feature flags does not turn the experience on.

## Feature flag management

The settings list now has only the customer toggles: SMS notifications, photo capture, pre-registration, and visitor blacklist. Rack Centre POC is not in that list for any organization, including Rack Centre.

`GET` and `PUT` `/api/v1/settings/feature-flags/RACK_CENTRE_POC` answer `FEATURE_FLAG_UNKNOWN` (HTTP 404). The request does not read or write the stored row. New organizations are not given that flag when their settings are created.

## Settings

Organization settings for every organization other than Rack Centre omit the Rack Centre fields: HSE required, identity verification required, outbound mode, arrival grace, and the fallback branch and host. Sending those fields on an update is rejected with `RACK_CENTRE_DISABLED`. Access requests, HSE, outbound Odoo, and the new-versus-returning report use the same organization check.

Inside Rack Centre, HSE settings and identity verification remain on System settings. The feature-flag page there does not offer a Rack Centre POC switch.

## Checked

Active organizations were read through the same settings and access checks the API uses.

| Organization | Experience | Flag query | Rack Centre settings update | Access requests |
| --- | --- | --- | --- | --- |
| rack-centre | On | Unknown flag | Not sent | Allowed |
| demo (Entriss Demo) | Off | Unknown flag | Rejected | Rejected |
| default | Off | Unknown flag | Rejected | Rejected |
| interstellar-business-solutions-limited | Off | Unknown flag | Rejected | Rejected |
| myinspire-cc | Off | Unknown flag | Rejected | Rejected |
| pershing-hills-elementary-school | Off | Unknown flag | Rejected | Rejected |

Entriss Demo’s organization settings response did not include HSE, identity, outbound mode, fallback branch, fallback host, or `RACK_CENTRE_POC`. While its stored flag was temporarily set to true, the experience stayed off and the generic flag helper stayed off. The stored value was put back to false.

Signed in as the Rack Centre owner, System settings → Feature flags shows the four customer toggles and does not show Rack Centre POC. The page title remains Rack Centre — Visitor Self Check-In, and HSE settings and Identity verification are still in that workspace’s settings list.

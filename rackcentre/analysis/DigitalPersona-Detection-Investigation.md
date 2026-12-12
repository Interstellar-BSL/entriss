# DigitalPersona Detection Investigation

**Date:** 12 Dec 2026  
**Device (Device Manager):** U.are.U 4500 Fingerprint Reader (WBF) — “This device is working properly.”  
**App message (before fix):** “DigitalPersona reader present but Windows reports no driver (ConfigManagerErrorCode 28).”

---

## 1. Root cause

The Windows driver **was** installed and healthy. The application mislabeled that state as Code 28.

### Exact bug

1. `probeWindowsDevices()` correctly saw Status=`OK`, ConfigManagerErrorCode=`0`, name containing `(WBF)`.
2. It set `driverInstalled: true` and `wbfOnly: true`.
3. `signalsFromProbe()` then did:

   `appDriverReady = driverInstalled && !wbfOnly` → **false**

4. The DigitalPersona adapter treated `driverInstalled === false` as **always** ConfigManagerErrorCode 28 — even when the real code was 0 and Device Manager showed working.

So WBF “working properly” was conflated with “no driver / Code 28.”

Live host check on this laptop (after investigation):

| Field | Value |
|-------|--------|
| Name | U.are.Ur 4500 Fingerprint Reader (WBF) |
| Status | OK |
| ConfigManagerErrorCode | **0** |
| Class | Biometric |

---

## 2. Actual device-status source

| Layer | Role |
|-------|------|
| `probeWindowsDevices()` | Runs **inside the Node process** via PowerShell `Win32_PnPEntity` |
| `GET /api/v1/devices/status` | Calls probe + adapter on **each request** (live; IntegrationConnection upsert is a side log, not the USB cache) |
| Visitor profile / reception / visit detail | Also call `probeWindowsDevices()` on the API host |
| Browser | Cannot open USB; needs local HID agent + WebSDK |

### Local vs Vercel

- **`npm run dev` on the kiosk Windows laptop:** probe sees that laptop’s USB devices.
- **Deployed on Vercel (Linux):** probe returns `hostKind: non-windows` — **no USB**. It must not report Code 28 for that case.
- Remote API never sees kiosk USB. Do not expect Vercel to detect the reader.

---

## 3. Fixes implemented

| Change | Effect |
|--------|--------|
| Split `windowsDriverOk` vs `wbfOnly` vs agent/SDK | Driver OK ≠ enrollment ready |
| Stop mapping WBF-only to `driverInstalled: false` | Removes false Code 28 |
| Adapter messages by readiness tier | See UI distinctions below |
| Prefer healthy PnP instance if Code 28 ghost siblings exist | `pickPreferredFingerprintInstance` |
| Status API returns `probedAt`, `freshness: "live"`, `hostKind`, `executionBoundary` | Clear source of truth |
| Kiosk fingerprint callout labels | Driver missing vs SDK unavailable vs reader unavailable |

### UI distinctions

1. **Reader not detected** — disconnected / not present  
2. **Driver missing** — real Code 28 or non-OK PnP  
3. **Driver installed, SDK unavailable** — WBF OK, no Lite Client/WebSDK path  
4. **Local HID client unavailable** — files present but agent not running, or missing  
5. **Reader ready for enrollment** — driver + agent + WebSDK signals all true (capture still requires wired WebSDK channel)  
6. **Enrollment failed** — capture/enroll refused without fabricating success  

---

## 4. Remaining HID dependencies

Browser-based enrollment **requires a local Windows client**:

1. Windows driver bound (WBF is OK for Windows Hello; app capture still needs HID stack).  
2. **HID DigitalPersona Workstation or Lite Client** (local agent).  
3. **DigitalPersona WebSDK** loaded in the kiosk/reception page (`window.WebSdk`).  
4. Optional `@digitalpersona/devices` talking to the agent.  
5. Matching engine / Auth Server for template verify.

Supported integration approach: **local agent + WebSDK on the kiosk PC**, API only stores opaque enrollment references — never raw images. Vercel must not attempt USB access.

---

## 5. Next steps for real fingerprint enrollment

1. Confirm Device Manager remains OK (already true).  
2. Install/start HID DigitalPersona Lite Client or Workstation on the kiosk.  
3. Load WebSDK on the kiosk origin and wire capture in the adapter (still honestly refused until confirmed).  
4. Run `GET /api/v1/devices/status` **from the kiosk host** and expect readiness `driver_ok_sdk_unavailable` or `agent_unavailable` until the agent/WebSDK are up — **not** Code 28.  
5. Only then attempt real enrollment; never mark enrolled on “device connected” alone.

---

## 6. Tests

- `lib/devices/fingerprint/adapters/digitalpersona.adapter.test.ts` — Code 28 vs WBF vs non-windows  
- `lib/devices/fingerprint-signals.test.ts` — WBF not mapped as missing driver  
- `lib/devices/windows-probe.test.ts` — prefer healthy instance  
- `lib/devices/devices.test.ts` — regression  
- `npm run typecheck`

---

## 7. Goal check

Device Manager “working properly” (WBF) is now reported as **driver installed / SDK or local client unavailable**, not ConfigManagerErrorCode 28. Enrollment readiness still requires the HID local runtime and is never simulated.

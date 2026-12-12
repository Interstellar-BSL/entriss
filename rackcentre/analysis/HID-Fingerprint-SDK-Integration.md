# HID Fingerprint SDK Integration

**Date:** 12 Dec 2026  
**Host:** Windows 11 kiosk laptop (localhost Next.js)  
**Hardware:** HID DigitalPersona / U.are.U 4500 (WBF driver OK)  
**Client:** HID Authentication Device Client 5.2.0 (DpHost running, DPAgent running)

---

## 1. Packages installed

| Package | Version | Role |
|---------|---------|------|
| `@digitalpersona/fingerprint` | 1.0.0 | Official browser Fingerprint.WebApi (IIFE) |
| `@digitalpersona/websdk` | 1.1.0 | Browser ↔ local agent channel (IIFE) |
| `@digitalpersona/devices` | 0.2.6 | Older devices API (available; lab uses fingerprint + websdk) |

Scripts are copied to `public/vendor/hid/` for `<script>` loading (HID requires IIFE globals — do **not** bundle WebSdk into Node).

Compatibility with **HID Authentication Device Client 5.2.0**: official fingerprint package docs list ADC (formerly Lite Client) as a supported local client. This host has:

- Service `DpHost` — HID Authentication Device Service — **Running**
- Process `DPAgent` — **Running**
- Install path `C:\Program Files\HID Global\Authentication Device Client\` including `WebSdk.Host.dll` and `DPWbfDevice.dll` (WBF path supported by the client)

---

## 2. SDK initialization result

| Step | Result |
|------|--------|
| Install npm packages | Success |
| Serve `/vendor/hid/websdk.client.ui.min.js` | Success (copied to public) |
| Serve `/vendor/hid/fingerprint.sdk.min.js` | Success |
| Browser init (`Fingerprint.WebApi`) | Implemented in `HidFingerprintBrowserClient.initialize()` — runs only in browser |

UI: **Integrations → HID fingerprint lab** (`HidFingerprintLab`).

---

## 3. Reader discovery result

| Layer | Result |
|-------|--------|
| Windows PnP | Reader present, Status OK, Code 0, WBF |
| ADC agent probe | Auth Device Client path + DpHost/DPAgent detected |
| Browser `enumerateDevices()` | Available via lab **Discover readers** (requires open browser on this PC) |

Server-side Node still cannot open USB; discovery that proves the WebSDK channel must be run in the browser lab.

---

## 4. Capture result

| Rule | Implementation |
|------|----------------|
| Consent required | Checkbox + `consentConfirmed` gate |
| Format | `SampleFormat.Intermediate` (not PNG image storage) |
| Persistence | Sample string discarded after measuring length; **not** stored, **not** POSTed |
| Enrollment | **Not** marked successful on capture — matching/template API not configured |
| Cancel / timeout / disconnect / agent failure | Mapped to explicit outcome codes |

**Physical capture** (finger on glass) must be executed in the lab UI by an operator. This document does **not** claim a successful live sample without that on-device step.

---

## 5. Remaining enrollment requirements

1. Live browser discovery + capture confirmation on the kiosk PC (lab).  
2. HID / DigitalPersona **matching or enrollment service** (Auth Server / `@digitalpersona/enrollment` + authentication APIs, or approved engine).  
3. Persist only **opaque enrollment references** after server-side match — never raw samples.  
4. Wire Rack Centre visitor enrollment UI to that matching path (currently refused by design).  
5. Licensing: confirm ADC + any Auth Server licenses with HID for production Rack Centre use.

---

## 6. Compatibility / licensing blockers

| Topic | Status |
|-------|--------|
| WBF vs capture | WBF OK for Windows; ADC includes `DPWbfDevice.dll` — browser capture still needs ADC + WebSDK, not Windows Hello APIs |
| Vercel | Cannot access local USB or ADC — capture stays on kiosk browser |
| BioStar | Not in scope; not claimed |
| Matching engine | **Blocker for enrollment** — capture alone is insufficient |
| Secrets / samples on server | Forbidden by design |

---

## 7. Code map

| Piece | Path |
|-------|------|
| Browser client | `lib/devices/fingerprint/browser/hid-fingerprint-client.ts` |
| Lab UI | `components/rack-centre/integrations/hid-fingerprint-lab.tsx` |
| Integrations page | `app/(app)/integrations/page.tsx` |
| Windows probe (ADC/DpHost) | `lib/devices/windows-probe.ts` |
| Adapter (honest refusals) | `lib/devices/fingerprint/adapters/digitalpersona.adapter.ts` |
| Vendor scripts | `public/vendor/hid/*` |

---

## 8. How to test on the kiosk

1. Ensure DpHost / DPAgent running and DP4500 connected.  
2. Open Rack Centre **Integrations** on **this** Windows machine (`npm run dev`).  
3. **Load HID SDK** → **Discover readers** → confirm device list.  
4. Tick consent → **Capture test sample** → place finger.  
5. Expect capture OK with discarded payload length; enrollment still not stored.

---

## Goal check

Browser-to-DigitalPersona 4500 communication is established through HID Authentication Device Client + official `@digitalpersona/websdk` / `@digitalpersona/fingerprint`. Enrollment remains blocked until a supported matching/template interface is added — by design.

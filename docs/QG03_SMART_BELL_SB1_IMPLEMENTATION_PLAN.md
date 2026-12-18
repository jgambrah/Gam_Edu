# GAM EDU — QG-03 Smart School Bell Phase SB-1 Bounded Implementation Plan

**Status:** Bounded Implementation Plan (Ready for Owner Authorisation — Not Yet Implemented)  
**Baseline Verified:** `origin/fixed-version` (`6ab238cc5a32894f69e099e50466ffad1258bf71`)  
**Scope Restriction:** Phase SB-1 covers web dashboard UI, validation, permission alignment, and existing Windows controller v1.1.0 runtime verification **only**. Phase SB-2 (Android controller, physical electric siren relay integration, and custom prerecorded audio uploads) is explicitly out of scope.

---

## 1. Existing Verified Foundation (No Duplication)

Already implemented and verified in source:
- Windows Controller ZIP v1.1.0 (`public/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip`) + in-app download.
- Node.js 18+ LTS check, `setup.bat` guided install, `install-windows-startup.ps1` (`AtLogOn` Scheduled Task + Startup Folder fallback), Desktop shortcut (`GAM EDU Smart Bell Controls.lnk`), single-instance guard on `127.0.0.1:47821`.
- Secure pairing (`pairing-config.json`, SHA-256 token hash), Primary device management, 14-day offline lease, emergency stop & manual controls, revocation (`401 DEVICE_REVOKED`), and reboot recovery without missed-bell replay.
- `engine.ts` and `controller.mjs` already evaluate `daysOfWeek` and per-entry `volume`.

---

## 2. Bounded SB-1 Work Packages

| Item | Target File(s) | Exact Change | Verification & Regression Test |
|---|---|---|---|
| **SB1-1: Weekday Schedule Selection** | `src/app/dashboard/admin/smart-bell/page.tsx` | Wire existing `DAY_LABELS` into compact Mon–Sun toggle buttons for `selectedSchedule.daysOfWeek` in the Schedule Editor (lines 951–1126), defaulting new schedules to `[1,2,3,4,5]` and requiring >=1 day selected. | Component test verifying Mon–Fri vs. Fri-only persistence into `saveConfig` payload; `engine.ts` unit test confirming weekday matching. |
| **SB1-2: Individual Bell Volume Controls** | `src/app/dashboard/admin/smart-bell/page.tsx` | Add a compact numeric/select volume control (`10–100%`, default `80%`) per bell entry row (lines 1017–1110), wired to `entry.volume` and passed to browser preview and `saveConfig`. | Unit/component test verifying per-entry `volume` is clamped `10..100` and preserved on save; verify `controller.mjs` `tick()` passes `entry.volume`. |
| **SB1-3: Empty Override Schedule Validation** | `src/app/dashboard/admin/smart-bell/page.tsx`, `src/lib/smart-bell/engine.ts` | In `addOverride()` (lines 412–428) and `validateSchoolBellConfig()` (lines 559–563), reject `mode === 'use_schedule'` when `scheduleId` is empty or does not match an existing schedule ID, and reject `startDate > endDate` with a clear toast/error. | Unit tests in `src/lib/smart-bell/engine.test.ts` covering empty/unknown `scheduleId` and inverted dates. |
| **SB1-4: UI & API Permission Alignment** | `src/app/dashboard/admin/smart-bell/page.tsx`, `src/lib/admin-guard.ts` | Align client `isAuthorized` check (`page.tsx:93`) with server `requireSchoolAdmin` roles (subject to owner confirmation on whether `Principal`/`Headmaster`/`Head Teacher`/`Owner` should access Smart Bell UI alongside `Director`/`Administrator`). | Unit test verifying role matrix parity between client gate and `requireSchoolAdmin`. |
| **SB1-5: Windows Controller v1.1.0 Runtime Verification** | `tools/smart-bell-controller/controller.mjs` | Run non-destructive automated verification of existing v1.1.0 runtime: `--accelerated-test`, local cache load of `daysOfWeek` and per-entry `volume`, 14-day offline lease check, missed-bell non-replay check, and `401 DEVICE_REVOKED` halt check. | Automated Vitest / Node harness against `controller.mjs` pure functions and synthetic cache fixtures (no audio hardware required in CI). |

---

## 3. Explicit Non-Goals (Deferred to SB-2)
- No Android Kiosk controller development (Pathway B).
- No physical electric siren relay hardware adapter (Pathway C).
- No Firebase Storage custom prerecorded audio upload UI/API or controller audio download sync.
- No changes to Firebase security rules, indexes, or Cloud Functions deployment.

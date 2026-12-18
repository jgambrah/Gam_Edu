# GAM EDU — QG-02 Smart School Bell Verification & Bounded Completion Proposal

**Status:** Verification & Bounded Proposal Only — **NO Android, physical hardware, or recorded-announcement development commenced**  
**Baseline Verified:** `origin/fixed-version` (`6ab238cc5a32894f69e099e50466ffad1258bf71`)  
**Date:** 18 December 2026  
**Audience:** Product Owner & Technical Coordinator

---

## 1. Verified Current Implementation Status

All core Windows PC Smart School Bell capabilities are **implemented and verified in source**:

| Capability | Status | Verified Source Evidence |
|---|---|---|
| **Windows Controller ZIP v1.1.0** | **Implemented** | `public/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip` (16,908 bytes; 8 files; `VERSION.json` = `1.1.0`, zero embedded credentials) |
| **In-App Download** | **Implemented** | `src/app/dashboard/admin/smart-bell/page.tsx:1282-1292` (`Download Windows Controller (.zip)`) |
| **Node.js 18+ LTS Requirement Check** | **Implemented** | Enforced in `tools/smart-bell-controller/setup.bat:12-32` and `install-windows-startup.ps1:18-28` |
| **Installation, Startup & Desktop Shortcut** | **Implemented** | `setup.bat:35-68` (2s speaker self-test) + `install-windows-startup.ps1:50-127` (Scheduled Task `AtLogOn` with Startup Folder fallback + Desktop shortcut `GAM EDU Smart Bell Controls.lnk` + single-instance guard on `127.0.0.1:47821`) |
| **Secure Pairing & Primary Management** | **Implemented** | `src/app/api/smart-bell/devices/route.ts:30-176` (one-time token, SHA-256 hash stored, `pairing-config.json`, single Primary per zone, stale offline primary warning) |
| **Offline Schedule Execution (14-Day Lease)** | **Implemented** | `tools/smart-bell-controller/controller.mjs:158-165, 477-485, 552-563` (caches 8 `.wav` tones, schedules, 30-day calendar snapshot; halts ringing if offline > `maxOfflineLeaseDays` default 14 days) |
| **Emergency Stop & Manual Controls** | **Implemented** | `smart-bell/page.tsx:654-681, 763-791`; `src/app/api/smart-bell/manual/route.ts:97-224`; local offline HTTP controls on `127.0.0.1:47821` (`/stop`, `/pause`, `/resume`, `/shutdown`) |
| **Controller Revocation** | **Implemented** | `devices/route.ts:116-176` + `controller/sync/route.ts:24-27` (`401 DEVICE_REVOKED`) + `controller.mjs:460-469` (immediate local halt & persistence) |
| **Reboot Recovery (No Missed-Bell Replay)** | **Implemented** | `controller.mjs:435-449, 566-634` + `src/lib/smart-bell/engine.ts:435-442` (reloads `runtime-state.json` & `schedule-cache.json`; logs bells >20s late as `missed` without replaying) |

---

## 2. Gap Inspection: Previously Identified Completion Items

| Item | Current State | Evidence |
|---|---|---|
| **Weekday schedule selection** | **Engine-ready, missing from UI** | `engine.ts:252, 320` & `controller.mjs:327, 345` already evaluate `daysOfWeek`; `DAY_LABELS` is defined in `smart-bell/page.tsx:64-72` but unused in the Schedule Editor (`lines 951-1126`). |
| **Individual bell volume controls** | **Engine-ready, missing from UI** | Entries default to `volume: 80` (`page.tsx:374`) and pass `entry.volume` to preview (`line 1083`), but entry rows (`lines 1017-1110`) have no volume input/slider. |
| **Override validation (`use_schedule` empty `scheduleId`)** | **Gap in UI & Engine** | `addOverride()` (`page.tsx:412-428`) and `validateSchoolBellConfig()` (`engine.ts:559-563`) allow saving `mode: 'use_schedule'` with empty `scheduleId`, which is silently ignored at runtime. |
| **UI vs. API Role Alignment** | **Mismatch** | UI (`page.tsx:93`) allows only `Director` | `Administrator`, whereas `requireSchoolAdmin` (`src/lib/admin-guard.ts:10-18`) also allows `Principal`, `Headmaster`, `Headmistress`, `Head Teacher`, `Owner`, `Admin`, `SuperAdmin`. |
| **Custom prerecorded announcements** | **Not implemented** | Sound Library (`page.tsx:1253-1267`) shows static examples only; no upload UI/API, and `controller.mjs:603-607` `tick()` does not pass `localFilePath`. (`engine.ts:532` validates schema.) |
| **Pathway B — Dedicated Android Controller** | **Not implemented** | Architectural provision only (`page.tsx:1302-1308`); no Android app exists. |
| **Pathway C — Physical Electric Siren** | **Not implemented** | Future hardware adapter only (`page.tsx:1313-1319`); no relay driver exists. |

---

## 3. Bounded Smart School Bell Completion Proposal (Phased)

### Phase SB-1 (Small, High-Value Web UI & Validation Completion — Recommended Next)
*Zero new hardware, zero controller binary rewrite, zero storage costs:*
1. **Weekday Schedule Selector:** Wire `DAY_LABELS` checkboxes into the Schedule Editor (`selectedSchedule.daysOfWeek`) so schools can assign custom schedules to specific weekdays (e.g., Mon–Thu vs. Fri vs. Sat).
2. **Per-Bell Volume Control:** Add a compact `10–100%` volume control on each schedule entry row in `smart-bell/page.tsx` (already supported by `engine.ts` and `controller.mjs`).
3. **Override Validation:** Enforce non-empty valid `scheduleId` when `mode === 'use_schedule'` and `startDate <= endDate` in both `addOverride()` and `validateSchoolBellConfig()`.
4. **Role Alignment:** Align `smart-bell/page.tsx` `isAuthorized` with `requireSchoolAdmin` (or confirm if `Director`/`Administrator` only is preferred).
5. **Honest UI Labelling:** Clarify in the Sound Library tab that custom prerecorded audio uploads are planned for a future release, matching the Quick Guide.

### Phase SB-2 (Deferred — Requires Separate Product & Budget Approval)
- **Custom Prerecorded Announcements:** Requires Firebase Storage upload/size/duration validation (<=2 MB, <=30s), signed download sync in `controller.mjs`, and local file caching.
- **Pathway B (Dedicated Android Controller):** Separate mobile/kiosk application project.
- **Pathway C (Physical Electric Siren Relay):** Separate hardware integration & electrical safety certification scope.

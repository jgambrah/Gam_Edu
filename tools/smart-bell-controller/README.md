# GAM EDU Smart School Bell — Windows Local Controller (v1.1.0)

Lightweight, zero-dependency local controller for a designated Windows school computer connected to speakers or a PA amplifier (**Pathway A**).

- **Compatibility:** Windows 10 / Windows 11 (64-bit), Node.js 18 LTS or newer (recommended: Node.js 20/22 LTS).
- **Security:** Contains **no** production credentials, school secrets, or embedded device tokens. Each school generates its own single-school `pairing-config.json` inside GAM EDU.
- **Safety Notice:** Designed strictly for **routine school bells** (assembly, lessons, breaks, closing, prep). It is **not** a certified fire alarm, emergency evacuation system, or life-safety device.

## Quick Guided Installation (No Administrator Rights Required)

1. Install **Node.js LTS** (v18+) from `https://nodejs.org` (one-time setup).
2. Extract this ZIP into a permanent folder on the school bell PC (e.g., `C:\SmartBell\`).
3. In GAM EDU, sign in as **Director** or **Administrator** → **System & Administration → Smart School Bell → Controller & Pairing**.
4. Click **Generate Secure Pairing Bundle**, download `pairing-config.json`, and copy it into `C:\SmartBell\`.
5. Double-click **`setup.bat`**.
   - Checks Node.js version (`v18+`) and validates `pairing-config.json`.
   - Plays a 2-second speaker test chime.
   - Configures silent background startup (no open terminal window) via Windows Scheduled Task, automatically falling back to the per-user Windows Startup Folder if you are not an administrator.
   - Creates a **GAM EDU Smart Bell Controls** shortcut on the Desktop for status, **Stop Sound**, **Pause/Resume**, **Test Chime**, **Restart**, and troubleshooting (works offline).

## Startup Behaviour & Power/Speaker Guidance
- **After Windows Sign-In vs. Before Sign-In:** By default, the controller starts automatically **after Windows sign-in**. If your school computer restarts unattended before anyone signs in, configure Windows automatic sign-in on that dedicated bell PC or ask IT to set the `GAM_EDU_SmartSchoolBell_Controller` Scheduled Task to run before sign-in.
- **Keep PC Awake:** Set *Windows Settings → System → Power & battery → Screen and sleep* to **Never** sleep when plugged in.
- **Keep Audio Connected:** Plug a 3.5 mm cable from the PC headphone/line-out jack to the PA amplifier AUX/Line-In. Set Windows volume to 75–85% and control room loudness on the amplifier.
- **Power Outages:** Connect the PC and amplifier to a UPS/inverter (or use a laptop with powered speakers).

## Upgrading or Reinstalling
- Extract the new ZIP into `C:\SmartBell\` (keeping your existing `pairing-config.json`) and double-click **`setup.bat`**. Your pairing and offline cache are preserved automatically, and duplicate controller instances are prevented.

## Clean Uninstallation
Run from PowerShell in `C:\SmartBell\`:
```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall-windows-startup.ps1 -RemoveLocalCache
```
This stops the controller, removes Scheduled Task / Startup Folder entries, removes the Desktop shortcut, and clears the local cache.

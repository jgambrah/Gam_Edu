# GAM EDU Smart School Bell — Local Controller (Windows / Desktop)

Lightweight, zero-dependency local runtime that executes your school's approved GAM EDU bell schedules reliably on a designated school computer connected to speakers or a PA amplifier.

## Quick Start (Windows)

1. Ensure **Node.js LTS** (v18+) is installed on the school bell computer (`node -v`).
2. In GAM EDU, go to **System & Administration → Smart School Bell → Controller & Pairing**.
3. Click **Generate Secure Pairing Bundle** and download `pairing-config.json`.
4. Copy `pairing-config.json` into a folder on the school PC (e.g. `C:\SmartBell\pairing-config.json`).
5. Run an immediate sound check:
   ```powershell
   node controller.mjs --accelerated-test
   ```
6. Start the controller:
   ```powershell
   node controller.mjs --config "C:\SmartBell\pairing-config.json" --server "https://gam-it-service.app"
   ```
7. Register automatic startup on Windows logon:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-windows-startup.ps1 -ConfigPath "C:\SmartBell\pairing-config.json"
   ```

## Local Emergency Stop & Status

While running, the controller exposes a localhost-only endpoint at `http://127.0.0.1:47821`:
- `GET http://127.0.0.1:47821/` — returns current controller status, last sync time, and cached config version.
- `POST http://127.0.0.1:47821/stop` — immediately stops any active bell playback even when offline.

## Safety Notice

This software is for **routine school bells only** (assembly, lessons, breaks, closing, prep). It is **not** a certified fire alarm, emergency evacuation system, or life-safety device.

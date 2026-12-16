# GAM EDU Smart School Bell — School Installation & Operations Guide

> **Important Safety Notice:** GAM EDU Smart School Bell is designed for **routine school activities** (assembly, lessons, breaks, closing, evening prep, lights-out). It is **not** a certified fire alarm, emergency evacuation system, or life-safety device. Never remove or replace existing fire or emergency alarm equipment.

---

## 1. What Equipment Your School Needs

**Pathway A (Recommended — Ready Now, No New Hardware Required):**
- Any existing **Windows computer or laptop** at the school office (with Node.js installed).
- Powered speakers **or** an existing **PA amplifier + school loudspeakers**.
- Standard **3.5 mm audio cable** (headphone jack on PC to AUX/Line-In on amplifier/speakers).
- *(Strongly recommended)* A small **UPS / battery backup** (or laptop battery) so the bell continues during short power outages.

*(Future pathways: Pathway B — Dedicated Android Kiosk; Pathway C — Existing Physical Electric Siren via a certified, electrically isolated relay installed by a qualified electrician.)*

## 2. Connecting Your Computer to Speakers or Amplifier

1. Turn the amplifier/speaker volume down to **20%** first.
2. Plug the 3.5 mm audio cable from the computer's **green headphone/line-out jack** into the amplifier's **AUX / Line-In** port.
3. Set Windows system volume to **75–85%** and disable Windows Sleep Mode while plugged in (*Settings → System → Power & battery → Screen and sleep → Never*).
4. Keep the PC plugged into a UPS if power outages are common.

## 3. Configuring Your School Bell Schedule

1. Sign in to GAM EDU as **Director** or **Administrator**.
2. Open **System & Administration → Smart School Bell**.
3. Open the **Schedules** tab.
   - An editable **Normal School Day (Sample)** is included (disabled by default).
   - You can also load reusable templates: **Friday Schedule**, **Boarding School**, **Examination Period**, **Weekend Activities**, **Special School Event**, or **Custom**.
4. Edit activity names, times (`HH:mm`), days of week, bell sounds, and durations (1–30 seconds).
5. Review any **Conflict Warnings** shown at the top, toggle the schedule to **Active**, and click **Save All Schedule Changes**.
6. Verify your school's **Term Reopening & Closing Dates** in **School Profile** so holidays and vacations suspend bells automatically.

## 4. Installing & Activating the Local Controller (Guided Setup — No Coding Needed)

> **Unsigned Package Notice:** The GAM EDU Smart School Bell Controller pack is an unsigned script bundle (not code-signed by Microsoft). If Windows SmartScreen displays a prompt when you first run `setup.bat`, verify the file came directly from GAM EDU and choose **More info → Run anyway**.

1. **Prerequisite — Node.js LTS (one-time install):** Download and install **Node.js 18+ LTS** (20/22 LTS recommended) from `https://nodejs.org` (accept default options). `setup.bat` automatically verifies the installed version and displays clear guidance if Node.js is missing or older than v18.
2. In GAM EDU (**System & Administration → Smart School Bell → Controller & Pairing**), click **Download Windows Controller (.zip)** (`v1.1.0`, zero credentials embedded) and extract `GAM_EDU_SmartSchoolBell_Windows_Controller.zip` into a permanent folder on the school bell PC (e.g., `C:\SmartBell\`).
3. Download `pairing-config.json` from GAM EDU (see Step 5 below) and copy it into `C:\SmartBell\`.
4. Double-click **`setup.bat`**. It automatically checks Node.js v18+, verifies `pairing-config.json`, runs a 2-second speaker test chime, registers silent background automatic startup (Scheduled Task, automatically falling back to the per-user Windows Startup Folder if you are not an administrator), creates a **GAM EDU Smart Bell Controls** Desktop shortcut, and launches the controller silently (preventing duplicate instances).
5. **Startup Note:** By default, the controller starts automatically **after Windows sign-in**. If the school PC restarts unattended before anyone signs in, configure Windows automatic sign-in on that dedicated bell PC or ask IT to configure the Scheduled Task to run before sign-in.
6. For daily local checks, emergency **Stop Sound**, local **Pause/Resume**, or **Restart** (even when internet is offline), double-click the **GAM EDU Smart Bell Controls** shortcut on the Desktop (or `controller-menu.bat`).
7. **Upgrades & Reinstalls:** Extract a newer ZIP into `C:\SmartBell\` (keeping `pairing-config.json`) and double-click `setup.bat` — valid pairing and local cache are preserved automatically.
8. To uninstall cleanly at any time, run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\SmartBell\uninstall-windows-startup.ps1 -RemoveLocalCache
   ```
   This stops the controller, removes Scheduled Task / Startup Folder entries, removes the Desktop shortcut, and clears the local cache.

## 5. Pairing the Controller with GAM EDU

1. In GAM EDU, go to **Smart School Bell → Controller & Pairing**.
2. Enter a clear device name (e.g. `Main Office Bell PC`) and location (`Administration Block`).
3. Click **Generate Secure Pairing Bundle** and click **Download `pairing-config.json`**.
4. Save `pairing-config.json` into `C:\SmartBell\`.
5. Start the controller. Within 60 seconds, the GAM EDU dashboard will show **Online** and the last sync version.

> **Security & Tenant Isolation:** Only the paired **Primary** controller plays scheduled bells. Opening GAM EDU on a teacher's phone or administrator's laptop will never ring the school bell. If a PC is replaced or lost, click **Revoke** immediately.

## 6. Testing the Sound

1. In GAM EDU, open **Sound Library** to preview all 8 built-in routine sounds on your computer.
2. In **Overview & Controls** (or **Control Station View**), select a sound and click **Ring Now** or **Test Sound**.
3. Adjust the physical amplifier volume to a comfortable campus level.
4. Confirm **Stop Sound** stops playback promptly.

## 7. Enabling Automatic Operation

Once your schedule is saved, your controller shows **Online**, and your test sound is verified:
- Switch **Automatic Bells ON** at the top-right of the Smart School Bell dashboard.
- The controller will pick up the active schedule on its next 60-second sync and ring automatically.

## 8. Pausing or Overriding During Special Events

- **Quick Pause:** Click **Pause** (or **Mute 30m** / **Skip Next**) in the Control Station without changing your permanent schedule.
- **Exam Week / Sports Day / Closure:** Add a **Temporary Calendar Override** under **Schedules → Temporary Calendar Overrides** with a start date and end date.

## 9. How Offline Operation Works

- The local controller saves your latest approved schedule, 30-day academic calendar, and all 8 built-in `.wav` audio files locally on disk.
- If internet drops, **scheduled bells continue ringing on time**.
- When internet returns, any schedule changes sync automatically and offline bell logs upload to GAM EDU.
- If the PC restarts during the day, the controller **resumes all future bells** and logs any missed bells **without** replaying missed bells all at once.
- For security, a controller taken permanently offline stops ringing after its configured offline lease (default **14 days**) until it reconnects to verify it has not been revoked.
- **Residual Offline Limitation & Safe Controller Replacement Procedure:** A disconnected PC cannot receive a remote revocation command while offline. When replacing a disconnected controller PC:
  1. In GAM EDU → **Controller & Pairing**, click **Revoke** on the old PC (so it stops immediately if it ever reconnects).
  2. On the old PC (if accessible), run `uninstall-windows-startup.ps1 -RemoveLocalCache` or unplug its speaker cable so it cannot ring from its local cache during the remaining offline lease.
  3. Pair and activate the new replacement PC.

## 10. What Happens During a Power Outage

- Software cannot power speakers or a desktop PC without electricity.
- Connect the bell PC and PA amplifier to a **UPS / inverter / solar backup** (or use a laptop with battery-powered speakers) to stay operational during grid outages.

## 11. Troubleshooting Common Problems

| Symptom | Check & Fix |
|---|---|
| Dashboard says **Offline** | Check internet on the bell PC and confirm the `GAM_EDU_SmartSchoolBell_Controller` task is running. |
| Log says **Software-Reported Played**, but no sound heard | Check amplifier power, cable connection, amplifier input selector (AUX), and Windows volume/mute. |
| Bell did not ring on a weekday | Check if **Automatic Bells ON** is enabled, schedule is **Active**, not **Paused**, and not a **Public Holiday / Vacation** on the Academic Calendar. |
| Bell rang twice | Check **Controller & Pairing** and ensure only one device is marked **Primary** (revoke old controllers). |

## 12. When a Qualified Electrician Is Required

If your school later wishes to connect GAM EDU to an **existing mains-powered physical electric siren** (Pathway C):
- **Never** wire a computer directly to mains voltage or an electric bell circuit.
- A **licensed, qualified electrician** must install an appropriately rated, electrically isolated relay controller with a manual physical disconnect switch complying with local electrical safety codes.

---

## 13. Sunny Side Academy — Physical Pilot Checklist

Use this practical checklist when deploying Smart School Bell on the physical school computer and PA system at Sunny Side Academy (software playback verification does **not** replace physical speaker and room acoustics verification):

- [ ] **1. Hardware & Power Readiness:** Confirm the office bell PC and PA amplifier are plugged into a working UPS/inverter; set Windows Power & Sleep to **Never** sleep when plugged in.
- [ ] **2. Audio Cabling & Volume Calibration:** Connect 3.5 mm audio cable from PC headphone/line-out jack to amplifier AUX/Line-In; set Windows volume to **75–85%** (unmuted) and amplifier knob to **20%** initially.
- [ ] **3. Download & Guided Install:** Sign in to GAM EDU as Director/Administrator → **Smart School Bell → Controller & Pairing** → click **Download Windows Controller (.zip)** (`v1.1.0`) → extract to `C:\SmartBell\` → pair `Sunny Side Main Office PC` → download `pairing-config.json` into `C:\SmartBell\` → double-click `setup.bat`.
- [ ] **4. Physical Acoustic Test:** Confirm the 2-second test chime is clearly audible across all classrooms/courtyard; adjust PA amplifier loudness; test **Stop Sound** both from GAM EDU dashboard and from the Desktop **GAM EDU Smart Bell Controls** shortcut.
- [ ] **5. Reboot & Auto-Start Check:** Restart the Windows PC, sign in, wait 30 seconds, and verify **Online** status in GAM EDU and zero open console windows on the Desktop.
- [ ] **6. Offline Resilience Drill:** Unplug/disconnect the PC's internet for 5 minutes before a test bell time → confirm the bell rings physically on time → reconnect internet → confirm the bell event appears in **Activity Logs**.
- [ ] **7. Schedule & Calendar Sign-Off:** Load Sunny Side Academy's real Normal & Friday bell times, verify Term Reopening/Closing dates and public holidays, switch **Automatic Bells ON**, and monitor Day 1 assembly, break, and closing bells.

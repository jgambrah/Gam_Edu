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

## 4. Installing & Activating the Local Controller

1. Copy the `tools/smart-bell-controller` folder onto the designated school PC (e.g. `C:\SmartBell\`).
2. Confirm Node.js is installed (`node -v` in PowerShell).
3. Run the Windows auto-start installer so the controller starts automatically whenever the PC restarts:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\SmartBell\install-windows-startup.ps1 -ConfigPath "C:\SmartBell\pairing-config.json"
   ```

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

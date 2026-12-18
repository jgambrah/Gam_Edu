import type { QuickGuideModuleDefinition } from '../types';

export const smartBellGuide: QuickGuideModuleDefinition = {
  id: 'smart-bell',
  title: 'Smart School Bell',
  subtitle: 'Bell schedules, templates, temporary overrides, and controller setup',
  route: '/dashboard/admin/smart-bell',
  version: '1.0.0',
  lastVerified: '2026-12-18',
  topics: [
    {
      id: 'required-equipment-and-connections',
      category: 'getting-started',
      title: 'Required equipment and computer-to-speaker connections',
      summary:
        'The currently operational setup uses an existing Windows 10/11 (64-bit) computer connected to your school’s powered speakers or PA amplifier.',
      steps: [
        'Prepare a dedicated or office Windows 10/11 (64-bit) PC or laptop connected to a UPS / battery backup where possible.',
        'Connect a standard 3.5 mm audio cable from the computer’s green headphone / line-out jack to the PA amplifier’s AUX or Line-In port (or powered speakers).',
        'Set the PA amplifier volume low (~20%) at first, set Windows volume to 75–85% (unmuted), and adjust the amplifier gradually during testing.',
        'In Windows Settings → System → Power & Sleep, set Sleep to Never when plugged in so the PC stays awake for scheduled bells.',
      ],
      warning:
        'Dedicated Android Device (Pathway B) and Physical Electric Siren relay drivers (Pathway C) are architectural provisions only and are not yet available for deployment. Never wire an electric siren without a licensed electrician.',
      keywords: ['equipment', 'speakers', 'amplifier', '3.5mm', 'pa', 'sleep', 'windows'],
    },
    {
      id: 'windows-controller-installation',
      category: 'how-to',
      title: 'Installing the Windows Bell Controller',
      summary:
        'The Windows Controller runs silently in the background on your bell PC, plays audio reliably, and keeps ringing even if the internet drops temporarily.',
      steps: [
        'Prerequisite: Install Node.js 18+ LTS (20 or 22 LTS recommended) on the bell PC from nodejs.org if it is not already installed.',
        'Open the Controller & Pairing tab and click Download Windows Controller (.zip).',
        'Extract the ZIP file to a permanent folder such as C:\\SmartBell\\.',
        'Pair the device in GAM EDU and save the downloaded pairing-config.json file into the same C:\\SmartBell\\ folder.',
        'Double-click setup.bat inside C:\\SmartBell\\. If Windows SmartScreen prompts, click More info → Run anyway.',
      ],
      expectedResult:
        'setup.bat runs a 2-second speaker test chime, registers automatic startup at Windows sign-in, creates the "GAM EDU Smart Bell Controls" Desktop shortcut, and starts the background controller.',
      warning:
        'Automatic startup runs after Windows signs in. After a power cut or reboot, ensure Windows signs in (or have your IT administrator configure auto-sign-in / startup task).',
      keywords: ['download', 'zip', 'setup.bat', 'node.js', 'install', 'smartscreen', 'startup'],
    },
    {
      id: 'controller-pairing',
      category: 'how-to',
      title: 'Pairing a controller and setting the Primary device',
      steps: [
        'Open the Controller & Pairing tab.',
        'Enter a clear Device Name (for example, "Admin Office Bell PC"), Physical Location, and select the Windows PC Equipment Pathway.',
        'Click Generate Secure Pairing Bundle, then click Download pairing-config.json and copy it into C:\\SmartBell\\.',
        'In the paired devices list, confirm your active bell PC is marked Primary (or click Set Primary).',
        'If a computer is replaced or compromised, click Revoke immediately to disable its token.',
      ],
      warning:
        'Only ONE active Primary device per zone (Main Campus) rings scheduled bells. Save pairing-config.json securely — its token is shown only once.',
      expectedResult:
        'Once setup.bat starts, the controller syncs within 60 seconds and reports an online heartbeat.',
      keywords: ['pair', 'pairing-config.json', 'primary', 'revoke', 'heartbeat'],
    },
    {
      id: 'creating-schedules-and-templates',
      category: 'how-to',
      title: 'Creating schedules and using templates (Normal, Friday, Exam)',
      summary:
        'Templates give you ready-made bell timetables that you can edit. Higher Priority numbers win when two schedules overlap on the same day.',
      steps: [
        'Open the Schedules tab.',
        'Click Add from Template and choose a template such as Normal School Day (priority 10), Friday Schedule (priority 20), Boarding School Schedule (15), Examination Period (40), Weekend Activities (25), Special School Event (50), or Custom Schedule (30).',
        'Edit entry times, activity names, sounds (8 built-in tones), and duration (up to 30 seconds), or click Add Bell Entry.',
        'Switch the schedule toggle from Inactive to Active (new templates start Inactive for safety).',
        'Click Save All Schedule Changes.',
      ],
      example:
        'Your school keeps Normal School Day (priority 10) and Friday Schedule (priority 20) both Active. On Mondays–Thursdays Normal rings; on Fridays Friday Schedule automatically takes over because priority 20 > 10.',
      tip: 'Use Optional Start Date and Optional End Date on an Examination Period schedule (priority 40) so it automatically applies only during exam week and returns to Normal afterwards.',
      warning:
        'Check the Schedules tab badge for conflict warnings (same-time bells or two active schedules with identical priority on the same day). Custom prerecorded audio uploads and per-day weekday checkboxes are not yet available in the editor; use the 8 built-in sounds and templates.',
      expectedResult:
        'Active schedules sync to the Primary Windows controller within 60 seconds.',
      keywords: ['schedules', 'templates', 'friday', 'examination', 'priority', 'save all schedule changes'],
    },
    {
      id: 'temporary-bell-override',
      category: 'how-to',
      title: 'Using Temporary Calendar Overrides',
      summary:
        'Temporary Calendar Overrides take highest precedence over normal schedules for specific date ranges without editing or deleting your permanent timetables.',
      steps: [
        'Open the Schedules tab and scroll to Temporary Calendar Overrides (Exams, Holidays, Special Events).',
        'Enter an Override Name (for example, "Sports Day" or "Mid-Term Break").',
        'Select Start Date and End Date.',
        'Choose Action: either Suspend All Bells (silence automatic bells completely) or Use Alternative Schedule (and select the replacement schedule from Select Override Schedule).',
        'Click Add Override (saves immediately). Delete an override anytime using its trash icon.',
      ],
      example:
        'For Speech & Prize-Giving Day on Friday 20th March, add an override for 2026-03-20 with Action = Suspend All Bells so automatic period bells do not interrupt speeches.',
      warning:
        'If you choose Use Alternative Schedule, be sure to pick a schedule in Select Override Schedule before clicking Add Override.',
      expectedResult:
        'During the override dates, the bell follows the override automatically and resumes your normal timetable the next day.',
      keywords: ['temporary override', 'calendar override', 'suspend all bells', 'alternative schedule', 'holiday'],
    },
    {
      id: 'manual-ring-test-and-emergency-controls',
      category: 'how-to',
      title: 'Testing, ringing manually, pause, mute, skip, and emergency stop',
      steps: [
        'Open Overview & Controls (or click Control Station View for a large, distraction-free desk display).',
        'Select Sound, Duration (1–15s), and Volume (10–100%).',
        'Click Test Sound (Browser Preview) to preview audio on your own browser only without ringing the school speakers.',
        'Click Ring Now to ring the Primary bell controller (5-second anti-spam cooldown; reaches the controller within its 60-second sync window).',
        'Use Pause Schedule / Resume Schedule to hold or restore automatic bells, Skip Next Bell to skip only the next upcoming bell, Mute 30m for a temporary silence window, or Stop Sound for an immediate stop.',
      ],
      tip: 'In the top header, toggle Automatic Bells ON / OFF to enable or disable all scheduled bells school-wide.',
      warning:
        'For an instant physical stop when standing at the bell PC (especially offline), open the Desktop shortcut "GAM EDU Smart Bell Controls" and press 2 (STOP Sound Immediately), or turn down the PA amplifier.',
      expectedResult:
        'Manual commands and emergency stops are logged in the Activity Log.',
      keywords: ['ring now', 'test sound', 'stop sound', 'pause', 'mute', 'skip next', 'control station'],
    },
    {
      id: 'offline-behaviour-and-restarting',
      category: 'understanding-results',
      title: 'Offline behaviour, limitations, and restarting the controller',
      summary:
        'The Windows controller caches your schedules, a 30-day academic calendar snapshot, and all 8 built-in bell sounds locally so bells continue ringing on time during internet outages.',
      steps: [
        'During an internet outage, scheduled bells continue ringing from the local cache and queue activity logs until reconnected.',
        'Missed bells during PC downtime or reboot (more than 20 seconds late) are logged as missed and are never replayed in bulk.',
        'Offline lease limit: if the controller stays offline for more than 14 days continuously, it stops ringing until it reconnects to verify it has not been revoked.',
        'To check status or restart the controller locally (even offline), double-click the Desktop shortcut "GAM EDU Smart Bell Controls" and choose option 1 (Check Controller Status), 5 (2-Second Speaker Test Chime), or 6 (Restart Controller).',
      ],
      tip: 'Activity Log entries marked "Software-Reported Played" confirm the PC played the audio file; always verify the PA amplifier is powered on and unmuted.',
      keywords: ['offline', 'lease', '14 days', 'restart', 'controller-menu', 'missed bell'],
    },
    {
      id: 'troubleshooting-smart-bell',
      category: 'troubleshooting',
      title: 'Troubleshooting sound, schedules, and connectivity',
      steps: [
        'No sound from school speakers: confirm the PA amplifier is powered on, input is set to AUX/Line-In, the 3.5 mm cable is fully seated, Windows volume is 75–85% and unmuted, and run option 5 (2-Second Speaker Test Chime) in "GAM EDU Smart Bell Controls".',
        'Bells did not ring today: check the top status badge for Disabled, Paused, Muted Temporarily, or Calendar Suspended. Verify School Settings (Time Zone = Africa/Accra, Academic Holidays, Exclude Weekends) and Temporary Calendar Overrides.',
        'Controller shows Offline: verify internet connectivity on the bell PC, confirm the PC did not enter Windows Sleep mode, and run option 6 (Restart Controller) from the Desktop shortcut.',
        'setup.bat says Node.js is missing: install Node.js 18+ LTS from nodejs.org and run setup.bat again.',
      ],
      keywords: ['no sound', 'offline', 'troubleshooting', 'not ringing', 'calendar suspended'],
    },
    {
      id: 'permissions-smart-bell',
      category: 'permissions',
      title: 'Who can manage Smart School Bell',
      steps: [
        'The Smart School Bell dashboard is restricted to Directors and Administrators.',
        'Teachers, Accountants, Students, and Parents cannot access or trigger bell controls.',
        'Each paired Windows controller uses a unique device token that can be revoked immediately from Controller & Pairing.',
      ],
      keywords: ['permissions', 'director', 'administrator', 'restricted'],
    },
  ],
};

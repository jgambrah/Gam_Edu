import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';

const ROOT = process.cwd();
const ZIP_PATH = path.join(ROOT, 'public', 'downloads', 'GAM_EDU_SmartSchoolBell_Windows_Controller.zip');
const CONTROLLER_DIR = path.join(ROOT, 'tools', 'smart-bell-controller');

describe('Smart School Bell — Deterministic Windows Package, Installer & Live Runtime Verification', () => {
  const children: ChildProcess[] = [];

  afterEach(() => {
    while (children.length > 0) {
      const child = children.pop();
      try { child?.kill('SIGTERM'); } catch {}
    }
  });

  it('produces a deterministic, secret-free downloadable Windows Controller ZIP matching tools/smart-bell-controller', async () => {
    const { buildControllerZip, CONTROLLER_ZIP_ALLOWLIST } = await import(
      '../../../scripts/smart-bell/build-controller-zip.mjs'
    );
    expect(fs.existsSync(ZIP_PATH)).toBe(true);
    const committedSha = crypto.createHash('sha256').update(fs.readFileSync(ZIP_PATH)).digest('hex');

    // Rebuilding produces the exact same byte-for-byte SHA-256
    const rebuilt = buildControllerZip();
    expect(rebuilt.sha256).toBe(committedSha);
    expect(rebuilt.bytes).toBeGreaterThan(5_000);
    expect(rebuilt.files).toEqual(CONTROLLER_ZIP_ALLOWLIST);

    // Must never bundle pairing-config.json or any secrets
    const zipRaw = fs.readFileSync(ZIP_PATH);
    expect(zipRaw.includes(Buffer.from('pairing-config.json'))).toBe(false);
    expect(zipRaw.toString('latin1')).not.toMatch(/gbell_[A-Za-z0-9_-]{12,}/);
    expect(zipRaw.toString('latin1')).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
    expect(zipRaw.toString('latin1')).not.toMatch(/sk_(live|test)_[0-9A-Za-z]{16,}/);

    // VERSION.json metadata & UI download link parity
    const versionJson = JSON.parse(fs.readFileSync(path.join(CONTROLLER_DIR, 'VERSION.json'), 'utf8'));
    expect(versionJson.version).toBe('1.1.0');
    expect(versionJson.minNodeMajor).toBe(18);

    const uiPage = fs.readFileSync(path.join(ROOT, 'src/app/dashboard/admin/smart-bell/page.tsx'), 'utf8');
    expect(uiPage).toContain('/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip');
    expect(uiPage).toContain('Download Windows Controller (.zip)');
    expect(uiPage).toContain('v1.1.0');
  });

  it('installer & uninstaller support non-admin Startup Folder fallback, hidden launch, Desktop shortcut, and clean uninstall', () => {
    const setupBat = fs.readFileSync(path.join(CONTROLLER_DIR, 'setup.bat'), 'utf8');
    const installPs1 = fs.readFileSync(path.join(CONTROLLER_DIR, 'install-windows-startup.ps1'), 'utf8');
    const uninstallPs1 = fs.readFileSync(path.join(CONTROLLER_DIR, 'uninstall-windows-startup.ps1'), 'utf8');
    const hiddenVbs = fs.readFileSync(path.join(CONTROLLER_DIR, 'launch-controller-hidden.vbs'), 'utf8');
    const menuBat = fs.readFileSync(path.join(CONTROLLER_DIR, 'controller-menu.bat'), 'utf8');

    // Node >= 18 version check in both setup.bat and install-windows-startup.ps1
    expect(setupBat).toContain('m < 18');
    expect(installPs1).toContain('$nodeMajor -lt 18');

    // Silent hidden launcher + non-admin Startup Folder fallback + Desktop shortcut
    expect(hiddenVbs).toContain('shell.Run cmd, 0, False');
    expect(installPs1).toContain('launch-controller-hidden.vbs');
    expect(installPs1).toContain('[Environment]::GetFolderPath("Startup")');
    expect(installPs1).toContain('[Environment]::GetFolderPath("Desktop")');
    expect(installPs1).toContain('AFTER Windows sign-in');

    // Clean uninstall removes both startup mechanisms, desktop shortcut, and shuts down running controller
    expect(uninstallPs1).toContain('/shutdown');
    expect(uninstallPs1).toContain('Unregister-ScheduledTask');
    expect(uninstallPs1).toContain('GAM EDU Smart School Bell.lnk');
    expect(uninstallPs1).toContain('GAM EDU Smart Bell Controls.lnk');

    // Local operator menu includes Stop, Pause, Resume, Test, Restart & Troubleshooting
    expect(menuBat).toContain('/stop');
    expect(menuBat).toContain('/pause');
    expect(menuBat).toContain('/resume');
    expect(menuBat).toContain('Restart Controller');
  });

  it('controller.mjs daemon enforces single-instance lock, offline cache persistence, local emergency controls, and 401 DEVICE_REVOKED', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-bell-rt-'));
    const dataDir = path.join(tmpDir, 'data');
    const pairingPath = path.join(tmpDir, 'pairing-config.json');

    let revokedMode = false;
    let syncHits = 0;

    // Local mock GAM EDU sync server (zero external network!)
    const mockServer = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url?.startsWith('/api/smart-bell/controller/sync')) {
        syncHits += 1;
        if (revokedMode) {
          res.statusCode = 401;
          res.end(JSON.stringify({ code: 'DEVICE_REVOKED', error: 'Revoked' }));
          return;
        }
        res.end(
          JSON.stringify({
            unchanged: false,
            controller: { id: 'dev_rt_1', isPrimary: true, status: 'active' },
            config: {
              schoolId: 'sch_rt',
              enabled: true,
              paused: false,
              timeZone: 'Africa/Accra',
              configVersion: 7,
              maxOfflineLeaseDays: 14,
              schedules: [],
              overrides: [],
              pendingCommand: null,
            },
            calendar: [],
          })
        );
        return;
      }
      res.end(JSON.stringify({ ok: true }));
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', () => resolve()));
    const serverPort = (mockServer.address() as any).port;
    const localPort = 47890 + Math.floor(Math.random() * 500);

    fs.writeFileSync(
      pairingPath,
      JSON.stringify({
        schoolId: 'sch_rt',
        deviceId: 'dev_rt_1',
        deviceName: 'RT Test Bell PC',
        token: 'gbell_test_runtime_token_123456',
        serverUrl: `http://127.0.0.1:${serverPort}`,
      })
    );

    const controllerScript = path.join(CONTROLLER_DIR, 'controller.mjs');
    const daemon = spawn(
      process.execPath,
      [controllerScript, '--config', pairingPath, '--server', `http://127.0.0.1:${serverPort}`, '--data-dir', dataDir, '--port', String(localPort)],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    children.push(daemon);

    // Wait for localhost control endpoint
    let statusJson: any = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const r = await fetch(`http://127.0.0.1:${localPort}/`);
        if (r.ok) {
          statusJson = await r.json();
          if (statusJson.cachedConfigVersion === 7) break;
        }
      } catch {}
    }

    expect(statusJson?.ok).toBe(true);
    expect(statusJson?.appVersion).toBe('1.1.0');
    expect(statusJson?.cachedConfigVersion).toBe(7);
    expect(statusJson?.isPrimary).toBe(true);
    expect(syncHits).toBeGreaterThanOrEqual(1);

    // Offline cache, runtime state & 8 synthesized WAVs persisted on disk
    expect(fs.existsSync(path.join(dataDir, 'schedule-cache.json'))).toBe(true);
    expect(fs.existsSync(path.join(dataDir, 'runtime-state.json'))).toBe(true);
    expect(fs.existsSync(path.join(dataDir, 'audio', 'traditional-bell.wav'))).toBe(true);

    // Duplicate instance exits cleanly with code 0 (preventing double-ringing!)
    const dupExit = await new Promise<number | null>((resolve) => {
      const dup = spawn(
        process.execPath,
        [controllerScript, '--config', pairingPath, '--server', `http://127.0.0.1:${serverPort}`, '--data-dir', dataDir, '--port', String(localPort)],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      children.push(dup);
      dup.on('exit', (code) => resolve(code));
    });
    expect(dupExit).toBe(0);

    // Local emergency controls (/pause, /resume, /stop, /shutdown) work offline
    const pauseRes = await (await fetch(`http://127.0.0.1:${localPort}/pause`, { method: 'POST' })).json();
    expect(pauseRes.localPaused).toBe(true);
    const resumeRes = await (await fetch(`http://127.0.0.1:${localPort}/resume`, { method: 'POST' })).json();
    expect(resumeRes.localPaused).toBe(false);
    const stopRes = await (await fetch(`http://127.0.0.1:${localPort}/stop`, { method: 'POST' })).json();
    expect(stopRes.stopped).toBe(true);

    // Graceful shutdown via /shutdown
    const exitPromise = new Promise<number | null>((resolve) => daemon.on('exit', (c) => resolve(c)));
    const shutRes = await (await fetch(`http://127.0.0.1:${localPort}/shutdown`, { method: 'POST' })).json();
    expect(shutRes.shuttingDown).toBe(true);
    expect(await exitPromise).toBe(0);

    // Revocation enforcement upon reconnection: restart daemon with revokedMode = true
    revokedMode = true;
    const daemon2 = spawn(
      process.execPath,
      [controllerScript, '--config', pairingPath, '--server', `http://127.0.0.1:${serverPort}`, '--data-dir', dataDir, '--port', String(localPort)],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    children.push(daemon2);

    let revokedStatus: any = null;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        const r = await fetch(`http://127.0.0.1:${localPort}/`);
        if (r.ok) {
          revokedStatus = await r.json();
          if (revokedStatus.revoked === true) break;
        }
      } catch {}
    }
    expect(revokedStatus?.revoked).toBe(true);

    await fetch(`http://127.0.0.1:${localPort}/shutdown`, { method: 'POST' }).catch(() => {});
    mockServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30_000);
});

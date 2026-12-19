// C-13 independent real-player probes (Claude): CX03-02 (obsolete answers) and CX03-03 (assessment history) driven through the
// REAL NarratedLessonPlayer + InlineCodePlayground + VisualExecutionInspector + real Pyodide / real Pseudocode engine.
// Fixture = Kit v2.11r4 v2.11/examples/phase-b-visual-execution-lesson.json copied to public/preview-fixtures/c13-phase-b-example.json
// Run: npx playwright test -c playwright.engines.config.ts tests/e2e/engines/c13-player.spec.ts --project=desktop-chromium
import { test, type Page } from '@playwright/test';
import fs from 'node:fs';

const OUT = process.env.C13_PLAYER_OUT || 'c13-player-results.json';
const URL = '/?fixture=c13-phase-b-example&slide=vex-s01';
type Lang = 'python' | 'pseudocode';
const TAB: Record<Lang, string> = { python: 'Python 3', pseudocode: 'Pseudocode' };
const rows: any[] = [];
const rec = (id: string, data: any) => rows.push({ id, ...data });

async function open(page: Page) {
  await page.goto(URL);
  await page.waitForSelector('textarea[aria-label="Inline code runner editor"]', { timeout: 60_000 });
}
async function selectLang(page: Page, lang: Lang) {
  await page.getByRole('button', { name: TAB[lang], exact: true }).click();
  await page.waitForTimeout(300);
}
async function setCode(page: Page, code: string) {
  await page.locator('textarea[aria-label="Inline code runner editor"]').fill(code);
}
async function getCode(page: Page) {
  return page.locator('textarea[aria-label="Inline code runner editor"]').inputValue();
}
async function ensureTrace(page: Page) {
  const b = page.getByRole('button', { name: /Visual Trace/ });
  const t = (await b.textContent()) || '';
  if (!/On/.test(t)) await b.click();
}
async function run(page: Page, lang: Lang) {
  await ensureTrace(page);
  await page.getByRole('button', { name: /^Run$/ }).click();
  await page.waitForSelector('[data-testid="visual-execution-inspector"]', { timeout: lang === 'python' ? 150_000 : 30_000 });
  await page.waitForFunction(() => !document.body.innerText.includes('Running...'), null, { timeout: 150_000 });
  await page.waitForTimeout(500);
}
async function toEnd(page: Page) {
  const insp = page.getByTestId('visual-execution-inspector');
  await insp.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('End');
  await page.waitForTimeout(200);
}
async function state(page: Page) {
  return page.evaluate(() => {
    const insp = document.querySelector('[data-testid="visual-execution-inspector"]');
    const res = document.querySelector('[data-testid="prediction-result"]');
    return {
      activeStep: insp?.getAttribute('data-active-step') ?? null,
      checkpointPanel: !!document.querySelector('[data-testid="prediction-checkpoint"]'),
      suspendedBanner: document.querySelector('[data-testid="checkpoint-suspended-banner"]')?.textContent?.slice(0, 120) ?? null,
      hiddenVars: !!document.querySelector('[data-testid="variables-hidden-for-prediction"]'),
      tier: res?.getAttribute('data-outcome-tier') ?? null,
      resultText: res?.textContent?.slice(0, 200) ?? null,
      staleText: /stale|out of date|edited since/i.test(document.body.innerText),
    };
  });
}
async function answer(page: Page, v: string) {
  const inp = page.locator('#vex-prediction-input');
  if (!(await inp.count())) return { noInput: true, ...(await state(page)) };
  await inp.fill(v);
  await page.getByRole('button', { name: /Check Prediction/i }).click();
  await page.waitForTimeout(250);
  return { noInput: false, ...(await state(page)) };
}
async function restoreStarter(page: Page) {
  await page.getByRole('button', { name: /^Reset$/ }).click();
  await page.getByRole('button', { name: /Yes|Confirm|Reset code/i }).first().click().catch(() => {});
  await page.waitForTimeout(300);
}

for (const lang of ['python', 'pseudocode'] as Lang[]) {
  const edit = (code: string) =>
    lang === 'python'
      ? { total0: code.replace('total = 0', 'total = 10'), shift: '# note\n' + code, zeroLoop: code.replace('range(1, 4)', 'range(1, 1)'), bound: code.replace('range(1, 4)', 'range(2, 4)') }
      : { total0: code.replace('Total <- 0', 'Total <- 10'), shift: '// note\n' + code, zeroLoop: code.replace('FOR I <- 1 TO 3', 'FOR I <- 1 TO 0'), bound: code.replace('FOR I <- 1 TO 3', 'FOR I <- 2 TO 3') };

  test(`c13 player ${lang}`, async ({ page }) => {
    test.setTimeout(900_000);
    await open(page);
    await selectLang(page, lang);
    const starter = await getCode(page);
    rec(`${lang}.starter`, { starter });

    // C0: fresh control, correct on first try
    await run(page, lang); await toEnd(page);
    rec(`${lang}.C0_fresh_state_before_answer`, await state(page));
    rec(`${lang}.C0_fresh_correct_1`, await answer(page, '1'));

    // ---- CX03-02 obsolete-answer matrix ----
    const E = edit(starter);
    for (const [name, code, answers] of [
      ['total0_to_10', E.total0, ['1', '11']],
      ['shifted_lines', E.shift, ['1']],
      ['zero_iteration_loop', E.zeroLoop, ['1', '0']],
      ['loop_start_2', E.bound, ['1', '2']],
    ] as const) {
      await setCode(page, code);
      await run(page, lang); await toEnd(page);
      const pre = await state(page);
      const outs: any[] = [];
      for (const a of answers) outs.push({ answer: a, ...(await answer(page, a)) });
      rec(`${lang}.CX03-02.${name}`, { pre, outs });
    }
    // Restore Starter -> checkpoint live again, and edit-then-answer-then-restore cannot bank credit
    await restoreStarter(page);
    const afterRestore = await getCode(page);
    await run(page, lang); await toEnd(page);
    rec(`${lang}.CX03-02.restore_starter`, { codeEqualsStarter: afterRestore === starter, ...(await state(page)) });
  });

  test(`c13 player history ${lang}`, async ({ page }) => {
    test.setTimeout(900_000);
    // Each scenario starts from a fresh page load = fresh in-memory store (documents the session-only design)
    const fresh = async () => { await open(page); await selectLang(page, lang); await run(page, lang); await toEnd(page); };

    // H1 wrong -> inspector Reset -> correct
    await fresh();
    const w1 = await answer(page, '99');
    await page.getByRole('button', { name: /Reset to first step/i }).click();
    await toEnd(page);
    rec(`${lang}.CX03-03.H1_wrong_reset_correct`, { wrong: w1.tier, then: await answer(page, '1') });

    // H2 wrong -> Run again (rerun) -> correct
    await fresh();
    const w2 = await answer(page, '99');
    await run(page, lang); await toEnd(page);
    rec(`${lang}.CX03-03.H2_wrong_rerun_correct`, { wrong: w2.tier, then: await answer(page, '1') });

    // H3 wrong -> switch language tab and back -> rerun -> correct
    await fresh();
    const w3 = await answer(page, '99');
    await selectLang(page, lang === 'python' ? 'pseudocode' : 'python');
    await selectLang(page, lang);
    await run(page, lang); await toEnd(page);
    rec(`${lang}.CX03-03.H3_wrong_viewswitch_correct`, { wrong: w3.tier, then: await answer(page, '1') });

    // H4 wrong -> edit -> run -> Restore Starter -> run -> correct
    await fresh();
    const w4 = await answer(page, '99');
    const s = await getCode(page);
    await setCode(page, s + (lang === 'python' ? '\n# x\n' : '\n// x\n'));
    await run(page, lang);
    await restoreStarter(page);
    await run(page, lang); await toEnd(page);
    rec(`${lang}.CX03-03.H4_wrong_edit_restore_correct`, { wrong: w4.tier, then: await answer(page, '1') });

    // H5 hint -> reset -> correct
    await fresh();
    const hintBtn = page.getByRole('button', { name: /Show Hint/i });
    if (await hintBtn.count()) await hintBtn.click();
    await page.getByRole('button', { name: /Reset to first step/i }).click();
    await toEnd(page);
    rec(`${lang}.CX03-03.H5_hint_reset_correct`, { then: await answer(page, '1') });

    // H6 wrong -> collapse/reopen workshop activity (component remount) -> correct
    await fresh();
    const w6 = await answer(page, '99');
    await page.getByRole('button', { name: /Free Sandbox/ }).click();
    await page.getByRole('button', { name: /Step-by-Step Accumulator Trace \(vex-s01\)/ }).click();
    await selectLang(page, lang);
    await run(page, lang); await toEnd(page);
    rec(`${lang}.CX03-03.H6_wrong_leave_reopen_correct`, { wrong: w6.tier, then: await answer(page, '1') });

    // H7 wrong -> full page reload (new JS session) -> correct  (documents session-only persistence)
    await fresh();
    const w7 = await answer(page, '99');
    await fresh();
    rec(`${lang}.CX03-03.H7_wrong_pagereload_correct`, { wrong: w7.tier, then: await answer(page, '1') });

    // H8 wrong -> Slide navigation Back/Continue -> return -> correct
    await fresh();
    const w8 = await answer(page, '99');
    const cont = page.getByRole('button', { name: /^Continue$/ });
    if (await cont.count()) { await cont.click().catch(() => {}); await page.waitForTimeout(400); }
    const back = page.getByRole('button', { name: /^Back$/ });
    if (await back.count()) { await back.click().catch(() => {}); await page.waitForTimeout(400); }
    const tabBtn = page.getByRole('button', { name: TAB[lang], exact: true });
    if (await tabBtn.count()) await selectLang(page, lang);
    if (!(await page.locator('[data-testid="visual-execution-inspector"]').count())) await run(page, lang);
    await toEnd(page);
    rec(`${lang}.CX03-03.H8_wrong_slidenav_correct`, { wrong: w8.tier, then: await answer(page, '1') });
  });
}

test.afterAll(() => { fs.writeFileSync(OUT, JSON.stringify(rows, null, 1)); });

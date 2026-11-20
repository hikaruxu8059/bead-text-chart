// Run with a local server on :5173 and playwright-core available.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

(async () => {
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:5173');
    assert.equal(await page.locator('#restoreProjectBtn').textContent(), '恢复上次编辑');
    assert.equal(await page.locator('#restoreProjectBtn').isDisabled(), true);
    await page.selectOption('#mode', 'pixel');
    await page.selectOption('#colorLibrary', 'none');
    const image = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="white"/><rect width="40" height="60" fill="#bb3344"/></svg>');
    await page.setInputFiles('#fileInput', { name: 'recovery.svg', mimeType: 'image/svg+xml', buffer: image });
    const saved = () => page.waitForFunction(() => document.getElementById('projectStatus').textContent === '已自动保存到本机');
    const restore = async target => {
      await target.waitForFunction(() => !document.getElementById('restoreProjectBtn').disabled);
      assert.equal(await target.evaluate(() => __bead.img === null && __bead.cells === null), true, 'reload defaults to blank');
      assert.equal(await target.locator('#stage').isVisible(), false);
      assert.equal(await target.locator('#drop').isVisible(), true);
      assert.equal(await target.locator('#cellEditDialog').evaluate(el => el.open), false);
      assert.equal(await target.locator('#cols').inputValue(), '0');
      if (process.env.RECOVERY_SCREENSHOT) await target.screenshot({ path: process.env.RECOVERY_SCREENSHOT.replace('.png', '-blank.png') });
      await target.click('#restoreProjectBtn');
      await target.waitForFunction(() => window.__bead && __bead.cells);
    };
    const signature = () => page.evaluate(() => JSON.stringify({ mode: __bead.mode, cols: __bead.cols, rows: __bead.rows,
      cells: Array.from(__bead.cells), colors: __bead.palette.map(p => [p.hex, p.name]), edits: Array.from(__bead.cellEdits) }));
    await saved();
    const original = await signature();
    await page.reload();
    await restore(page);
    await page.waitForFunction(() => window.__bead && __bead.cells);
    assert.equal(await signature(), original, 'refresh must preserve the exact output');

    await page.click('#openCellEditorBtn');
    await page.evaluate(() => {
      __bead.selectedCells = new Set([0, 1]);
      const select = document.getElementById('cellColor');
      select.value = String(__bead.palette.findIndex(p => p.hex !== __bead.palette[__bead.cells[0]].hex));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => __bead.cellEdits.size === 2);
    await saved();
    const edited = await signature();
    await page.reload();
    await restore(page);
    await page.waitForFunction(() => document.getElementById('cellEditDialog').open);
    assert.equal(await signature(), edited, 'in-progress edits survive refresh');
    if (process.env.RECOVERY_SCREENSHOT) await page.screenshot({ path: process.env.RECOVERY_SCREENSHOT });
    assert.equal(await page.evaluate(() => __bead.editUndo.length), 1);
    await page.click('#undoCellEditBtn');
    assert.equal(await signature(), original, 'undo remains usable after recovery');
    await page.click('#redoCellEditBtn');
    assert.equal(await signature(), edited);
    await page.click('#cancelCellEditBtn');
    await saved();
    await page.reload();
    await restore(page);
    await page.waitForFunction(() => window.__bead && __bead.cells);
    assert.equal(await signature(), original, 'cancelled edits must not reappear');
    assert.equal(await page.locator('#cellEditDialog').evaluate(el => el.open), false);

    await page.click('#openCellEditorBtn');
    await page.evaluate(() => {
      __bead.selectedCells = new Set([0, 1]);
      const select = document.getElementById('cellColor');
      select.value = String(__bead.palette.findIndex(p => p.hex !== __bead.palette[__bead.cells[0]].hex));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.click('#doneCellEditBtn');
    await saved();
    const committed = await signature();
    await page.selectOption('#mode', 'chart');
    await page.waitForFunction(() => __bead.mode === 'chart' && __bead.cells && !__bead.busyDepth);
    await saved();
    const chart = await signature();
    await page.reload();
    await restore(page);
    await page.waitForFunction(() => window.__bead && __bead.cells);
    assert.equal(await signature(), chart);
    await page.selectOption('#mode', 'pixel');
    assert.equal(await signature(), committed, 'both mode drafts survive reload');

    // A new document on the same origin can recover too (not merely a live tab).
    await saved();
    await page.close();
    const next = await context.newPage();
    await next.goto('http://localhost:5173');
    // An untouched blank page can reload again without overwriting the last draft.
    await next.waitForFunction(() => !document.getElementById('restoreProjectBtn').disabled);
    await next.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await next.reload();
    await restore(next);
    await next.waitForFunction(() => window.__bead && __bead.cells);
    assert.equal(await next.evaluate(() => __bead.cellEdits.size), 2);

    // Denied storage must report the problem without preventing image processing.
    const denied = await context.newPage();
    await denied.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
    await denied.goto('http://localhost:5173');
    await denied.setInputFiles('#fileInput', { name: 'fallback.svg', mimeType: 'image/svg+xml', buffer: image });
    await denied.waitForFunction(() => window.__bead && __bead.cells);
    assert.match(await denied.locator('#projectStatus').textContent(), /无法读取/);

    const full = await context.newPage();
    await full.addInitScript(() => {
      IDBObjectStore.prototype.put = function () { throw new DOMException('Full', 'QuotaExceededError'); };
    });
    await full.goto('http://localhost:5173');
    await restore(full);
    await full.waitForFunction(() => window.__bead && __bead.cells);
    await full.selectOption('#outputAxis', 'row');
    await full.waitForFunction(() => document.getElementById('projectStatus').textContent.includes('存档失败'));
    // The failed transaction must leave the previous valid draft recoverable.
    const intact = await context.newPage();
    await intact.goto('http://localhost:5173');
    await restore(intact);
    await intact.waitForFunction(() => window.__bead && __bead.cells);
    assert.equal(await intact.evaluate(() => __bead.cellEdits.size), 2);
    assert.deepEqual(errors, []);
    console.log('PASS: blank reload, manual restore, exact recovery, open editor, undo/redo, cancel/done, both modes, new tab, denied/full storage');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

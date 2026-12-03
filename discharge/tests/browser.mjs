import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boardRules, SAVE_KEY } from '../investigation.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright');
const engine = process.env.BROWSER_ENGINE === 'webkit' ? webkit : chromium;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const uri = new URL(req.url, 'http://127.0.0.1').pathname;
  const path = resolve(root, '.' + uri + (uri.endsWith('/') ? 'index.html' : ''));
  if (!path.startsWith(root.endsWith('/') ? root : root + '/')) return res.writeHead(403).end();
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = `http://127.0.0.1:${server.address().port}/discharge/`;
let browser;
const errors = [];
const selector = (type, value, slot) => `[data-action="${type}"]` +
  (value === undefined ? '' : `[data-value="${value}"]`) + (slot === undefined ? '' : `[data-slot="${slot}"]`);
const click = (page, type, value, slot) => page.locator(selector(type, value, slot)).last().click();
const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
const readStatus = page => page.locator('#story-status').textContent();

async function setUp(page, level, horror) {
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.url()); });
  assert.equal((await page.goto(url)).status(), 200);
  assert.match(await page.locator('#interaction').innerText(), /student nurse.*Observation Four.*R. Vale.*00:13/s);
  await page.locator('#complexity').selectOption(level);
  await page.locator('#open-settings').click();
  await page.locator('#horror-intensity').selectOption(horror);
  await page.locator('#scares-enabled').check();
  await page.locator('#assistance').selectOption('quiet');
  await page.keyboard.press('Escape');
  await page.locator('#settings-dialog').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'open-settings');
  await click(page, 'start');
  await page.getByRole('button', { name: /Assignment & journal/ }).click();
  assert.match(await page.locator('#journal-assignment').innerText(), /Verify that entry/);
  await page.getByRole('button', { name: 'Close journal' }).click();
  assert.equal((await stored(page)).settings.complexity, level);
  assert.equal(await page.locator(selector('help')).count(), 0);
}

async function finishBoard(page, kind, level, skip = []) {
  for (const { id, need } of boardRules(kind, level)) {
    for (const evidence of need.filter(key => !skip.includes(key))) await click(page, 'board-link', evidence, id);
  }
  await click(page, 'board-submit');
}

async function conclude(page, ending) {
  await click(page, 'room', 'observation');
  if (!(await stored(page)).found.includes('census')) await click(page, 'inspect', 'printer');
  await click(page, 'board-open', 'institutional');
  await finishBoard(page, 'institutional', (await stored(page)).settings.complexity);
  assert.equal((await stored(page)).solved.institutional, true);
  await click(page, 'room', 'observation');
  await click(page, 'disclose', ending);
  assert.equal(await page.getByRole('heading', { name: '004', exact: true }).count(), 0);
  await page.reload();
  await click(page, 'reveal');
  assert.equal((await page.getByRole('heading', { name: '004', exact: true }).textContent()).trim(), '004');
  assert.equal((await stored(page)).disclosure, ending);
  await page.reload();
  assert.equal((await stored(page)).ended, true);
}

async function civilian(page) {
  await setUp(page, 'civilian', 'full');
  await click(page, 'inspect', 'carbon');
  const margin = page.locator('.inspection details');
  assert.equal(await margin.locator('p').isVisible(), false);
  await margin.locator('summary').tap();
  assert.match(await margin.innerText(), /My sister’s bringing my blue cup/);
  await page.getByRole('button', { name: 'Inspect Privacy blind' }).tap();
  assert.match(await page.locator('.inspection').textContent(), /cup/);
  assert.equal(await page.locator(selector('escalate')).count(), 1);
  await click(page, 'room', 'records');
  await click(page, 'inspect', 'relay');
  await click(page, 'relay-frame', '0013');
  await click(page, 'relay-channel', 'central');
  await click(page, 'certify');
  assert.match(await readStatus(page), /Compare both/);
  await click(page, 'relay-channel', 'local');
  await click(page, 'certify');
  await click(page, 'room', 'station');
  assert.match(await page.locator('#atmosphere').textContent(), /no sound/);
  await click(page, 'room', 'treatment');
  await click(page, 'inspect', 'fixture');
  await click(page, 'fixture-select', 'live');
  await click(page, 'fixture-test');
  await click(page, 'fixture-select', 'effect');
  await click(page, 'fixture-test');
  assert.equal(await page.locator('#scene.afterimage').count(), 1);
  await click(page, 'inspect', 'sleeve');
  await click(page, 'room', 'observation');
  await click(page, 'inspect', 'patient');
  assert.match(await page.locator('.inspection').textContent(), /so you’d hear/);
  await click(page, 'escalate');
  await click(page, 'board-open', 'clinical');
  await finishBoard(page, 'clinical', 'civilian', ['stale', 'medication']);
  assert.match(await readStatus(page), /unexplained/);
  await page.reload();
  assert.deepEqual((await stored(page)).board.clinical.change, ['bedside']);
  await click(page, 'board-link', 'stale', 'breathing');
  await click(page, 'board-link', 'medication', 'context');
  await click(page, 'board-submit');
  assert.match(await readStatus(page), /fresh observation/);
  await click(page, 'room', 'observation');
  await click(page, 'reassess');
  await click(page, 'board-open', 'clinical');
  await click(page, 'board-submit');
  assert.match(await readStatus(page), /cause remains unresolved/);
  assert.equal((await stored(page)).solved.institutional, false);
  await conclude(page, 'witness');
  const width = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  assert.equal(width, true, 'No horizontal overflow');
}

async function nursing(page) {
  await setUp(page, 'nursing', 'off');
  await click(page, 'room', 'observation');
  await click(page, 'escalate');
  assert.equal((await stored(page)).patient, 'acknowledged');
  await click(page, 'inspect', 'patient');
  assert.match(await page.locator('.inspection').textContent(), /8\/min/);
  await click(page, 'reassess');
  await click(page, 'inspect', 'pocket');
  await click(page, 'reconcile-medication');
  await click(page, 'inspect', 'monitor');
  await click(page, 'read-service');
  assert.equal(await page.locator('#scene.afterimage').count(), 0);
  await click(page, 'inspect', 'printer');
  await click(page, 'recover-records');
  await click(page, 'certify');
  await click(page, 'board-open', 'clinical');
  await finishBoard(page, 'clinical', 'nursing', ['oxygen']);
  assert.equal((await stored(page)).solved.clinical, false);
  await click(page, 'board-link', 'oxygen', 'breathing');
  await click(page, 'board-submit');
  assert.equal((await stored(page)).solved.clinical, true);
  await page.locator('#open-journal').click();
  assert.match(await page.locator('#journal-entries').textContent(), /12\/min/);
  await page.keyboard.press('Escape');
  await page.locator('#journal-dialog').waitFor({ state: 'hidden' });
  await conclude(page, 'archive');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ward13.academic'))), []);
}

try {
  browser = await engine.launch({
    ...(engine === chromium && { args: ['--no-sandbox'], executablePath: process.env.CHROMIUM_PATH }),
  });
  const mobile = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await civilian(mobile);
  const nursingMobile = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await nursing(nursingMobile);
  assert.deepEqual(errors, []);
  console.log(`PASS (${engine.name()}): both presets and endings, recovery, independent settings, focus and save/resume.`);
} finally {
  await browser?.close();
  server.close();
}

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {extname, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const {chromium, webkit} = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
  : 'playwright');
const browserType = process.env.BROWSER_ENGINE === 'webkit' ? webkit : chromium;
const contentTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg'
};

async function serve(request, response) {
  const entry = new URL(request.url, 'http://127.0.0.1').pathname;
  const pathname = resolve(root, `.${entry}${entry.endsWith('/') ? 'index.html' : ''}`);
  if (!pathname.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(pathname);
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(pathname)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    }).end(body);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}

const server = createServer(serve);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = `http://127.0.0.1:${server.address().port}/academic/`;
const errors = [];
let browser;

function observe(page) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  page.setDefaultTimeout(7_000);
}

async function gotoAcademic(page) {
  const response = await page.goto(url, {waitUntil: 'domcontentloaded'});
  assert.equal(response?.status(), 200);
  try {
    await page.locator('#start-session').waitFor();
  } catch (error) {
    throw new Error(`Study desk did not start: ${(await page.locator('body').innerText()).slice(0, 1000)}`, {cause: error});
  }
}

async function downloadJson(page, selector) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(selector).click()
  ]);
  assert.match(download.suggestedFilename(), /\.json$/i);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function importJson(page, selector, filename, data) {
  await page.locator(selector).setInputFiles({
    name: filename,
    mimeType: 'application/json',
    buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))
  });
}

async function assertFocusWithin(page, dialog) {
  assert.equal(await page.locator(dialog).evaluate(element => element.contains(document.activeElement)), true);
}

async function verifySettings(page) {
  const dialog = page.locator('#settings-dialog');
  await page.locator('#open-settings').focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  await assertFocusWithin(page, '#settings-dialog');
  for (let step = 0; step < 12; step++) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => (
      document.activeElement === document.body ||
        document.querySelector('#settings-dialog').contains(document.activeElement)
    )), true, 'Tab must not reach controls in the background');
  }
  await page.locator('#voice-enabled').check();
  await page.locator('#scares-enabled').uncheck();
  await page.locator('#horror-intensity').selectOption('off');
  await page.locator('#preview-scare').click();
  assert.equal(await page.locator('#scare-overlay').isVisible(), false);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state: 'hidden'});
  assert.equal(await page.locator('#open-settings').evaluate(element => element === document.activeElement), true);
  await gotoAcademic(page);
  await page.locator('#open-settings').click();
  assert.equal(await page.locator('#voice-enabled').isChecked(), true);
  assert.equal(await page.locator('#scares-enabled').isChecked(), false);
  assert.equal(await page.locator('#horror-intensity').inputValue(), 'off');
  await page.locator('#voice-enabled').uncheck();
  await page.keyboard.press('Escape');
}

async function verifyJournal(page) {
  await page.locator('#open-journal').focus();
  await page.keyboard.press('Enter');
  await page.locator('#journal-dialog').waitFor();
  await assertFocusWithin(page, '#journal-dialog');
  const contents = await page.locator('#journal-content').innerText();
  await page.keyboard.press('Escape');
  await page.locator('#journal-dialog').waitFor({state: 'hidden'});
  assert.equal(await page.locator('#open-journal').evaluate(element => element === document.activeElement), true);
  return contents;
}

async function chooseAnswers(page, questions, {correct = true, confidence = 'confident'} = {}) {
  const form = page.locator('#quiz-form');
  await form.waitFor();
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  const content = normalize(await page.locator('#main-view').innerText());
  const question = questions.find(item => (
    item.clinicalStem && content.includes(normalize(item.clinicalStem))
  )) || questions.find(item => item.title && content.includes(normalize(item.title)));
  assert.ok(question, `Ready question must be present in the authored data: ${content.slice(0, 300)}`);
  const useCorrect = typeof correct === 'function' ? correct(question) : correct;
  const answers = useCorrect
    ? question.correctChoices
    : [question.choices.findIndex((_, index) => !question.correctChoices.includes(index))];
  for (const input of await form.locator('input[type="checkbox"][name="answers"]:checked').all()) {
    await input.uncheck();
  }
  for (const answer of answers) {
    const input = form.locator(`input[name="answers"][value="c${answer}"]`);
    await input.check();
  }
  await page.locator('#confidence').selectOption(confidence);
  await page.locator('#reasoning').fill('Browser smoke fixture explanation supplied with this response.');
  await page.locator('#submit-answer').click();
  return question;
}

async function startSession(page, mode, length) {
  await page.locator('#mode').selectOption(mode);
  if (length !== undefined) await page.locator('#session-length').fill(String(length));
  await page.locator('#start-session').click();
}

async function ensureNoOverflow(page) {
  const dimensions = await page.evaluate(() => {
    const {scrollWidth: content, clientWidth: viewport} = document.documentElement;
    if (content <= viewport + 1) return {content, viewport};
    const overflowing = [...document.body.querySelectorAll('*')].map(element => ({
      element: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}`,
      right: Math.round(element.getBoundingClientRect().right),
      spill: element.scrollWidth - element.clientWidth
    })).filter(item => item.right > viewport + 1 || item.spill > 1).slice(0, 15);
    return {content, viewport, overflowing};
  });
  assert.ok(dimensions.content <= dimensions.viewport + 1, `Horizontal overflow ${JSON.stringify(dimensions)}`);
}

async function guideAndResume(page, questions) {
  await startSession(page, 'guided', 2);
  await page.locator('#quiz-form').waitFor();
  const before = await page.locator('#quiz-form').innerText();
  await gotoAcademic(page);
  await page.locator('#resume-session').click();
  const after = await page.locator('#quiz-form').innerText();
  assert.equal(after, before, 'Resume must restore the same question and choice order');
  await chooseAnswers(page, questions, {correct: false, confidence: 'guess'});
  await page.locator('#answer-feedback').filter({hasText: /review and try again/i}).waitFor();
  assert.equal(await page.locator('#answer-feedback').evaluate(element => element === document.activeElement), true);
  const first = await chooseAnswers(page, questions);
  await page.locator('#next-question').click();
  const second = await chooseAnswers(page, questions);
  assert.notEqual(second.id, first.id, 'No duplicate questions within a short guided run');
  await page.locator('#next-question, #finish-session').click();
  await page.locator('#export-results').waitFor();
  const report = await downloadJson(page, '#export-results');
  assert.equal(report.lastSession.firstCorrect, 1);
  assert.equal(report.lastSession.firstAttempts, 2);
  assert.equal(report.lastSession.answers.length, 3);
  await page.locator('#home-button').click();
}

async function solveSequence(page, puzzle, {start = 0} = {}) {
  for (const step of puzzle.answer.slice(start)) {
    await page.locator(`#puzzle-form [data-puzzle-step="${step}"]`).tap();
  }
}

async function verifyStory(page, pack, campaignRoom) {
  const roomCount = 7;
  await startSession(page, 'story', roomCount);
  for (let index = 0; index < roomCount; index++) {
    const room = campaignRoom(index, roomCount);
    await page.locator('#room-name').filter({hasText: room.title}).waitFor();
    if (room.puzzle && index === 0) {
      const first = room.puzzle.answer[0];
      await page.locator(`#puzzle-form [data-puzzle-step="${first}"]`).focus();
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.locator('#puzzle-order li').allTextContents(), [room.puzzle.steps[first]]);
      await gotoAcademic(page);
      await page.locator('#resume-session').click();
      assert.deepEqual(await page.locator('#puzzle-order li').allTextContents(), [room.puzzle.steps[first]]);
      assert.equal(await page.locator(`#puzzle-form [data-puzzle-step="${first}"]`).isDisabled(), true);
      await solveSequence(page, room.puzzle, {start: 1});
    } else if (room.puzzle) {
      await page.locator('#puzzle-alternative').tap();
    }
    await page.locator('#begin-chapter').tap();
    assert.equal(await page.locator('#scare-overlay').isVisible(), false);
    await chooseAnswers(page, pack.challenges);
    await page.locator('#next-question').tap();
    await ensureNoOverflow(page);
  }
  await page.locator('#disclose-records').tap();
  assert.match(await page.locator('#story-ending').innerText(), /independent safety team/);
  const report = await downloadJson(page, '#export-results');
  assert.equal(report.lastSession.mode, 'story');
  assert.equal(report.lastSession.planned, roomCount);
  assert.equal(report.lastSession.firstCorrect, roomCount);
  assert.ok(report.rewards.tickets >= roomCount);
  const journal = await verifyJournal(page);
  assert.match(journal, /Admission wristband/);
  assert.match(journal, /Read-only archive key/);
  await page.locator('#home-button').click();
}

async function verifyPatientCase(page, pack) {
  const patient = pack.cases.find(item => Array.isArray(item.steps.find(step => step.id === item.start).success));
  assert.ok(patient, 'At least one integrated case must offer an alternative next step');
  await page.getByText('Sequential patient cases', {exact: true}).click();
  await page.locator(`[data-case="${patient.id}"]`).click();
  const questions = new Map(pack.challenges.map(item => [item.id, item]));
  let id = patient.start;
  for (let depth = 0; depth < patient.steps.length && id !== 'complete'; depth++) {
    const step = patient.steps.find(item => item.id === id);
    if (step.patientState) {
      assert.match(await page.locator('#main-view').innerText(), /Simulated patient status/);
    }
    await chooseAnswers(page, [questions.get(step.challengeId)]);
    if (Array.isArray(step.success)) {
      for (const destination of step.success) {
        assert.equal(await page.locator(`[data-next-step="${destination}"]`).isVisible(), true);
      }
      id = step.success.at(-1);
      await page.locator(`[data-next-step="${id}"]`).click();
    } else {
      id = step.success;
      await page.locator('#next-question').click();
    }
  }
  assert.equal(id, 'complete');
  const report = await downloadJson(page, '#export-results');
  assert.equal(report.lastSession.kind, 'case');
  assert.ok(report.lastSession.firstCorrect >= 2);
  await page.locator('#home-button').click();
}

async function verifyClinicalPuzzle(page, pack) {
  const puzzle = pack.puzzles[0];
  const [firstItem, ...remaining] = puzzle.items;
  await page.getByText('Interactive clinical puzzles', {exact: true}).click();
  await page.locator(`[data-clinical-puzzle="${puzzle.id}"]`).tap();
  const assign = async (item, group = item.group) => {
    await page.locator(`[data-evidence="${item.id}"]`).tap();
    await page.locator(`[data-group="${group}"]`).tap();
  };
  await assign(firstItem);
  await gotoAcademic(page);
  await page.locator('#resume-session').tap();
  const firstGroup = puzzle.groups.find(item => item.id === firstItem.group);
  assert.ok((await page.locator(`[data-evidence="${firstItem.id}"]`).innerText()).includes(firstGroup.label));
  const lastItem = remaining.pop();
  for (const item of remaining) await assign(item);
  await assign(lastItem, puzzle.groups.find(item => item.id !== lastItem.group).id);
  await page.locator('#check-clinical-puzzle').tap();
  await page.locator('#puzzle-feedback').filter({hasText: /recheck/i}).waitFor();
  await assign(lastItem);
  await page.locator('#check-clinical-puzzle').tap();
  await page.locator('#finish-clinical-puzzle').tap();
  const report = await downloadJson(page, '#export-results');
  assert.equal(report.lastSession.kind, 'clinical-puzzle');
  assert.ok(report.rewards.collectibles.includes(`clinical-puzzle-${puzzle.id}`));
  await gotoAcademic(page);
  await page.locator('#review-report').tap();
  const persisted = await downloadJson(page, '#export-results');
  assert.deepEqual(persisted.rewards, report.rewards);
}

const importFixture = {
  schemaVersion: 1,
  id: 'qa-import',
  version: 1,
  title: 'Local import smoke fixture',
  description: 'Synthetic metadata used to verify local imports. This fixture is not a course resource.',
  topics: [{id: 'example', label: 'Local module'}],
  challenges: [
    fixtureQuestion('verified-item', 'Eligible test item', 'verified', true),
    fixtureQuestion('verified-second', 'Second eligible item', 'verified', true),
    fixtureQuestion('provisional-item', 'Provisional test item', 'provisional', true),
    fixtureQuestion('non-exam-item', 'Non-exam test item', 'verified', false)
  ]
};

function fixtureQuestion(id, title, verification, examRelevant) {
  return {
    id, title, verification, examRelevant,
    topicId: 'example', subdomain: 'Testing', concept: id,
    objective: 'Exercise the browser import and eligibility filters.', difficulty: 1,
    clinicalStem: `Choose the first option for ${title}.`,
    choices: ['This is the requested first option.', 'This is the second option.'],
    correctChoices: [0], rationale: 'The fixture designates option one as correct.',
    references: ['Synthetic browser QA fixture; verified is a filter test value only.']
  };
}

async function verifyImportAndExam(page) {
  await startSession(page, 'exam', 1);
  await page.locator('#notice').filter({hasText: /no eligible verified questions/i}).waitFor();
  assert.equal(await page.locator('#quiz-form').isVisible(), false);
  await importJson(page, '#content-import', 'malformed.json', '{broken');
  await page.locator('#notice').filter({hasText: /json|invalid|error/i}).waitFor();
  await importJson(page, '#content-import', 'fixture.json', importFixture);
  await page.locator(`#pack option[value="${importFixture.id}"]`).waitFor({state: 'attached'});
  await page.locator('#pack').selectOption(importFixture.id);
  await importJson(page, '#blueprint-import', 'blueprint.json', {
    id: 'qa-blueprint', title: 'Browser QA blueprint', length: 2,
    topics: ['example'], formats: ['single'], weights: {example: 2}
  });
  await page.locator('#notice').filter({hasText: /blueprint/i}).waitFor();
  assert.equal(await page.locator('#include-provisional').isDisabled(), true);
  await startSession(page, 'exam');
  const correct = question => question.id === 'verified-item';
  const first = await chooseAnswers(page, importFixture.challenges, {correct});
  assert.doesNotMatch(await page.locator('#main-view').innerText(), /fixture designates option one/i);
  const second = await chooseAnswers(page, importFixture.challenges, {correct});
  assert.deepEqual([first.id, second.id].sort(), ['verified-item', 'verified-second']);
  const firstReport = await downloadJson(page, '#export-results');
  assert.equal(firstReport.packId, importFixture.id);
  assert.equal(firstReport.summary.firstAttemptCorrect, 1);
  assert.ok(firstReport.rewards.xp > 0);
  const incorrect = firstReport.lastSession.answers.find(item => !item.correct);
  assert.equal(incorrect.correctChoices[0], importFixture.challenges[1].choices[0]);
  assert.equal(incorrect.rationale, importFixture.challenges[1].rationale);
  await page.locator('#home-button').click();

  const update = structuredClone(importFixture);
  update.version = 2;
  update.challenges[0].rationale += ' Compatible wording update.';
  await importJson(page, '#content-import', 'fixture-v2.json', update);
  await page.locator('#notice').filter({hasText: /import|update/i}).waitFor();
  await gotoAcademic(page);
  await page.locator('#pack').selectOption(importFixture.id);
  await page.locator('#review-report').click();
  const savedReport = await downloadJson(page, '#export-results');
  assert.equal(savedReport.packVersion, 2);
  assert.equal(savedReport.summary.firstAttemptCorrect, 1);
  assert.deepEqual(savedReport.rewards, firstReport.rewards);
}

async function verifyUnavailableStarter(page) {
  await page.route('**/packs/general-nursing.json', route => route.abort());
  assert.equal((await page.goto(url)).status(), 200);
  await page.locator('#notice').filter({hasText: /starter materials unavailable/i}).waitFor();
  assert.equal(await page.locator('#start-session').isVisible(), false);
  await importJson(page, '#content-import', 'fallback-module.json', importFixture);
  await page.locator('#start-session').waitFor();
  assert.equal(await page.locator('#pack').inputValue(), importFixture.id);
}

async function run() {
  const {campaignRoom} = await import('../campaign.js');
  const mainPack = JSON.parse(await readFile(new URL('../packs/general-nursing.json', import.meta.url), 'utf8'));
  browser = await browserType.launch({
    headless: true,
    ...(browserType === chromium && {
      args: ['--no-sandbox'],
      ...(process.env.CHROMIUM_PATH && {executablePath: process.env.CHROMIUM_PATH})
    }),
  });
  const mobile = await browser.newPage({
    viewport: {width: 390, height: 844}, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', acceptDownloads: true
  });
  observe(mobile);
  await gotoAcademic(mobile);
  await ensureNoOverflow(mobile);
  await verifySettings(mobile);
  await guideAndResume(mobile, mainPack.challenges);
  await verifyStory(mobile, mainPack, campaignRoom);
  await verifyPatientCase(mobile, mainPack);
  await verifyClinicalPuzzle(mobile, mainPack);

  const desktop = await browser.newPage({viewport: {width: 1280, height: 800}, acceptDownloads: true});
  observe(desktop);
  await gotoAcademic(desktop);
  await verifyImportAndExam(desktop);

  const missingContent = await browser.newPage({viewport: {width: 1024, height: 768}});
  observe(missingContent);
  await verifyUnavailableStarter(missingContent);

  assert.deepEqual(errors, [], 'No application exceptions or missing assets');
  console.log(`PASS (${browserType.name()}): phone viewport and desktop, keyboard focus, reload, campaign, patient case, clinical puzzle, local imports, exam eligibility, rewards and JSON reports.`);
}

try {
  await run();
} catch (error) {
  for (const message of errors) console.error(message);
  throw error;
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

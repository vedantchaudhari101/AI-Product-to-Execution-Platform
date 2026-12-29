// Browser walkthrough of the Phase 1 workflow against the scripted test provider
// (backend/tests/e2e/server-with-test-provider.ts). See backend/tests/e2e/README.md.
const path = require('node:path');
const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const SHOTS = process.env.SHOTS_DIR || 'screenshots';
const DOCX = process.env.DOCX_PATH || path.join(__dirname, '..', 'backend', 'tests', 'files', 'requirements.docx');
const shot = (page, name, full = false) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 960 } });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { process.stdout.write(`- ${name} ... `); await fn(); console.log('ok'); };
  const email = `pm${Date.now()}@example.com`;
  const panelTab = (name) => page.getByRole('tablist', { name: 'Workspace panel' }).getByRole('tab', { name: new RegExp(name) });
  const dialog = () => page.getByRole('dialog');
  const reviewAndAccept = async (shotName) => {
    await page.getByRole('button', { name: 'Review changes' }).first().click({ timeout: 20000 });
    await dialog().getByRole('button', { name: /Accept changes/ }).waitFor();
    await page.waitForTimeout(400);
    if (shotName) await shot(page, shotName);
    await dialog().getByRole('button', { name: /Accept changes/ }).click();
    await page.getByText(/Changes accepted\. Saved as version/).waitFor();
  };

  try {
    await step('register + create organization', async () => {
      await page.goto(`${BASE}/register`);
      await page.fill('#name', 'Priya Manager');
      await page.fill('#email', email);
      await page.fill('#password', 'Password123');
      await page.click('button[type=submit]');
      await page.waitForURL('**/onboarding');
      await page.fill('#org-name', 'Acme Product Studio');
      await page.click('button[type=submit]');
      await page.waitForURL(BASE + '/');
      await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Priya/ }).waitFor();
    });

    await step('create project', async () => {
      await page.getByRole('link', { name: 'New project' }).first().click();
      await page.fill('#p-name', 'FoodDash');
      await page.fill('#p-desc', 'Food delivery MVP');
      await page.click('button[type=submit]');
      await page.waitForURL('**/brief');
    });

    await step('brief: combine notes with an uploaded DOCX', async () => {
      await page.getByRole('radio', { name: /Combine both/ }).click();
      await page.getByTestId('document-input').setInputFiles(DOCX);
      await page.getByText('requirements.docx').first().waitFor();
      await page.getByText(/Ready|words|characters/).first().waitFor({ timeout: 15000 });
      await page.fill('#b-desc', 'A food delivery application for one city. Customers browse restaurants, order, pay online and track delivery. See the attached requirements document.');
      await page.fill('#b-audience', 'Urban customers and partner restaurants');
      await page.waitForTimeout(300);
      await shot(page, '01-brief-with-upload', true);
    });

    await step('upload validation rejects an unsupported file', async () => {
      await page.getByTestId('document-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
      await page.getByText(/PDF, DOC or DOCX|not supported|Unsupported/i).first().waitFor();
    });

    await step('submit -> generating -> workspace', async () => {
      await page.getByRole('button', { name: /Submit and generate PRD/ }).click();
      await page.waitForURL('**/prd');
      await page.getByText('The AI is writing your PRD').waitFor();
      await page.getByRole('progressbar', { name: 'PRD generation progress' }).waitFor();
      await page.waitForTimeout(1500);
      await shot(page, '02-generating');
      await page.getByRole('heading', { name: /Product Requirements/ }).first().waitFor({ timeout: 90000 });
      await page.locator('text=FR-001 >> visible=true').first().waitFor();
      await page.waitForTimeout(600);
      await shot(page, '03-workspace');
    });

    await step('TOC navigation scrolls to a section', async () => {
      await page.getByRole('navigation', { name: /Contents|Sections|PRD sections/i }).getByText(/User stories/).first().click();
      await page.waitForTimeout(700);
      await shot(page, '04-toc-user-stories');
    });

    await step('user journeys and workflows', async () => {
      const toc = page.getByRole('navigation', { name: /PRD sections/i });
      await toc.getByText('User journeys', { exact: true }).click();
      await page.waitForTimeout(800);
      await shot(page, '04b-journeys');
      await page.getByRole('tab', { name: /UJ-02/ }).click();
      await page.getByText('The kitchen is too busy').waitFor();
      await toc.getByText(/Workflows and decision points/).click();
      await page.waitForTimeout(800);
      await page.getByText('Is the order still valid?', { exact: true }).waitFor();
      await shot(page, '04c-workflows');
      await page.getByText('Payment result', { exact: true }).hover();
      await page.waitForTimeout(400);
      await shot(page, '04d-workflow-hover');
    });

    await step('scope lives in assumptions (no separate in/out of scope sections)', async () => {
      const toc = page.getByRole('navigation', { name: /PRD sections/i });
      if (await toc.getByText(/In scope|Out of scope/).count()) throw new Error('in/out of scope section still in the contents');
      await toc.getByText('Product scope', { exact: true }).click();
      await page.waitForTimeout(700);
      await shot(page, '04e-scope-summary');
      await page.getByRole('button', { name: /3 in scope · 2 out of scope/ }).click();
      await page.getByRole('region', { name: 'In scope for this release' }).waitFor();
      await page.getByRole('region', { name: /Out of scope/ }).getByText(/Native iOS and Android apps/).waitFor();
      await page.waitForTimeout(400);
      await shot(page, '04f-assumptions-scope');
    });

    await step('assumptions: confirm, reject with note', async () => {
      await panelTab('Assumptions').click();
      await page.getByRole('checkbox', { name: /Confirm assumption: Customers must register/ }).click();
      await page.getByText(/1 confirmed|Confirmed/).first().waitFor();
      const a2 = page.locator('li', { hasText: 'Restaurants use their own delivery riders' }).first();
      await a2.getByRole('button', { name: /Reject/ }).click();
      await a2.getByRole('button', { name: /Add note|Edit note/ }).click();
      await a2.locator('textarea').fill('We will run our own rider fleet from day one.');
      await a2.getByRole('button', { name: 'Save note' }).click();
      await page.getByText('Note saved').waitFor();
      await page.waitForTimeout(400);
      await shot(page, '05-assumptions');
      await page.getByRole('tab', { name: /Rejected/ }).click();
      await page.getByTestId('assumption-A-02').waitFor();
      if (await page.getByTestId('assumption-A-01').count()) throw new Error('rejected filter shows a confirmed assumption');
      await shot(page, '05b-assumptions-rejected-filter');
      await page.getByRole('tab', { name: /^All \(/ }).click();
    });

    await step('focused views: assumptions board and recommendations', async () => {
      const views = page.getByRole('navigation', { name: 'PRD views' });
      await views.getByRole('button', { name: /Assumptions/ }).click();
      await page.getByRole('heading', { name: '7 left to review' }).waitFor();
      await page.getByTestId('assumption-A-02').waitFor();
      await page.waitForTimeout(800);
      await shot(page, '05c-assumptions-board', true);
      await views.getByRole('button', { name: /Recommendations/ }).click();
      await page.getByRole('heading', { name: 'What to ship first' }).waitFor();
      await page.waitForTimeout(800);
      await shot(page, '05d-recommendations', true);
      await page.getByRole('button', { name: 'Apply with AI' }).first().click();
      if (!/^Apply recommendation MVP-01/.test(await page.inputValue('#refine-prompt'))) throw new Error('recommendation not handed to the assistant');
      await page.getByRole('button', { name: 'Online payment', exact: true }).click();
      await page.locator('[id="req-FR-004"], [id^="req-FR"]').first().waitFor();
      if (page.url().includes('view=')) throw new Error('requirement link did not return to the document');
    });

    await step('background: running, pausable, pause is remembered', async () => {
      const bg = page.locator('[data-live-blueprint]');
      if ((await bg.getAttribute('data-live-blueprint')) !== 'running') throw new Error('background not running');
      await page.getByRole('button', { name: 'Background motion' }).click();
      await page.reload();
      await page.locator('[data-live-blueprint=still]').waitFor();
      await page.getByRole('button', { name: 'Background motion' }).click();
      await page.locator('[data-live-blueprint=running]').waitFor();
    });

    await step('assumption decisions persist after reload', async () => {
      await page.reload();
      await page.getByRole('heading', { name: /Product Requirements/ }).first().waitFor();
      await panelTab('Assumptions').click();
      await page.getByTestId('assumption-A-02').getByText(/rider fleet from day one/).waitFor();
      const box = page.getByRole('checkbox', { name: /Confirm assumption: Customers must register/ });
      if ((await box.getAttribute('aria-checked')) !== 'true') throw new Error('confirmed state not persisted');
    });

    await step('questions: required check, save one, answer the rest', async () => {
      await panelTab('Questions').click();
      await page.getByRole('button', { name: /Update PRD with answers and decisions/ }).click();
      await page.getByText('Answer the required questions first').waitFor();
      await page.getByRole('radiogroup', { name: /payment provider/ }).getByText('Razorpay').click();
      await page.locator('li', { hasText: 'Which payment provider' }).getByRole('button', { name: 'Save answer' }).click();
      await page.getByText('Saved').first().waitFor();
      const methods = page.locator('li', { hasText: 'Which payment methods' });
      await methods.getByText('Cards', { exact: true }).click();
      await methods.getByText('UPI', { exact: true }).click();
      await page.getByLabel('Answer to Q-03').fill('Our own rider fleet of about 40 riders.');
      await page.getByText(/unsaved answer/).waitFor();
      await page.waitForTimeout(300);
      await shot(page, '06-questions');
    });

    await step('submit answers -> proposal -> diff -> accept (v2)', async () => {
      await page.getByRole('button', { name: /Update PRD with answers and decisions/ }).click();
      await page.getByText(/Sent to the AI/).waitFor();
      await page.getByText(/The AI is working on|Working/).first().waitFor();
      await shot(page, '07-refining');
      await reviewAndAccept('08-proposal-diff-answers');
      await page.getByText(/v2/).first().waitFor();
    });

    await step('AI prompt refinement: add refunds -> reject first, then accept (v3)', async () => {
      await panelTab('AI assistant').click();
      await page.fill('#refine-prompt', 'Add a refund management module.');
      await page.getByRole('button', { name: 'Send request' }).click();
      await page.getByRole('button', { name: 'Review changes' }).first().click({ timeout: 20000 });
      await dialog().getByRole('button', { name: /^Reject$/ }).click();
      await dialog().getByLabel('Rejection reason').fill('Trying again');
      await dialog().getByRole('button', { name: 'Reject proposal' }).click();
      await page.getByText('Proposal rejected. The PRD is unchanged.').waitFor();
      await page.fill('#refine-prompt', 'Add a refund management module.');
      await page.getByRole('button', { name: 'Send request' }).click();
      await reviewAndAccept('09-proposal-diff-refunds');
      await page.locator('text=Refund requests >> visible=true').first().waitFor();
      await page.waitForTimeout(400);
      await shot(page, '10-assistant-history');
    });

    await step('history: compare and restore', async () => {
      await panelTab('History').click();
      await page.getByRole('button', { name: /Compare with current/ }).first().click();
      await dialog().getByText('Compare versions').waitFor();
      await page.waitForTimeout(600);
      await shot(page, '11-compare');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Restore/ }).last().click();
      await page.getByRole('alertdialog').getByRole('button', { name: /Restore/ }).click();
      await page.getByText(/Restored as version 4/).waitFor();
      await page.waitForTimeout(400);
      await shot(page, '12-history');
    });

    await step('approve PRD', async () => {
      await page.getByRole('button', { name: /^Approve$/ }).first().click();
      await page.getByRole('alertdialog').getByRole('button', { name: /Approve/ }).click();
      await page.getByText(/Approved and read-only/).waitFor();
      await shot(page, '13-approved');
    });

    await step('dashboard', async () => {
      await page.goto(BASE + '/');
      await page.getByRole('heading', { name: /Good/ }).waitFor();
      await page.getByText('FoodDash').first().waitFor();
      await page.waitForTimeout(600);
      await shot(page, '14-dashboard', true);
    });

    await step('dashboard: a station on the delivery line filters the project list', async () => {
      await page.getByRole('button', { name: /^Brief: 0 projects/ }).click();
      await page.getByText('No matching projects').waitFor();
      await page.getByRole('button', { name: /^Brief: 0 projects/ }).click();
      await page.getByRole('link', { name: /FoodDash/ }).last().waitFor();
    });

    await step('settings: profile, password rules, organization', async () => {
      await page.goto(BASE + '/settings');
      await page.getByRole('heading', { name: 'Settings' }).waitFor();
      await page.waitForTimeout(600);
      await shot(page, '14b-settings-profile', true);
      await page.locator('#s-new').fill('abcdefgh');
      await page.getByText('A number', { exact: true }).waitFor();
      await page.locator('#s-new').fill('abcdefg1');
      await page.waitForTimeout(800);
      await shot(page, '14c-settings-password', true);
      await page.locator('#s-new').fill('');
      await page.getByRole('tab', { name: /Organization & members/ }).click();
      await page.getByRole('list', { name: 'Members by role' }).waitFor();
      await page.getByText('You', { exact: true }).waitFor();
      await page.waitForTimeout(500);
      await shot(page, '14d-settings-organization', true);
      await page.goto(BASE + '/');
      await page.getByRole('heading', { name: /Good/ }).waitFor();
    });

    await step('tablet + mobile workspace', async () => {
      const prdUrl = (await page.getByRole('link', { name: /FoodDash/ }).first().getAttribute('href')) || '';
      const projectId = prdUrl.split('/').filter(Boolean)[1];
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.goto(`${BASE}/projects/${projectId}/prd`);
      await page.getByRole('heading', { name: /Product Requirements/ }).first().waitFor();
      await page.waitForTimeout(500);
      await shot(page, '15-tablet-workspace');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await page.getByRole('heading', { name: /Product Requirements/ }).first().waitFor();
      await page.waitForTimeout(500);
      await shot(page, '16-mobile-workspace');
      await page.goto(BASE + '/');
      await page.getByRole('heading', { name: /Good/ }).waitFor();
      await page.waitForTimeout(500);
      await shot(page, '17-mobile-dashboard');
    });

    console.log('\nconsole errors:', errors.length ? errors : 'none');
  } catch (e) {
    console.log('FAILED:', e.message.split('\n').slice(0, 6).join('\n'));
    await shot(page, 'zz-failure', true).catch(() => {});
    console.log('console errors:', errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

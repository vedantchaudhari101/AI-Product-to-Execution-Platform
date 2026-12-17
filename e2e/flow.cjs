const { chromium } = require('playwright-core');
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const shot = (page, name) => page.screenshot({ path: `${process.env.SHOTS_DIR || 'screenshots'}/${name}.png`, fullPage: true });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const step = async (name, fn) => { process.stdout.write(`- ${name} ... `); await fn(); console.log('ok'); };
  const email = `pm${Date.now()}@example.com`;

  try {
    await step('1. register', async () => {
      await page.goto(`${BASE}/register`);
      await shot(page, '01-register');
      await page.fill('#name', 'Priya Manager');
      await page.fill('#email', email);
      await page.fill('#password', 'Password123');
      await page.click('button[type=submit]');
      await page.waitForURL('**/onboarding');
    });
    await step('3. create organization', async () => {
      await shot(page, '02-onboarding');
      await page.fill('#org-name', 'Acme Product Studio');
      await page.click('button[type=submit]');
      await page.waitForURL(BASE + '/');
      await page.getByText('No projects yet').waitFor();
      await shot(page, '03-dashboard-empty');
    });
    await step('2. logout + login', async () => {
      await page.getByText('Priya Manager').first().click();
      await page.getByText('Sign out').click();
      await page.waitForURL('**/login');
      await page.fill('#email', email);
      await page.fill('#password', 'Password123');
      await page.click('button[type=submit]');
      await page.waitForURL(BASE + '/');
    });
    await step('session survives reload (refresh cookie)', async () => {
      await page.reload();
      await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Priya/ }).waitFor();
    });
    await step('4. create project', async () => {
      await page.getByRole('link', { name: 'New project' }).first().click();
      await page.fill('#p-name', 'FoodDash');
      await page.fill('#p-desc', 'Swiggy-style food delivery MVP');
      await page.fill('#p-deadline', '2027-03-01');
      await page.fill('#p-team', '6');
      await shot(page, '04-create-project');
      await page.click('button[type=submit]');
      await page.waitForURL('**/brief');
    });
    await step('5. write brief + save draft', async () => {
      await page.fill('#b-desc', 'I want to build a food delivery application similar to Swiggy. The first version should support customer registration, restaurant listings, food ordering, payments and order tracking.');
      await page.fill('#b-problem', 'Ordering from local restaurants is fragmented and has no live tracking.');
      await page.fill('#b-audience', 'Urban customers and partner restaurants');
      for (const f of ['Customer registration', 'Restaurant listings', 'Food ordering', 'Payments', 'Order tracking']) {
        await page.fill('#b-features', f);
        await page.keyboard.press('Enter');
      }
      await page.fill('#b-constraints', '10 weeks, 6 developers');
      await page.getByRole('button', { name: 'Save draft' }).click();
      await page.getByText('Draft saved').waitFor();
      await shot(page, '05-brief');
      await page.reload();
      await page.locator('#b-desc').waitFor();
      if (!(await page.inputValue('#b-desc')).includes('Swiggy')) throw new Error('draft not persisted');
    });
    await step('6-8. submit -> generate -> validated PRD shown', async () => {
      await page.getByRole('button', { name: /Submit and generate PRD/ }).click();
      await page.waitForURL('**/prd');
      await page.getByText('Drafting your PRD').waitFor();
      await shot(page, '06-generating');
      await page.getByRole('heading', { name: 'FoodDash PRD' }).waitFor({ timeout: 20000 });
    });
    await step('9. view PRD sections', async () => {
      await shot(page, '07-prd-overview');
      await page.getByRole('tab', { name: /User stories/ }).click();
      await page.getByText('As a customer, I want to register').waitFor();
      await shot(page, '08-prd-stories');
      await page.getByRole('tab', { name: /Non-functional/ }).click();
      await page.getByText('Needs confirmation').first().waitFor();
    });
    await step('10. edit PRD + save new version', async () => {
      await page.getByRole('tab', { name: 'Overview' }).click();
      await page.getByRole('button', { name: 'Edit' }).click();
      await page.getByLabel('Summary').fill('Edited: a focused food delivery MVP for one city.');
      await shot(page, '09-prd-editing');
      await page.getByRole('button', { name: 'Save as new version' }).click();
      await page.fill('#change-summary', 'Narrowed scope to one city');
      await page.getByRole('button', { name: 'Save version' }).click();
      await page.getByText('Saved as version 2').waitFor();
      await page.getByText('Edited: a focused food delivery MVP').waitFor();
      await page.getByRole('tab', { name: 'Version history' }).click();
      await page.getByText('Narrowed scope to one city').waitFor();
      await shot(page, '10-history');
    });
    await step('11. approve PRD', async () => {
      await page.getByRole('button', { name: 'Approve PRD' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Approve' }).click();
      await page.getByText('This PRD is approved and read-only').waitFor();
      await shot(page, '11-approved');
    });
    await step('12. dashboard shows correct status', async () => {
      await page.getByRole('link', { name: 'Dashboard' }).click();
      await page.getByRole('heading', { name: /Good/ }).waitFor();
      await page.waitForTimeout(800);
      const text = await page.locator('main').innerText();
      if (!/Active\s*1/.test(text)) throw new Error('active count wrong: ' + text.slice(0, 400));
      if (!/Awaiting PRD approval\s*0/.test(text)) throw new Error('awaiting count wrong');
      if (!text.includes('Approved')) throw new Error('approved badge missing');
      await shot(page, '12-dashboard');
    });
    await step('search + filter', async () => {
      await page.fill('input[aria-label="Search projects"]', 'nothing-matches');
      await page.getByText('No matching projects').waitFor();
      await page.fill('input[aria-label="Search projects"]', 'food');
      await page.getByText('FoodDash').last().waitFor();
    });
    await step('project overview + settings pages render', async () => {
      await page.goto(`${BASE}/projects`);
      await page.getByText('FoodDash').first().click();
      await page.getByText('Planning progress').waitFor();
      await shot(page, '13-project-overview');
      await page.goto(`${BASE}/settings`);
      await page.getByRole('tab', { name: /Organization/ }).click();
      await page.getByText('Join code', { exact: true }).waitFor();
      await shot(page, '14-settings');
    });
    await step('mobile layout', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(BASE + '/');
      await page.getByRole('heading', { name: /Good/ }).waitFor();
      await shot(page, '15-mobile');
    });
    console.log('\nconsole errors:', errors.length ? errors : 'none');
  } catch (e) {
    console.log('FAILED:', e.message);
    await shot(page, 'zz-failure');
    console.log('console errors:', errors);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

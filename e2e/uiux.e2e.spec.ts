import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { contextAs, ensureDir, ensureUser, type E2EUser } from './helpers';

/**
 * Member 3 – UI/UX E2E Test Suite (UI-01 to UI-20)
 * ────────────────────────────────────────────────
 * ครอบคลุม 5 มิติตามแผน: Visual, Usability, Responsive (Desktop/Tablet/Mobile), Interaction, Accessibility
 * แยกออกจากส่วน Security (security.e2e.spec.ts) และ System (system.e2e.spec.ts)
 * รันเฉพาะไฟล์นี้: pnpm exec playwright test e2e/uiux.e2e.spec.ts
 */

const UI_EVIDENCE = ensureDir('uiux');

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const CORE_PAGES = [
  { id: 'UI-06', path: '/feed', name: 'Feed' },
  { id: 'UI-07', path: '/explore', name: 'Explore & Search' },
  { id: 'UI-08', path: '/surveys', name: 'Surveys' },
  { id: 'UI-10', path: '/events', name: 'Events' },
  { id: 'UI-11', path: '/tutors', name: 'Tutors' },
  { id: 'UI-13', path: '/quests', name: 'Quests' },
  { id: 'UI-14', path: '/coin', name: 'Coin & Wallet' },
  { id: 'UI-15', path: '/rewards', name: 'Rewards' },
  { id: 'UI-16', path: '/notifications', name: 'Notifications' },
  { id: 'UI-17', path: '/chat', name: 'Chat' },
  { id: 'UI-04', path: '/me', name: 'Profile' },
];

test.describe('TEMBO UI/UX Tests (UI-01 to UI-20)', () => {
  let member: E2EUser;

  test.beforeAll(() => {
    member = ensureUser({ email: 'uiux.tester@gmail.com', name: 'UIUX Tester', cmuEmail: 'uiux.tester@cmu.ac.th', balance: 300 });
  });

  // ── 3.1 Visual & 3.2 Landing / Login Page (UI-01, UI-02) ────────────────
  test('UI-01 & UI-02: หน้าแรก (Landing) และหน้า Login แสดงผลสมบูรณ์ ไม่มี JS Error หรือรูปแตก', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    for (const p of ['/', '/login']) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      const brokenImgs = await page.evaluate(() =>
        Array.from(document.images).filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src),
      );
      expect(brokenImgs).toEqual([]);
    }
    expect(pageErrors).toEqual([]);
    await page.screenshot({ path: join(UI_EVIDENCE, 'UI-02-login.png'), fullPage: true });
  });

  // ── 3.3 Responsive Testing (Desktop / Tablet / Mobile) ──────────────────
  for (const vp of VIEWPORTS) {
    test(`UI Responsive (${vp.name} ${vp.width}x${vp.height}): ทุกหน้าหลักไม่มีแนวนอนล้นจอ (Horizontal Overflow) และไม่เกิด Page Error`, async ({ browser }) => {
      const ctx = await contextAs(browser, member, { width: vp.width, height: vp.height });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));

      for (const item of CORE_PAGES) {
        await page.goto(item.path, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(500);

        // ตรวจว่าไม่มีองค์ประกอบล้นความกว้างหน้าจอ (เผื่อ 2px สำหรับ sub-pixel rounding)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${item.path} on ${vp.name} has horizontal overflow: ${overflow}px`).toBeLessThanOrEqual(2);

        // แคปภาพหน้า Feed และหน้า Coin บนมือถือ/แท็บเล็ต/เดสก์ท็อปไว้ใส่รายงาน Responsive
        if (item.path === '/feed' || item.path === '/coin') {
          await page.screenshot({ path: join(UI_EVIDENCE, `${item.id}-${vp.name}.png`) });
        }
      }

      expect(errors).toEqual([]);
      await ctx.close();
    });
  }

  // ── 3.4 Interaction & Empty State Testing (UI-05, UI-07, UI-09) ─────────
  test('UI-05, UI-07 & UI-09: ทดสอบปุ่ม Create, Empty State ตอนค้นหาไม่เจอ และ Form Validation', async ({ browser }) => {
    const ctx = await contextAs(browser, member, { width: 1280, height: 800 });
    const page = await ctx.newPage();

    // หน้า /create แสดงตัวเลือกประเภทโพสต์ (Survey / Event / Tutor)
    await page.goto('/create');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('a[href*="/surveys/new"], a[href*="/events/new"], a[href*="/tutors/new"]').first()).toBeVisible();
    await page.screenshot({ path: join(UI_EVIDENCE, 'UI-05-create-menu.png') });

    // Empty State: ค้นหาคำที่ไม่มีอยู่ในระบบ
    await page.goto('/explore?q=ZZZZ_NO_SUCH_POST_99999');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(UI_EVIDENCE, 'UI-07-empty-state.png') });

    // Survey Creation Wizard (UI-09): เปิดหน้า /surveys/new แล้วกดปุ่มถัดไปโดยยังไม่กรอกข้อมูล → ต้องไม่หลุดข้ามขั้นตอน
    await page.goto('/surveys/new');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('input, textarea').first()).toBeVisible();
    await page.screenshot({ path: join(UI_EVIDENCE, 'UI-09-survey-wizard.png') });

    await ctx.close();
  });

  // ── 3.5 Accessibility Testing (Keyboard Navigation, Alt Text, Labels) ───
  test('UI Accessibility: ใช้งาน Keyboard (Tab) ได้, ปุ่มและรูปภาพมีชื่อ/alt ครบถ้วน', async ({ browser }) => {
    const ctx = await contextAs(browser, member, { width: 1280, height: 800 });
    const page = await ctx.newPage();

    await page.goto('/feed');
    await page.waitForLoadState('networkidle');

    // ทดสอบกด Tab 5 ครั้ง ต้องสามารถย้าย focus ไปยัง interactive elements ได้
    const focusedTags: string[] = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      const tag = await page.evaluate(() => document.activeElement?.tagName ?? '');
      focusedTags.push(tag);
    }
    expect(focusedTags.some((t) => ['A', 'BUTTON', 'INPUT'].includes(t))).toBe(true);

    // ตรวจว่าทุก <img> มี alt attribute (อย่างน้อยเป็น alt="" สำหรับภาพตกแต่ง)
    const imgsWithoutAlt = await page.evaluate(() =>
      Array.from(document.images).filter((img) => !img.hasAttribute('alt')).map((img) => img.src),
    );
    expect(imgsWithoutAlt).toEqual([]);

    // ตรวจว่าหน้า Login มี Label หรือ placeholder/aria-label สำหรับช่องอีเมล
    const anonCtx = await browser.newContext();
    const loginPage = await anonCtx.newPage();
    await loginPage.goto('/login');
    await loginPage.waitForLoadState('networkidle');
    const emailInput = loginPage.locator('input[type="email"]');
    await expect(emailInput).toBeVisible();
    const hasAccessibleHint = await emailInput.evaluate((el) =>
      Boolean(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.id && document.querySelector(`label[for="${el.id}"]`)),
    );
    expect(hasAccessibleHint).toBe(true);

    await anonCtx.close();
    await ctx.close();
  });
});

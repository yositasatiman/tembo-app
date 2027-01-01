import { test, expect, type Browser, type BrowserContext } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * TEMBO Full-System Security E2E Test Suite (Playwright)
 * ──────────────────────────────────────────────────────
 * ทดสอบความปลอดภัยบนเบราว์เซอร์จริง (Chromium) ตั้งแต่หน้าเว็บ Next.js (localhost:3000)
 * ผ่าน /api/* ไปจนถึง NestJS API และ PostgreSQL พร้อมแคปภาพหลักฐานอัตโนมัติลงโฟลเดอร์ ../evidence/
 *
 * เงื่อนไขก่อนรัน:
 * 1. เปิดระบบด้วย dev-windows.cmd (Docker DB + API :4000 + Web :3000 ทำงานอยู่)
 * 2. รันคำสั่ง: pnpm exec playwright test
 */

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const EVIDENCE_DIR = join(__dirname, '..', '..', 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });

// โหลด JWT_SECRET จาก .env ที่รากของ TemboCMU เพื่อเซ็น access token ให้บัญชีทดสอบโดยไม่ต้องกรอก OTP เอง
function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const raw = readFileSync(join(__dirname, '..', '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* fallback to process.env */ }
  return { ...out, ...process.env } as Record<string, string>;
}

const ENV = loadEnv();
const JWT_SECRET = ENV.JWT_SECRET || 'test-jwt-secret';

/** สร้าง JWT HS256 แบบเดียวกับ @nestjs/jwt สำหรับใส่ Cookie tembo_at ใน Browser Context */
function signAccessToken(userId: string, role: 'MEMBER' | 'ADMIN'): string {
  // access token ต้องผูกกับเซสชันที่ยังไม่ถูกยกเลิก (familyId) — สร้าง/รีเซ็ตเซสชันทดสอบของผู้ใช้นี้
  const fid = `e2e_${userId}`;
  psql(`INSERT INTO "Session" (id, "userId", "familyId", "refreshTokenHash", "expiresAt", "createdAt")
    VALUES ('s_${fid}', '${userId}', '${fid}', 'e2e-${fid}', NOW() + INTERVAL '1 day', NOW())
    ON CONFLICT (id) DO UPDATE SET "revokedAt" = NULL, "expiresAt" = NOW() + INTERVAL '1 day';`);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ sub: userId, role, fid, iat: now, exp: now + 3600 })).toString('base64url');
  const sig = createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

/** รัน SQL สั้น ๆ ผ่าน Docker PostgreSQL (เฉพาะ Local เท่านั้น!) */
function psql(sql: string): string {
  try {
    return execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'tembo', '-d', 'tembo', '-tAc', sql], { cwd: join(__dirname, '..'), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    // ไม่มี Docker (เช่น รันบน Linux ที่ลง PostgreSQL ไว้เอง) → ใช้ psql ในเครื่องกับ DATABASE_URL
    const url = (process.env.DATABASE_URL ?? readEnvVar('DATABASE_URL'))?.split('?')[0];
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !/no configuration file|not found|Cannot connect to the Docker|docker API|docker daemon|docker.sock/i.test(String((e as { stderr?: unknown }).stderr ?? ''))) throw e;
    if (!url) throw e;
    return execFileSync('psql', [url, '-tAc', sql], { encoding: 'utf8' }).trim();
  }
}

function readEnvVar(key: string): string | undefined {
  try {
    const m = readFileSync(join(__dirname, '..', '.env'), 'utf8').match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
    return m?.[1].trim().replace(/^["']|["']$/g, '');
  } catch { return undefined; }
}

interface E2EUser {
  id: string;
  email: string;
  cmuEmail: string | null;
  role: 'MEMBER' | 'ADMIN';
  token: string;
}

/** สร้างหรือดึงบัญชีทดสอบใน Local DB พร้อม Wallet + Coin ตั้งต้น */
function ensureUser(opts: {
  email: string;
  name: string;
  role?: 'MEMBER' | 'ADMIN';
  cmuEmail?: string | null;
  balance?: number;
  discoverable?: boolean;
}): E2EUser {
  const role = opts.role ?? 'MEMBER';
  const balance = opts.balance ?? 500;
  const discoverable = opts.discoverable ?? true;
  const cmuVal = opts.cmuEmail ? `'${opts.cmuEmail}'` : 'NULL';
  const cmuAt = opts.cmuEmail ? 'NOW()' : 'NULL';
  const id = `e2e_${opts.email.split('@')[0].replace(/[^a-z0-9]/gi, '')}`;
  const refCode = id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6).padEnd(6, 'X');

  const dummyHash = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

  psql(`
    INSERT INTO "User" (id, email, "displayName", faculty, "studyYear", interests, role, "referralCode", "cmuEmail", "cmuVerifiedAt", discoverable, "passwordHash", "passwordSetAt", "termsAcceptedAt", "termsVersion", "createdAt", "updatedAt")
    VALUES ('${id}', '${opts.email}', '${opts.name}', 'วิศวกรรมศาสตร์', 4, ARRAY['เทคโนโลยี'], '${role}', '${refCode}', ${cmuVal}, ${cmuAt}, ${discoverable}, '${dummyHash}', NOW(), NOW(), '2026-12-28', NOW(), NOW())
    ON CONFLICT (email) DO UPDATE SET
      "displayName" = EXCLUDED."displayName",
      role = EXCLUDED.role,
      "cmuEmail" = EXCLUDED."cmuEmail",
      "cmuVerifiedAt" = EXCLUDED."cmuVerifiedAt",
      discoverable = EXCLUDED.discoverable,
      "passwordHash" = COALESCE("User"."passwordHash", EXCLUDED."passwordHash"),
      "passwordSetAt" = COALESCE("User"."passwordSetAt", EXCLUDED."passwordSetAt"),
      "termsAcceptedAt" = COALESCE("User"."termsAcceptedAt", NOW()),
      "termsVersion" = '2026-12-28',
      "updatedAt" = NOW();
  `);

  const actualId = psql(`SELECT id FROM "User" WHERE email = '${opts.email}';`);
  const walletId = `w_${actualId}`;
  psql(`
    INSERT INTO "Wallet" (id, kind, "userId", balance, "createdAt")
    VALUES ('${walletId}', 'USER', '${actualId}', ${balance}, NOW())
    ON CONFLICT ("userId") DO UPDATE SET balance = ${balance};
  `);

  return {
    id: actualId,
    email: opts.email,
    cmuEmail: opts.cmuEmail ?? null,
    role,
    token: signAccessToken(actualId, role),
  };
}

/** สร้าง BrowserContext ที่ล็อกอินเป็นผู้ใช้ที่กำหนดแล้ว */
async function contextAs(browser: Browser, user: E2EUser): Promise<BrowserContext> {
  const ctx = await browser.newContext({ baseURL: BASE_URL });
  const url = new URL(BASE_URL);
  await ctx.addCookies([
    {
      name: 'tembo_at',
      value: user.token,
      domain: url.hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: url.protocol === 'https:',
    },
    {
      name: 'tembo_lang',
      value: 'en',
      domain: url.hostname,
      path: '/',
    },
  ]);
  return ctx;
}

const future = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

// ═══════════════════════════════════════════════════════════════════════════
// SUITE: TEMBO FULL-SYSTEM BROWSER SECURITY E2E
// ═══════════════════════════════════════════════════════════════════════════

test.describe('TEMBO Full-System Security E2E (Playwright)', () => {
  let userA: E2EUser; // Attacker / Member ปกติ
  let userB: E2EUser; // Victim / Owner
  let userC: E2EUser; // Unverified Member
  let admin: E2EUser; // Admin

  test.beforeAll(() => {
    userA = ensureUser({ email: 'e2e.attacker@gmail.com', name: 'E2E Attacker', cmuEmail: 'e2e.attacker@cmu.ac.th', balance: 500 });
    userB = ensureUser({ email: 'e2e.victim@gmail.com', name: 'E2E Victim', cmuEmail: 'e2e.victim@cmu.ac.th', balance: 500, discoverable: true });
    userC = ensureUser({ email: 'e2e.unverified@gmail.com', name: 'E2E Unverified', cmuEmail: null, balance: 500 });
    admin = ensureUser({ email: 'e2e.admin@cmu.ac.th', name: 'E2E Admin', role: 'ADMIN', cmuEmail: 'e2e.admin@cmu.ac.th', balance: 1000 });
  });

  // ── SEC-01 & SEC-04: Auth UI, Protected Routes & Cookie Security ────────
  test('SEC-005 & SEC-059 (UI): ผู้ใช้ไม่ล็อกอินเข้าหน้าส่วนตัวและ /admin ไม่ได้', async ({ page }) => {
    for (const path of ['/me', '/coin', '/chat', '/admin']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      // ต้องเด้งไป /login หรือไม่แสดงข้อมูลภายใน
      const url = page.url();
      const hasLogin = url.includes('/login') || (await page.locator('input[type="email"]').isVisible().catch(() => false));
      expect(hasLogin).toBe(true);
    }
    await page.screenshot({ path: join(EVIDENCE_DIR, 'SEC-059-unauth.png'), fullPage: true });
  });

  test('SEC-015 (Browser): Cookie tembo_at ต้องเป็น HttpOnly และ document.cookie ต้องอ่านไม่เห็น', async ({ browser }) => {
    const ctx = await contextAs(browser, userA);
    const page = await ctx.newPage();
    await page.goto('/me');
    await page.waitForLoadState('networkidle');

    // 1. ตรวจจาก JavaScript ในหน้าเว็บจริง (document.cookie)
    const jsCookies = await page.evaluate(() => document.cookie);
    expect(jsCookies).not.toContain('tembo_at');
    expect(jsCookies).not.toContain('tembo_rt');

    // 2. ตรวจจาก Browser Cookie Store
    const cookies = await ctx.cookies();
    const at = cookies.find((c) => c.name === 'tembo_at');
    expect(at?.httpOnly).toBe(true);
    expect(at?.sameSite).toBe('Lax');

    await page.screenshot({ path: join(EVIDENCE_DIR, 'SEC-015-cookie.png') });
    await ctx.close();
  });

  // ── SEC-15: Admin UI Guard for Regular Member ───────────────────────────
  test('SEC-058 & SEC-059 (UI): ผู้ใช้ทั่วไป (Member) เปิดหน้า /admin ต้องเห็นข้อความปฏิเสธและ API ตอบ 403', async ({ browser }) => {
    const ctx = await contextAs(browser, userA);
    const page = await ctx.newPage();

    await page.goto('/admin');
    await page.waitForLoadState('networkidle');

    // AdminLayout ใหม่บล็อกหน้าจอทันทีสำหรับ role !== ADMIN
    await expect(page.getByText(/admins only|สำหรับแอดมินเท่านั้น/i).first()).toBeVisible();
    // และยิง API /api/admin/summary ตรง ๆ ต้องตอบ 403
    expect((await ctx.request.get('/api/admin/summary')).status()).toBe(403);

    await page.screenshot({ path: join(EVIDENCE_DIR, 'SEC-059-member.png'), fullPage: true });
    await ctx.close();
  });

  // ── SEC-14: Real Browser Stored XSS Test (Profile, Survey, Chat) ────────
  test('SEC-055 (Browser): Stored XSS ใน Bio และชื่อแบบสอบถามต้องไม่รันสคริปต์บนเบราว์เซอร์จริง', async ({ browser }) => {
    const xssPayload = `<img src=x onerror="alert('XSS_PWNED')"> <script>alert('XSS2')</script>`;

    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);

    // 1. User A ฝัง XSS payload ใน Bio และสร้าง Survey ที่มีชื่อเป็น XSS payload
    const profRes = await ctxA.request.patch('/api/me/profile', {
      data: { displayName: 'E2E Attacker', faculty: 'วิศวกรรมศาสตร์', studyYear: 4, bio: xssPayload },
    });
    expect(profRes.status()).toBe(200);

    const survRes = await ctxA.request.post('/api/surveys', {
      data: {
        title: `XSS Survey ${xssPayload}`,
        description: xssPayload,
        mode: 'IN_APP',
        rewardMode: 'EQUAL',
        rewardPerResponse: 0,
        quota: 10,
        ownerContribution: 0,
        closesAt: future(48),
        questions: [{ type: 'SHORT_TEXT', title: `Q ${xssPayload}`, required: true }],
      },
    });
    expect(survRes.status()).toBe(201);
    const surveyId = (await survRes.json()).id;

    // 2. User B เปิดหน้าโปรไฟล์ของ A และหน้าแบบสอบถามของ A บน Chromium จริง + ดักจับ alert()
    const pageB = await ctxB.newPage();
    const dialogs: string[] = [];
    pageB.on('dialog', async (d) => {
      dialogs.push(d.message());
      await d.dismiss();
    });

    await pageB.goto(`/society/u/${userA.id}`);
    await pageB.waitForLoadState('networkidle');
    await expect(pageB.getByText('<img src=x', { exact: false }).first()).toBeVisible();

    await pageB.goto(`/surveys/${surveyId}`);
    await pageB.waitForLoadState('networkidle');
    await pageB.screenshot({ path: join(EVIDENCE_DIR, 'SEC-055-xss.png'), fullPage: true });

    // ต้องไม่มี dialog (alert) เด้งแม้แต่ครั้งเดียว!
    expect(dialogs).toEqual([]);

    await ctxA.close();
    await ctxB.close();
  });

  // ── SEC-06: Profile Privacy UI (discoverable: false) ────────────────────
  test('SEC-024 & SEC-025 [VULNERABILITY CHECK] (UI): ปิด discoverable=false แล้วไม่ควรค้นหาเจอในแชทหรือเปิดโปรไฟล์ตรง ๆ ได้', async ({ browser }) => {
    const hiddenB = ensureUser({
      email: 'e2e.hidden@gmail.com',
      name: 'E2E Secret Hidden',
      cmuEmail: 'e2e.hidden@cmu.ac.th',
      discoverable: false,
    });

    const ctxA = await contextAs(browser, userA);
    const pageA = await ctxA.newPage();

    // เปิดหน้าโปรไฟล์ของ hiddenB ตรง ๆ
    await pageA.goto(`/society/u/${hiddenB.id}`);
    await pageA.waitForLoadState('networkidle');
    await pageA.screenshot({ path: join(EVIDENCE_DIR, 'SEC-025-privacy.png'), fullPage: true });

    // ตรวจ API ค้นหาในแชทด้วยอีเมล
    const chatRes = await ctxA.request.get(`/api/chat/users?q=${encodeURIComponent(hiddenB.cmuEmail!)}`);
    const found = (await chatRes.json()) as Array<{ id: string }>;
    expect(found.find((u) => u.id === hiddenB.id)).toBeUndefined();

    await ctxA.close();
  });

  // ── SEC-07: IDOR บนหน้าแก้ไข/ดูผล Survey ของคนอื่น ─────────────────────
  test('SEC-028 (UI): ผู้ใช้ A เปิดหน้า /surveys/:id/results ของ B ต้องไม่ได้รับข้อมูลผลสำรวจ', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);

    const s = await ctxB.request.post('/api/surveys', {
      data: {
        title: 'B Private Results Survey',
        mode: 'IN_APP',
        rewardMode: 'EQUAL',
        rewardPerResponse: 0,
        quota: 10,
        ownerContribution: 0,
        closesAt: future(48),
        questions: [{ type: 'SHORT_TEXT', title: 'Secret Question', required: true }],
      },
    });
    expect(s.status()).toBe(201);
    const sid = (await s.json()).id;

    const pageA = await ctxA.newPage();
    let resultsStatus = 0;
    pageA.on('response', (r) => {
      if (r.url().endsWith(`/api/surveys/${sid}/results`)) resultsStatus = r.status();
    });

    await pageA.goto(`/surveys/${sid}/results`);
    await pageA.waitForLoadState('networkidle');
    await pageA.screenshot({ path: join(EVIDENCE_DIR, 'SEC-028-idor.png'), fullPage: true });

    expect(resultsStatus).toBe(403);
    await expect(pageA.getByText('Secret Question')).toBeHidden();

    await ctxA.close();
    await ctxB.close();
  });

  // ── SEC-12: QR Check-in UI Security ─────────────────────────────────────
  test('SEC-050 (UI): ผู้เข้าร่วมเปิดลิงก์เช็กอินด้วยรหัสปลอมต้องถูกปฏิเสธ', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);
    const ctxAdm = await contextAs(browser, admin);

    const evRes = await ctxB.request.post('/api/events', {
      data: {
        title: 'E2E QR Security Event',
        description: 'Testing QR check-in with forged code in browser',
        hostName: 'Sec Club',
        category: 'CLUB',
        location: 'CMU',
        startsAt: future(2),
        endsAt: future(4),
        capacity: 10,
        rewardPerCheckIn: 0,
        rewardSlots: 0,
      },
    });
    expect(evRes.status()).toBe(201);
    const eid = (await evRes.json()).id;

    await ctxAdm.request.post(`/api/admin/events/${eid}/review`, { data: { approve: true } });
    await ctxA.request.post(`/api/events/${eid}/register`);
    // เปิดหน้าต่างเช็กอินทันที
    psql(`UPDATE "Event" SET "startsAt" = NOW() - INTERVAL '5 minutes', "endsAt" = NOW() + INTERVAL '2 hours' WHERE id = '${eid}';`);

    const pageA = await ctxA.newPage();
    await pageA.goto(`/events/${eid}/checkin?code=WRONG1`);
    await pageA.waitForLoadState('networkidle');
    await pageA.screenshot({ path: join(EVIDENCE_DIR, 'SEC-050-qr-invalid.png'), fullPage: true });

    const checkRes = await ctxA.request.post(`/api/events/${eid}/checkin`, { data: { code: 'WRONG1' } });
    expect(checkRes.status()).toBe(400);

    await ctxA.close();
    await ctxB.close();
    await ctxAdm.close();
  });

  // ── SEC-13: Chat Privacy UI ─────────────────────────────────────────────
  test('SEC-051 (UI): บุคคลที่ 3 เปิดห้องแชทของ A และ B ต้องไม่เห็นข้อความลับ', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);
    const ctxC = await contextAs(browser, userC);

    const req = await ctxA.request.post('/api/chat/requests', { data: { userId: userB.id, intro: 'Hi B' } });
    const cid = (await req.json()).id;
    await ctxB.request.post(`/api/chat/${cid}/accept`);
    await ctxA.request.post(`/api/chat/${cid}/messages`, {
      data: { body: 'TOP_SECRET_CHAT_999', clientId: `e2e-${randomUUID().slice(0, 12)}` },
    });

    const pageC = await ctxC.newPage();
    await pageC.goto(`/chat/${cid}`);
    await pageC.waitForLoadState('networkidle');
    await pageC.screenshot({ path: join(EVIDENCE_DIR, 'SEC-051-chat-idor.png'), fullPage: true });

    await expect(pageC.getByText('TOP_SECRET_CHAT_999')).toBeHidden();

    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  });

  // ── SEC-16: File Upload & Slip Privacy ──────────────────────────────────
  test('SEC-061 & SEC-064 (Browser): ปฏิเสธ SVG ปลอม และห้ามคนอื่นเปิดดูรูปสลิปโอนเงิน', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);

    // SVG ปลอมเป็น JPEG → 400
    const bad = await ctxA.request.post('/api/images', {
      headers: { 'Content-Type': 'image/jpeg' },
      data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    });
    expect(bad.status()).toBe(400);

    // 1x1 PNG จริง (base64) ให้ B อัปโหลดเป็นสลิป
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = await ctxB.request.post('/api/images?kind=slip', {
      headers: { 'Content-Type': 'image/png' },
      data: tinyPng,
    });
    expect(up.status()).toBe(201);
    const slipId = (await up.json()).id;

    // A พยายามเปิดดูสลิปของ B → 404
    const viewA = await ctxA.request.get(`/api/images/${slipId}`);
    expect(viewA.status()).toBe(404);

    // B ดูสลิปตัวเองได้ → 200
    const viewB = await ctxB.request.get(`/api/images/${slipId}`);
    expect(viewB.status()).toBe(200);

    await ctxA.close();
    await ctxB.close();
  });

  // ── SEC-17: Frontend Security Headers (Next.js) ─────────────────────────
  test('SEC-067 [VULNERABILITY CHECK] (Frontend): หน้าเว็บ Next.js ควรมี Security Headers (X-Frame-Options / CSP)', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const headers = res.headers();
    // ตรวจว่ามี X-Frame-Options หรือ Content-Security-Policy อย่างน้อย 1 ตัว
    const hasClickjackProtection = Boolean(headers['x-frame-options'] || headers['content-security-policy']);
    expect(hasClickjackProtection).toBe(true);
  });

  // ── Extended E2E: Event Manage IDOR, Booking IDOR, Blocked Privacy & Large Upload ──
  test('SEC-029 & SEC-046 (UI): ป้องกันเข้าหน้าจัดการกิจกรรม (/events/:id/manage) และการจอง (/bookings/:id) ของผู้อื่น', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const ctxB = await contextAs(browser, userB);
    const ctxC = await contextAs(browser, userC);

    // User B สร้าง Event → User A เปิด /events/:id/manage ต้องโดน API 403
    const evRes = await ctxB.request.post('/api/events', {
      data: {
        title: 'B Secret Event Manage',
        description: 'Testing event manage page IDOR in browser',
        hostName: 'Club B',
        category: 'CLUB',
        location: 'CMU',
        startsAt: future(24),
        endsAt: future(26),
        capacity: 15,
        rewardPerCheckIn: 0,
        rewardSlots: 0,
      },
    });
    expect(evRes.status()).toBe(201);
    const eid = (await evRes.json()).id;

    const pageA = await ctxA.newPage();
    let attStatus = 0;
    pageA.on('response', (r) => {
      if (r.url().endsWith(`/api/events/${eid}/attendees`)) attStatus = r.status();
    });
    await pageA.goto(`/events/${eid}/manage`);
    await pageA.waitForLoadState('networkidle');
    await pageA.screenshot({ path: join(EVIDENCE_DIR, 'SEC-029-event-idor.png') });
    if (attStatus) expect(attStatus).toBe(403);
    expect((await ctxA.request.get(`/api/events/${eid}/attendees`)).status()).toBe(403);

    // User B สร้างโพสต์ติวเตอร์ → User A จอง → User C เปิด /bookings/:id ต้องไม่ได้ข้อมูล (404)
    const tRes = await ctxB.request.post('/api/tutors', {
      data: {
        subject: 'MATH',
        topic: 'Private Booking Topic',
        description: 'Testing booking page IDOR in browser',
        experience: 'TA',
        pricePerHour: 100,
        mode: 'ONLINE',
        durations: [60],
        availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '18:00' })),
      },
    });
    expect(tRes.status()).toBe(201);
    const tPost = await tRes.json();
    psql(`UPDATE "TutorPost" SET status = 'APPROVED' WHERE id = '${tPost.id}';`);
    const bRes = await ctxA.request.post(`/api/tutors/${tPost.id}/book`, {
      data: { startsAt: tPost.nextSlots[0], minutes: 60, note: 'SECRET_BOOKING_NOTE' },
    });
    expect(bRes.status()).toBe(200);
    const bid = (await bRes.json()).id;

    const pageC = await ctxC.newPage();
    await pageC.goto(`/bookings/${bid}`);
    await pageC.waitForLoadState('networkidle');
    await expect(pageC.getByText('SECRET_BOOKING_NOTE')).toBeHidden();
    await pageC.screenshot({ path: join(EVIDENCE_DIR, 'SEC-046-booking-idor.png') });

    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  });

  test('SEC-062 (Browser API): ปฏิเสธการอัปโหลดไฟล์รูปขนาดเกิน 4MB', async ({ browser }) => {
    const ctxA = await contextAs(browser, userA);
    const tooBig = Buffer.alloc(4.5 * 1024 * 1024, 0xff);
    const res = await ctxA.request.post('/api/images', {
      headers: { 'Content-Type': 'image/jpeg' },
      data: tooBig,
    });
    expect([400, 413]).toContain(res.status());
    await ctxA.close();
  });
});

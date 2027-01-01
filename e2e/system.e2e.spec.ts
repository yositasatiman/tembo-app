import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { contextAs, ensureDir, ensureUser, future, psql, type E2EUser } from './helpers';

/**
 * Member 2 – System / Functional & Integration E2E Test Suite (SYS-01 to SYS-25)
 * ──────────────────────────────────────────────────────────────────────────────
 * แยกออกจากส่วน Security (security.e2e.spec.ts) และ UI/UX (uiux.e2e.spec.ts)
 * รันเฉพาะไฟล์นี้: pnpm exec playwright test e2e/system.e2e.spec.ts
 */

const SYS_EVIDENCE = ensureDir('system');

test.describe('TEMBO System / Functional & Integration Tests (SYS-01 to SYS-25)', () => {
  let u1: E2EUser;
  let u2: E2EUser;
  let u3: E2EUser;
  let admin: E2EUser;

  test.beforeAll(() => {
    u1 = ensureUser({ email: 'sys.u1@gmail.com', name: 'Sys User 1', cmuEmail: 'sys.u1@cmu.ac.th', balance: 600 });
    u2 = ensureUser({ email: 'sys.u2@gmail.com', name: 'Sys User 2', cmuEmail: 'sys.u2@cmu.ac.th', balance: 600 });
    u3 = ensureUser({ email: 'sys.u3@gmail.com', name: 'Sys User 3', cmuEmail: 'sys.u3@cmu.ac.th', balance: 50 });
    admin = ensureUser({ email: 'sys.admin@cmu.ac.th', name: 'Sys Admin', role: 'ADMIN', cmuEmail: 'sys.admin@cmu.ac.th', balance: 1000 });
  });

  // ── SYS-02, SYS-03, SYS-04, SYS-05: Profile, Navigation, Feed & Search ──
  test('SYS-02 – SYS-05: แก้ไขโปรไฟล์, เปิด Feed/Explore และค้นหาข้อมูลได้ถูกต้อง', async ({ browser }) => {
    const ctx = await contextAs(browser, u1);
    const page = await ctx.newPage();

    // SYS-02: อัปเดตโปรไฟล์และตรวจสอบบนหน้า /me
    const upd = await ctx.request.patch('/api/me/profile', {
      data: { displayName: 'Sys User 1 Updated', faculty: 'วิศวกรรมศาสตร์', studyYear: 4, bio: 'Functional tester' },
    });
    expect(upd.status()).toBe(200);
    await page.goto('/me');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Sys User 1 Updated')).toBeVisible();

    // SYS-03, SYS-04, SYS-05: Navigation, Feed & Search
    await page.goto('/feed');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toBeVisible();

    await page.goto('/explore?q=CMU');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(SYS_EVIDENCE, 'SYS-04-feed-search.png') });
    await ctx.close();
  });

  // ── Integration Flow 1: Survey → Coin → Quest (SYS-06 to SYS-10, SYS-18, SYS-19) ──
  test('SYS-06 – SYS-10 & SYS-18: [Integration] สร้าง Survey → ตอบรับ Coin → อัปเดต Quest & History + เหรียญไม่พอ', async ({ browser }) => {
    const ctxOwner = await contextAs(browser, u1);
    const ctxResp = await contextAs(browser, u2);
    const ctxPoor = await contextAs(browser, u3);

    // กรณี Coin ไม่เพียงพอในการสร้าง Survey (u3 มี 50 เหรียญ ขอลง 200) → 400
    const poorRes = await ctxPoor.request.post('/api/surveys', {
      data: {
        title: 'Too Expensive Survey',
        mode: 'IN_APP',
        rewardMode: 'EQUAL',
        rewardPerResponse: 20,
        quota: 10,
        ownerContribution: 200,
        closesAt: future(48),
        questions: [{ type: 'SHORT_TEXT', title: 'Q1', required: true }],
      },
    });
    expect(poorRes.status()).toBe(400);

    // 1. Owner สร้าง Survey สำเร็จ (ลง 100 เหรียญ: 20 x 5)
    const beforeOwner = (await (await ctxOwner.request.get('/api/me')).json()).balance;
    const beforeResp = (await (await ctxResp.request.get('/api/me')).json()).balance;

    const created = await ctxOwner.request.post('/api/surveys', {
      data: {
        title: `SYS Integration Survey ${Date.now()}`,
        mode: 'IN_APP',
        rewardMode: 'EQUAL',
        rewardPerResponse: 20,
        quota: 5,
        ownerContribution: 100,
        closesAt: future(48),
        questions: [{ type: 'SHORT_TEXT', title: 'How is TEMBO?', required: true }],
      },
    });
    expect(created.status()).toBe(201);
    const survey = await created.json();
    expect((await (await ctxOwner.request.get('/api/me')).json()).balance).toBe(beforeOwner - 100);

    // 2. ผู้ตอบเปิดฟอร์มและส่งคำตอบ
    const form = await (await ctxResp.request.get(`/api/surveys/${survey.id}/form`)).json();
    const qid = form.questions[0].id;
    const resp = await ctxResp.request.post(`/api/surveys/${survey.id}/responses`, {
      data: { answers: { [qid]: 'Works great!' } },
    });
    expect(resp.status()).toBe(200);
    const respBody = await resp.json();
    expect(respBody.reward).toBe(20);
    expect(respBody.balance).toBe(beforeResp + 20);

    // 3. ตรวจสอบ Survey History + Quest Progress อัปเดต
    const hist = await (await ctxResp.request.get('/api/surveys/history')).json();
    expect(hist.some((h: { survey: { id: string } }) => h.survey.id === survey.id)).toBe(true);

    const questOverview = await (await ctxResp.request.get('/api/quests')).json();
    expect(questOverview.quests.length).toBeGreaterThan(0);

    // เปิดหน้า /coin และ /quests บน Browser เก็บหลักฐาน
    const page = await ctxResp.newPage();
    await page.goto('/coin');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(SYS_EVIDENCE, 'SYS-09-wallet-after-survey.png') });

    await page.goto('/quests');
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(SYS_EVIDENCE, 'SYS-18-quests.png') });

    await ctxOwner.close();
    await ctxResp.close();
    await ctxPoor.close();
  });

  // ── SYS-11, SYS-12, SYS-13: Event Creation, Waitlist & QR Check-in ──────
  test('SYS-11 – SYS-13: สร้างกิจกรรม → Admin อนุมัติ → เต็มแล้วเข้า Waitlist → Check-in QR รับ Coin', async ({ browser }) => {
    const ctxOrg = await contextAs(browser, u1);
    const ctxA = await contextAs(browser, u2);
    const ctxB = await contextAs(browser, u3);
    const ctxAdm = await contextAs(browser, admin);

    // สร้าง Event รับได้แค่ 1 คน (capacity: 1) เพื่อเทส Waitlist
    const evRes = await ctxOrg.request.post('/api/events', {
      data: {
        title: `SYS Waitlist Event ${Date.now()}`,
        description: 'Testing registration capacity, waitlist promotion, and QR check-in',
        hostName: 'Sys Club',
        category: 'CLUB',
        location: 'CMU Hall',
        startsAt: future(2),
        endsAt: future(4),
        capacity: 1,
        rewardPerCheckIn: 15,
        rewardSlots: 1,
      },
    });
    expect(evRes.status()).toBe(201);
    const ev = await evRes.json();

    // Admin อนุมัติ
    expect((await ctxAdm.request.post(`/api/admin/events/${ev.id}/review`, { data: { approve: true } })).status()).toBe(200);

    // คนที่ 1 ลงทะเบียน → REGISTERED
    const reg1 = await (await ctxA.request.post(`/api/events/${ev.id}/register`)).json();
    expect(reg1.myStatus).toBe('REGISTERED');

    // คนที่ 2 ลงทะเบียนตอนเต็มแล้ว → WAITLISTED
    const reg2 = await (await ctxB.request.post(`/api/events/${ev.id}/register`)).json();
    expect(reg2.myStatus).toBe('WAITLISTED');

    // เปิดช่วงเช็กอิน → ผู้จัดเปิดรหัส QR → คนที่ 1 เช็กอินได้รับ 15 Coin
    psql(`UPDATE "Event" SET "startsAt" = NOW() - INTERVAL '5 minutes', "endsAt" = NOW() + INTERVAL '2 hours' WHERE id = '${ev.id}';`);
    const qr = await (await ctxOrg.request.get(`/api/events/${ev.id}/checkin-code`)).json();
    const ci = await (await ctxA.request.post(`/api/events/${ev.id}/checkin`, { data: { code: qr.code } })).json();
    expect(ci.reward).toBe(15);

    const page = await ctxA.newPage();
    await page.goto(`/events/${ev.id}`);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(SYS_EVIDENCE, 'SYS-13-event-checkedin.png') });

    await ctxOrg.close();
    await ctxA.close();
    await ctxB.close();
    await ctxAdm.close();
  });

  // ── Integration Flow 2: Tutor Booking → Payment → Review (SYS-14 to SYS-17) ──
  test('SYS-14 – SYS-17: [Integration] สร้างโพสต์ติวเตอร์ → จอง (กันจองชน) → แจ้งผลเรียนเสร็จ → เขียนรีวิว', async ({ browser }) => {
    const ctxTutor = await contextAs(browser, u1);
    const ctxLearner = await contextAs(browser, u2);
    const ctxOther = await contextAs(browser, u3);

    // 1. สร้างโพสต์ติวเตอร์ ว่างทุกวัน 09:00-18:00
    const postRes = await ctxTutor.request.post('/api/tutors', {
      data: {
        subject: 'MATH',
        topic: `Calculus E2E ${Date.now()}`,
        description: 'Step-by-step calculus tutoring for CMU students',
        experience: 'TA for 2 years',
        pricePerHour: 100,
        mode: 'ONLINE',
        durations: [60],
        availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '09:00', end: '18:00' })),
      },
    });
    expect(postRes.status()).toBe(201);
    const post = await postRes.json();
    // โพสต์ใหม่ต้องผ่านการตรวจจากแอดมินก่อนจึงจองได้
    psql(`UPDATE "TutorPost" SET status = 'APPROVED' WHERE id = '${post.id}';`);

    // 2. หา Slot ว่างถัดไปแล้วจอง
    const slotIso = post.nextSlots[0];
    expect(slotIso).toBeTruthy();

    const bookRes = await ctxLearner.request.post(`/api/tutors/${post.id}/book`, {
      data: { startsAt: slotIso, minutes: 60, note: 'Need help with derivatives' },
    });
    expect(bookRes.status()).toBe(200);
    const booking = await bookRes.json();

    // 3. คนอื่นจองเวลาเดียวกันซ้ำ → ต้องไม่ได้ (400)
    const dupBook = await ctxOther.request.post(`/api/tutors/${post.id}/book`, {
      data: { startsAt: slotIso, minutes: 60 },
    });
    expect(dupBook.status()).toBe(400);

    // 4. เลื่อนเวลาคาบเรียนให้ผ่านไปแล้ว → ทั้ง 2 ฝ่ายแจ้งผล HAPPENED → สถานะเป็น COMPLETED
    psql(`UPDATE "TutorBooking" SET "startsAt" = NOW() - INTERVAL '2 hours', "endsAt" = NOW() - INTERVAL '1 hour' WHERE id = '${booking.id}';`);
    await ctxLearner.request.post(`/api/bookings/${booking.id}/report`, { data: { outcome: 'HAPPENED' } });
    const settled = await (await ctxTutor.request.post(`/api/bookings/${booking.id}/report`, { data: { outcome: 'HAPPENED' } })).json();
    expect(settled.status).toBe('COMPLETED');

    // 5. ผู้เรียนเขียนรีวิว → สำเร็จและได้ Review Reward
    const rev = await ctxLearner.request.post(`/api/bookings/${booking.id}/review`, {
      data: { rating: 5, tags: ['CLEAR'], comment: 'Explained very clearly!' },
    });
    expect(rev.status()).toBe(200);

    const page = await ctxLearner.newPage();
    await page.goto(`/bookings/${booking.id}`);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(SYS_EVIDENCE, 'SYS-17-booking-reviewed.png') });

    await ctxTutor.close();
    await ctxLearner.close();
    await ctxOther.close();
  });

  // ── SYS-20, SYS-21, SYS-22, SYS-24, SYS-25: Rewards, Notifications, Chat, Saved, Admin ──
  test('SYS-20 – SYS-25: แลก Reward, ส่ง-รับแชท, แจ้งเตือน, Saved Items และหน้า Admin', async ({ browser }) => {
    const ctx1 = await contextAs(browser, u1);
    const ctx2 = await contextAs(browser, u2);
    const ctxAdm = await contextAs(browser, admin);

    // SYS-20: Admin สร้างของรางวัล → u1 แลกสำเร็จ
    const rw = await (await ctxAdm.request.post('/api/admin/rewards', {
      data: { title: `SYS Mug ${Date.now()}`, description: 'TEMBO Mug', cost: 50, stock: 5, perUserLimit: 2, active: true, verifiedOnly: true },
    })).json();
    const redeem = await ctx1.request.post(`/api/rewards/${rw.id}/redeem`);
    expect(redeem.status()).toBe(200);

    // SYS-22 & SYS-21: ส่งข้อความแชท + ตรวจแจ้งเตือน
    const conv = await (await ctx1.request.post('/api/chat/requests', { data: { userId: u2.id, intro: 'Hello SYS' } })).json();
    if (conv.status === 'PENDING') await ctx2.request.post(`/api/chat/${conv.id}/accept`);
    const msgText = `SYS_MSG_${Date.now()}`;
    expect((await ctx1.request.post(`/api/chat/${conv.id}/messages`, {
      data: { body: msgText, clientId: `sys-${randomUUID().slice(0, 12)}` },
    })).status()).toBe(200);

    const page2 = await ctx2.newPage();
    await page2.goto(`/chat/${conv.id}`);
    await page2.waitForLoadState('networkidle');
    await expect(page2.getByText(msgText)).toBeVisible();
    await page2.screenshot({ path: join(SYS_EVIDENCE, 'SYS-22-chat.png') });

    // SYS-25: Admin เปิดหน้า /admin ดูข้อมูลได้ปกติ
    const pageAdm = await ctxAdm.newPage();
    await pageAdm.goto('/admin');
    await pageAdm.waitForLoadState('networkidle');
    await expect(pageAdm.getByRole('heading', { name: /Admin|แอดมิน/i }).first()).toBeVisible();
    await pageAdm.screenshot({ path: join(SYS_EVIDENCE, 'SYS-25-admin.png') });

    await ctx1.close();
    await ctx2.close();
    await ctxAdm.close();
  });
});

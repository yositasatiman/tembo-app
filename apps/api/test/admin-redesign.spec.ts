import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import request from 'supertest';
import { createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
type Q = { id: string; title: string; reward: number; target: number; period: string };

describe('หน้าแอดมินใหม่', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('ตัวเลขสรุปและกิจกรรมล่าสุด: เฉพาะแอดมิน', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const u = await makeUser(app);
    await u.agent.get('/admin/summary/stats').expect(403);
    const s = (await admin.agent.get('/admin/summary/stats').expect(200)).body;
    expect(s).toMatchObject({ topups: { pending: 0 }, events: { pending: 0, reviewed: 0 }, reports: { new: 0, reviewing: 0, resolved: 0 }, disputes: { pending: 0, decided: 0 } });
    expect((await admin.agent.get('/admin/summary/activity').expect(200)).body).toEqual([]);
  });

  it('รายงานผู้ใช้: ใหม่ → กำลังตรวจ → ตรวจแล้ว พร้อมบันทึกผล และขึ้นในกิจกรรมล่าสุด', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const a = await makeUser(app, { name: 'Alice' });
    const b = await makeUser(app, { name: 'Bob' });
    await a.agent.post(`/chat/users/${b.user.id}/report`).send({ reason: 'SPAM', detail: 'ส่งลิงก์แปลก ๆ' }).expect(200);
    let [r] = (await admin.agent.get('/admin/reports').expect(200)).body;
    expect(r).toMatchObject({ status: 'NEW', resolved: false });
    expect((await admin.agent.get('/admin/summary/stats')).body.reports).toEqual({ new: 1, reviewing: 0, resolved: 0 });
    await a.agent.post(`/admin/reports/${r.id}/reviewing`).expect(403);
    await admin.agent.post(`/admin/reports/${r.id}/reviewing`).expect(200);
    [r] = (await admin.agent.get('/admin/reports')).body;
    expect(r.status).toBe('REVIEWING');
    await admin.agent.post(`/admin/reports/${r.id}/resolve`).send({ note: 'ตักเตือนผู้ใช้แล้ว' }).expect(200);
    [r] = (await admin.agent.get('/admin/reports')).body;
    expect(r).toMatchObject({ status: 'RESOLVED', resolved: true, resolutionNote: 'ตักเตือนผู้ใช้แล้ว' });
    expect((await admin.agent.get('/admin/summary/stats')).body.reports).toEqual({ new: 0, reviewing: 0, resolved: 1 });
    const act = (await admin.agent.get('/admin/summary/activity')).body;
    expect(act[0]).toMatchObject({ kind: 'REPORT', title: 'Bob', link: '/admin/reports' });
  });

  it('โฆษณา: แบนเนอร์ด้านข้าง (ผู้ลงโฆษณา) แยกจากแบนเนอร์บนสุด และเก็บสถานะการชำระเงิน', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const viewer = await makeUser(app);
    await admin.agent.post('/admin/ads').send({ kind: 'BANNER', slot: 'TOP', title: 'ประกาศจาก TEMBO', advertiser: 'TEMBO', startsAt: inHours(-1), endsAt: inHours(24) }).expect(201);
    const side = (await admin.agent.post('/admin/ads').send({ kind: 'BANNER', slot: 'SIDE', paymentStatus: 'UNPAID', title: 'ร้านกาแฟหน้ามอ', advertiser: 'Cafe', priceNote: '500 บาท', startsAt: inHours(-1), endsAt: inHours(24) }).expect(201)).body;
    expect(side).toMatchObject({ slot: 'SIDE', paymentStatus: 'UNPAID' });
    const act = (await viewer.agent.get('/ads/active').expect(200)).body;
    expect(act.banners.map((x: { title: string }) => x.title)).toEqual(['ประกาศจาก TEMBO']);
    expect(act.side).toMatchObject({ title: 'ร้านกาแฟหน้ามอ', advertiser: 'Cafe' });
    await admin.agent.put(`/admin/ads/${side.id}`).send({ kind: 'BANNER', slot: 'SIDE', paymentStatus: 'PAID', title: 'ร้านกาแฟหน้ามอ', advertiser: 'Cafe', startsAt: inHours(-1), endsAt: inHours(24) }).expect(200);
    expect((await admin.agent.get('/admin/ads')).body.find((x: { id: string }) => x.id === side.id)).toMatchObject({ paymentStatus: 'PAID' });
  });

  it('กิจกรรมรอตรวจ: กรองตามสถานะ', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    for (const s of ['PENDING', 'APPROVED', 'REJECTED']) {
      expect((await admin.agent.get(`/admin/events?status=${s}`).expect(200)).body).toEqual([]);
    }
  });

  it('ภารกิจ: แอดมินเพิ่มภารกิจใหม่ และสุ่มให้ผู้ใช้แต่ละคนแบบคงที่ภายในรอบ', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const u = await makeUser(app);
    const cur = (await admin.agent.get('/admin/policy/settings')).body;
    const custom = { id: 'c-test01', title: 'ตอบแบบสอบถาม 3 แบบ', metric: 'SURVEY_ANSWERED', period: 'DAILY', target: 3, reward: 9, enabled: true, random: false };
    await admin.agent.put('/admin/policy/settings').send({ ...cur, customQuests: [custom] }).expect(200);
    let q: Q[] = (await u.agent.get('/quests').expect(200)).body.quests;
    expect(q.find((x) => x.id === 'c-test01')).toMatchObject({ title: 'ตอบแบบสอบถาม 3 แบบ', target: 3, reward: 9, period: 'DAILY' });
    const dailyAll = q.filter((x) => x.period === 'DAILY').length;

    // สุ่ม 1 ภารกิจรายวัน: ภารกิจที่ไม่ได้ติ๊ก "รวมในการสุ่ม" แสดงเสมอ
    await admin.agent.put('/admin/policy/settings').send({ ...cur, customQuests: [custom], questRandom: { DAILY: 1, WEEKLY: 0 } }).expect(200);
    q = (await u.agent.get('/quests').expect(200)).body.quests;
    const daily = q.filter((x) => x.period === 'DAILY').map((x) => x.id);
    expect(daily).toHaveLength(2);
    expect(daily).toContain('c-test01');
    expect(daily.length).toBeLessThan(dailyAll);
    // เรียกซ้ำได้ชุดเดิม
    const again = (await u.agent.get('/quests')).body.quests.filter((x: Q) => x.period === 'DAILY').map((x: Q) => x.id);
    expect(again).toEqual(daily);
    // ภารกิจที่ไม่ได้อยู่ในชุดของผู้ใช้กดรับไม่ได้
    const hidden = ['d-visit', 'd-survey', 'd-save'].find((id) => !daily.includes(id));
    if (hidden) await u.agent.post(`/quests/${hidden}/claim`).expect((r) => expect([400, 404]).toContain(r.status));
  });

  it('สไลด์หน้าเข้าสู่ระบบ: ดูได้โดยไม่ต้องเข้าสู่ระบบ แอดมินตั้งรูปและเวลาได้', async () => {
    const pub = () => request(app.getHttpServer()).get('/public/login-slides').expect(200);
    expect((await pub()).body).toEqual({ slides: [], seconds: 5 });
    const admin = await makeUser(app, { role: 'ADMIN' });
    const cur = (await admin.agent.get('/admin/policy/settings')).body;
    await admin.agent.put('/admin/policy/settings').send({ ...cur, loginSlides: [{ id: 's-1', imageUrl: 'http://x', alt: 'a' }] }).expect(400);
    await admin.agent.put('/admin/policy/settings').send({ ...cur, loginSlideSeconds: 1 }).expect(400);
    await admin.agent.put('/admin/policy/settings').send({ ...cur, loginSlides: [{ id: 's-1', imageUrl: 'https://example.com/p.webp', alt: 'โปสเตอร์' }], loginSlideSeconds: 8 }).expect(200);
    expect((await pub()).body).toEqual({ slides: [{ id: 's-1', imageUrl: 'https://example.com/p.webp', alt: 'โปสเตอร์' }], seconds: 8 });
  });
});

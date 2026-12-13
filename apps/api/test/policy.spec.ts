import { INestApplication } from '@nestjs/common';
import { SYSTEM_WALLETS } from '@tembo/db';
import { EventsService } from '../src/events/events.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const inDays = (d: number) => inHours(d * 24);
const event = {
  title: 'CPE Open House', description: 'เปิดบ้านภาควิชาวิศวกรรมคอมพิวเตอร์ ชมแล็บและโปรเจกต์นักศึกษา', hostName: 'ภาควิชาวิศวกรรมคอมพิวเตอร์',
  category: 'CLUB', tags: ['เทคโนโลยี'], location: 'ตึก 30 ปี', startsAt: inHours(48), endsAt: inHours(52), capacity: 50,
};
const survey = {
  title: 'พฤติกรรมการนอน', questions: [{ type: 'SINGLE_CHOICE', title: 'นอนกี่ชั่วโมง', required: true, options: ['<6', '6+'] }],
  rewardPerResponse: 0, quota: 20, closesAt: inDays(7), ownerContribution: 0,
};

describe('นโยบายรางวัลและรายได้: โควตาโพสต์รวม / สนับสนุนกิจกรรม / โฆษณา / ภารกิจที่แอดมินปรับได้', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  it('โควตาโพสต์ฟรีนับแบบสอบถาม + กิจกรรมรวมกัน (กิจกรรมที่ไม่ผ่านการตรวจไม่นับ)', async () => {
    const u = await makeUser(app, { balance: 200 });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    for (let i = 0; i < 3; i++) await u.agent.post('/surveys').send(survey).expect(201);
    const e1 = (await u.agent.post('/events').send(event).expect(201)).body;
    const e2 = (await u.agent.post('/events').send(event).expect(201)).body;
    expect([e1.postFee, e2.postFee]).toEqual([0, 0]);
    expect((await u.agent.get('/policy').expect(200)).body.allowance).toMatchObject({ usedThisMonth: 5, freeLeft: 0, nextFee: 50 });
    await admin.agent.post(`/admin/events/${e2.id}/review`).send({ approve: false }).expect(200);
    expect((await u.agent.get('/policy')).body.allowance).toMatchObject({ usedThisMonth: 4, freeLeft: 1 });
    const e3 = (await u.agent.post('/events').send(event).expect(201)).body;
    expect(e3.postFee).toBe(0);
    const e4 = (await u.agent.post('/events').send(event).expect(201)).body;
    expect(e4.postFee).toBe(50);
    expect(await balanceOf(prisma, u.wallet.id)).toBe(150);
  });

  it('กิจกรรม: ขอสนับสนุนรางวัล → อนุมัติ (เหรียญจากระบบเข้า Escrow) / ไม่อนุมัติ (ลดจำนวนคนที่ได้รางวัล) / จบงานคืนส่วนที่ไม่ได้แจก', async () => {
    const org = await makeUser(app, { balance: 100 });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    // รางวัล 5 × 20 คน = 100 → ขอสนับสนุน 60 ผู้จัดลง 40
    const ev = (await org.agent.post('/events').send({ ...event, rewardPerCheckIn: 5, rewardSlots: 20, supportAmount: 60, supportReason: 'กิจกรรมเปิดบ้านของภาควิชา' }).expect(201)).body;
    expect(ev).toMatchObject({ subsidyStatus: 'PENDING', subsidyAmount: 60, escrowBalance: 40 });
    expect(await balanceOf(prisma, org.wallet.id)).toBe(60);
    expect((await admin.agent.get('/admin/policy/support').expect(200)).body).toEqual([expect.objectContaining({ id: ev.id, kind: 'EVENT', requested: 60, participants: 20 })]);
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    await admin.agent.post(`/admin/policy/support/event/${ev.id}`).send({ approve: true, amount: 50 }).expect(200);
    const d = (await org.agent.get(`/events/${ev.id}`).expect(200)).body;
    // อนุมัติ 50 จาก 60 → ขาด 10 = 2 คน → เหลือ 18 คนได้รางวัล
    expect(d).toMatchObject({ subsidyStatus: 'APPROVED', subsidyAmount: 50, escrowBalance: 90, rewardSlots: 18 });

    // จบงานโดยไม่มีใครเช็กอิน → ส่วนสนับสนุนกลับเข้าระบบตามสัดส่วน ส่วนผู้จัดคืนผู้จัด
    await prisma.event.update({ where: { id: ev.id }, data: { startsAt: new Date(Date.now() - 6 * 3_600_000), endsAt: new Date(Date.now() - 3 * 3_600_000) } });
    await app.get(EventsService).sweep();
    expect(await balanceOf(prisma, ev.escrowWalletId ?? (await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).escrowWalletId)).toBe(0);
    expect(await balanceOf(prisma, org.wallet.id)).toBe(100);

    // ไม่อนุมัติ → จำนวนคนที่ได้รางวัลลดตามเหรียญที่ผู้จัดลง
    const ev2 = (await org.agent.post('/events').send({ ...event, rewardPerCheckIn: 5, rewardSlots: 10, supportAmount: 30 }).expect(201)).body;
    await admin.agent.post(`/admin/policy/support/event/${ev2.id}`).send({ approve: false, note: 'ไม่เข้าเกณฑ์' }).expect(200);
    expect((await org.agent.get(`/events/${ev2.id}`)).body).toMatchObject({ subsidyStatus: 'REJECTED', subsidyAmount: 0, rewardSlots: 4, subsidyNote: 'ไม่เข้าเกณฑ์' });
    expect((await admin.agent.get('/admin/policy/overview')).body.budget).toMatchObject({ used: 50, pending: 0 });
  });

  it('โฆษณา: แอดมินสร้าง Banner / Featured Post มีช่วงเวลา, ผู้ใช้เห็นเฉพาะที่กำลังแสดง พร้อมป้าย Sponsored', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const owner = await makeUser(app);
    const viewer = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send(survey).expect(201)).body;
    await viewer.agent.post('/admin/ads').send({}).expect(403);
    await admin.agent.post('/admin/ads').send({ kind: 'FEATURED', title: 'x', advertiser: 'TEMBO', startsAt: inHours(-1), endsAt: inHours(24) }).expect(400); // ต้องเลือกโพสต์
    await admin.agent.post('/admin/ads').send({ kind: 'BANNER', title: 'ลดราคาหนังสือ', advertiser: 'ศูนย์หนังสือ มช.', startsAt: inHours(1), endsAt: inHours(0) }).expect(400);
    const banner = (await admin.agent.post('/admin/ads').send({ kind: 'BANNER', title: 'ลดราคาหนังสือ 20%', advertiser: 'ศูนย์หนังสือ มช.', linkUrl: 'https://example.com', startsAt: inHours(-1), endsAt: inHours(24), priceNote: '500 บาท/สัปดาห์' }).expect(201)).body;
    await admin.agent.post('/admin/ads').send({ kind: 'BANNER', title: 'ยังไม่ถึงเวลา', advertiser: 'AB', startsAt: inHours(5), endsAt: inHours(24) }).expect(201);
    await admin.agent.post('/admin/ads').send({ kind: 'FEATURED', title: 'โปรโมตแบบสอบถาม', advertiser: 'คณะวิศวะ', targetType: 'SURVEY', targetId: s.id, startsAt: inHours(-1), endsAt: inHours(24) }).expect(201);

    const act = (await viewer.agent.get('/ads/active').expect(200)).body;
    expect(act.banners.map((b: { title: string }) => b.title)).toEqual(['ลดราคาหนังสือ 20%']);
    expect(act.featured).toEqual([expect.objectContaining({ kind: 'survey', id: s.id, reasons: ['ได้รับการสนับสนุน'] })]);
    await viewer.agent.post(`/ads/${banner.id}/click`).expect(200);
    const list = (await admin.agent.get('/admin/ads').expect(200)).body;
    expect(list.find((a: { id: string }) => a.id === banner.id)).toMatchObject({ impressions: 1, clicks: 1 });
    await admin.agent.put(`/admin/ads/${banner.id}`).send({ kind: 'BANNER', title: 'ปิดแล้ว', advertiser: 'ศูนย์หนังสือ มช.', startsAt: inHours(-1), endsAt: inHours(24), active: false }).expect(200);
    expect((await viewer.agent.get('/ads/active')).body.banners).toHaveLength(0);
    await admin.agent.delete(`/admin/ads/${banner.id}`).expect(200);
  });

  it('ภารกิจ: แอดมินปรับรางวัล / เป้าหมาย / ปิดภารกิจได้', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const u = await makeUser(app);
    const cur = (await admin.agent.get('/admin/policy/settings')).body;
    await admin.agent.put('/admin/policy/settings').send({ ...cur, quests: { 'd-survey': { reward: 7, target: 2 }, 'd-save': { enabled: false } } }).expect(200);
    const q = (await u.agent.get('/quests').expect(200)).body.quests;
    expect(q.find((x: { id: string }) => x.id === 'd-survey')).toMatchObject({ reward: 7, target: 2 });
    expect(q.find((x: { id: string }) => x.id === 'd-save')).toBeUndefined();
    expect(await balanceOf(prisma, SYSTEM_WALLETS.BURN)).toBe(0);
  });
});

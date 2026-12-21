import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import sharp from 'sharp';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

describe('เติมเหรียญ (โอนเงิน + สลิป → แอดมินอนุมัติ)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  const slipPng = () => sharp({ create: { width: 1080, height: 2340, channels: 3, background: '#e8f5e9' } }).png().toBuffer();
  async function slip(agent: request.Agent) {
    return (await agent.post('/images?kind=slip').set('Content-Type', 'image/png').send(await slipPng()).expect(201)).body as { id: string; url: string; width: number; height: number };
  }
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

  it('ขอเติม → แอดมินเห็นสลิป → อนุมัติ = ได้เหรียญครั้งเดียว + แจ้งเตือน', async () => {
    const u = await makeUser(app, { balance: 0, cmu: false });
    const other = await makeUser(app);
    const admin = await makeUser(app, { role: 'ADMIN' });
    const s = await slip(u.agent);
    expect(s).toMatchObject({ width: 1080, height: 2340 }); // สลิปแนวตั้งที่พอดี 1200×2400 อยู่แล้ว: คงความละเอียดเดิม

    // สลิปเป็นข้อมูลส่วนตัว: เจ้าของ/แอดมินเปิดได้ คนอื่นและคนไม่ล็อกอินเปิดไม่ได้
    await u.agent.get(`/images/${s.id}`).expect(200);
    await admin.agent.get(`/images/${s.id}`).expect(200);
    await other.agent.get(`/images/${s.id}`).expect(404);
    await request(app.getHttpServer()).get(`/images/${s.id}`).expect(404);

    await u.agent.post('/topups').send({ coins: 205, paidAt: minutesAgo(5), slipImageId: s.id }).expect(400); // ไม่หาร 10 ลงตัว
    await u.agent.post('/topups').send({ coins: 200, paidAt: new Date(Date.now() + 3_600_000).toISOString(), slipImageId: s.id }).expect(400); // อนาคต
    await other.agent.post('/topups').send({ coins: 200, paidAt: minutesAgo(5), slipImageId: s.id }).expect(400); // สลิปของคนอื่น
    const t = (await u.agent.post('/topups').send({ coins: 200, paidAt: minutesAgo(5), slipImageId: s.id }).expect(201)).body;
    expect(t).toMatchObject({ coins: 200, amountBaht: 20, status: 'PENDING', slipUrl: `/api/images/${s.id}` });
    await u.agent.post('/topups').send({ coins: 200, paidAt: minutesAgo(5), slipImageId: s.id }).expect(400); // สลิปซ้ำ

    await u.agent.get('/admin/topups').expect(403);
    const list = (await admin.agent.get('/admin/topups?status=PENDING').expect(200)).body;
    expect(list).toMatchObject([{ id: t.id, coins: 200, amountBaht: 20, user: { id: u.user.id, verified: false } }]);
    expect((await admin.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TOPUP_REQUESTED');

    expect((await admin.agent.get('/admin/summary').expect(200)).body).toMatchObject({ topups: 1, events: 0, reports: 0 });
    await u.agent.get('/admin/summary').expect(403);
    const ok = (await admin.agent.post(`/admin/topups/${t.id}/review`).send({ approve: true }).expect(200)).body;
    expect(ok).toMatchObject({ status: 'APPROVED', creditedCoins: 200 });
    await admin.agent.post(`/admin/topups/${t.id}/review`).send({ approve: true }).expect(400); // อนุมัติซ้ำไม่ได้
    expect((await u.agent.get('/me').expect(200)).body.balance).toBe(200);
    expect((await u.agent.get('/me/wallet').expect(200)).body.entries[0]).toMatchObject({ type: 'COIN_PURCHASE', delta: 200 });
    expect((await u.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TOPUP_APPROVED');
  });

  it('แอดมินปรับจำนวนเหรียญได้ · ปฏิเสธต้องมีเหตุผล · รอตรวจพร้อมกันได้ไม่เกิน 3', async () => {
    const u = await makeUser(app, { balance: 0 });
    const admin = await makeUser(app, { role: 'ADMIN' });
    const ids: string[] = [];
    for (const coins of [500, 1000, 50]) ids.push((await u.agent.post('/topups').send({ coins, paidAt: minutesAgo(10), slipImageId: (await slip(u.agent)).id }).expect(201)).body.id);
    expect((await u.agent.post('/topups').send({ coins: 50, paidAt: minutesAgo(10), slipImageId: (await slip(u.agent)).id }).expect(400)).body.message).toMatch(/รอตรวจ/);

    await admin.agent.post(`/admin/topups/${ids[0]}/review`).send({ approve: true, creditedCoins: 300, note: 'สลิปยอด 30 บาท' }).expect(200);
    await admin.agent.post(`/admin/topups/${ids[1]}/review`).send({ approve: false }).expect(400);
    expect((await admin.agent.post(`/admin/topups/${ids[1]}/review`).send({ approve: false, note: 'ไม่พบยอดโอนเข้าบัญชี' }).expect(200)).body).toMatchObject({ status: 'REJECTED', note: 'ไม่พบยอดโอนเข้าบัญชี' });
    expect((await u.agent.get('/me').expect(200)).body.balance).toBe(300);
    const mine = (await u.agent.get('/topups').expect(200)).body;
    expect(mine.map((x: { status: string }) => x.status).sort()).toEqual(['APPROVED', 'PENDING', 'REJECTED']);
  });
});

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const PREFILL = 'https://docs.google.com/forms/d/e/1FAIpQLSf_test-Form/viewform?usp=pp_url&entry.2222=TEMBO';
const base = {
  title: 'Campus life 2026', description: 'Quick survey', mode: 'EXTERNAL', externalVerify: 'SCRIPT', externalUrl: 'https://forms.gle/AbCdEf123',
  externalQuestionCount: 8, rewardPerResponse: 5, quota: 3, closesAt: inDays(7), ownerContribution: 15,
  category: 'EDUCATION', estMinutes: 5, tags: ['การศึกษา'],
};

describe('แก้ไขแบบสอบถาม + ประวัติการตอบ + รูปปก', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const hook = (id: string, body: object) => request(app.getHttpServer()).post(`/hooks/forms/${id}`).send(body);

  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  async function setup(extra: Record<string, unknown> = {}, balance = 100) {
    const owner = await makeUser(app, { balance });
    const s = (await owner.agent.post('/surveys').send({ ...base, ...extra }).expect(201)).body;
    await hook(s.id, { secret: s.script.secret, ping: true, prefillUrl: PREFILL }).expect(200);
    return { owner, s, secret: s.script.secret as string };
  }

  it('รูปปก: บันทึกตอนสร้าง แสดงในรายการ และลบได้ตอนแก้ไข', async () => {
    const { owner, s } = await setup({ coverUrl: 'https://example.com/cover.jpg' });
    expect(s.coverUrl).toBe('https://example.com/cover.jpg');
    const u = await makeUser(app);
    expect((await u.agent.get('/surveys').expect(200)).body[0].coverUrl).toBe('https://example.com/cover.jpg');
    await owner.agent.patch(`/surveys/${s.id}`).send({ coverUrl: 'http://insecure.example.com/a.jpg' }).expect(400);
    expect((await owner.agent.patch(`/surveys/${s.id}`).send({ coverUrl: '' }).expect(200)).body.coverUrl).toBeNull();
  });

  it('เจ้าของแก้ข้อมูลได้ คนอื่นแก้ไม่ได้ ปิดแล้วแก้ไม่ได้', async () => {
    const { owner, s } = await setup();
    const other = await makeUser(app);
    await other.agent.patch(`/surveys/${s.id}`).send({ title: 'Hacked' }).expect(403);
    const closes = inDays(14);
    const d = (await owner.agent.patch(`/surveys/${s.id}`).send({
      title: 'Campus life 2026 (v2)', description: '', category: 'HEALTH', tags: ['สุขภาพ'], estMinutes: 10,
      closesAt: closes, eligibleFaculties: ['วิศวกรรมศาสตร์'], eligibleYears: [4, 3],
    }).expect(200)).body;
    expect(d).toMatchObject({
      title: 'Campus life 2026 (v2)', description: null, category: 'HEALTH', tags: ['สุขภาพ'], estMinutes: 10,
      closesAt: closes, eligibleFaculties: ['วิศวกรรมศาสตร์'], eligibleYears: [3, 4], rewardPerResponse: 5,
    });
    await owner.agent.patch(`/surveys/${s.id}`).send({ closesAt: inDays(90) }).expect(400);
    await owner.agent.patch(`/surveys/${s.id}`).send({ closesAt: new Date(Date.now() + 10 * 60_000).toISOString() }).expect(400);
    await owner.agent.post(`/surveys/${s.id}/close`).expect(200);
    await owner.agent.patch(`/surveys/${s.id}`).send({ title: 'Too late' }).expect(400);
  });

  it('เพิ่มจำนวนผู้ตอบ (แจกเท่ากัน) → หักเหรียญเพิ่มเข้ากองรางวัล; ลดไม่ได้; เหรียญไม่พอไม่เปลี่ยนอะไร', async () => {
    const { owner, s } = await setup({}, 40);
    const before = await balanceOf(prisma, owner.wallet.id);
    await owner.agent.patch(`/surveys/${s.id}`).send({ quota: 2 }).expect(400);
    const bad = await owner.agent.patch(`/surveys/${s.id}`).send({ quota: 100, title: 'Should not change' }).expect(400);
    expect(bad.body.message).toMatch(/485/);
    expect((await owner.agent.get(`/surveys/${s.id}`).expect(200)).body.title).toBe('Campus life 2026');
    const d = (await owner.agent.patch(`/surveys/${s.id}`).send({ quota: 5 }).expect(200)).body;
    expect(d).toMatchObject({ quota: 5, targetPool: 25, escrowBalance: 25, payableResponses: 5, remainingToFund: 0 });
    expect(await balanceOf(prisma, owner.wallet.id)).toBe(before - 10);
  });

  it('สุ่มจับรางวัล: เพิ่มผู้ตอบไม่ต้องลงเหรียญเพิ่ม (รางวัลคงเดิม)', async () => {
    const { owner, s } = await setup({ rewardMode: 'DRAW', prizes: [20, 10], rewardPerResponse: 20, quota: 5, ownerContribution: 30 });
    const before = await balanceOf(prisma, owner.wallet.id);
    const d = (await owner.agent.patch(`/surveys/${s.id}`).send({ quota: 50 }).expect(200)).body;
    expect(d).toMatchObject({ quota: 50, targetPool: 30, prizes: [20, 10] });
    expect(await balanceOf(prisma, owner.wallet.id)).toBe(before);
  });

  it('ประวัติ: เริ่มแล้วยังไม่ส่ง → ได้เหรียญ / รอจับรางวัล → ได้หรือไม่ได้รางวัล (ข้อความตามภาษา)', async () => {
    const equal = await setup();
    const draw = await setup({ title: 'Lucky draw survey', rewardMode: 'DRAW', prizes: [20], rewardPerResponse: 20, quota: 2, ownerContribution: 20 });
    const u = await makeUser(app, { lang: 'en' });
    expect((await u.agent.get('/surveys/history').expect(200)).body).toEqual([]);

    const st = (await u.agent.post(`/surveys/${equal.s.id}/start`).expect(200)).body;
    let h = (await u.agent.get('/surveys/history').expect(200)).body;
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ state: 'STARTED', coins: 0, survey: { id: equal.s.id, responded: false } });

    await hook(equal.s.id, { secret: equal.secret, codes: [st.code] }).expect(200);
    const st2 = (await u.agent.post(`/surveys/${draw.s.id}/start`).expect(200)).body;
    await hook(draw.s.id, { secret: draw.secret, codes: [st2.code] }).expect(200);
    h = (await u.agent.get('/surveys/history').expect(200)).body;
    expect(h.map((x: { state: string }) => x.state).sort()).toEqual(['AWAITING_DRAW', 'REWARDED']);
    expect(h.find((x: { state: string }) => x.state === 'REWARDED')).toMatchObject({ coins: 5, survey: { responded: true } });

    await draw.owner.agent.post(`/surveys/${draw.s.id}/close`).expect(200);
    h = (await u.agent.get('/surveys/history').expect(200)).body;
    expect(h.find((x: { survey: { id: string } }) => x.survey.id === draw.s.id)).toMatchObject({ state: 'WON', coins: 20, prizeRank: 1 });
    // ประวัติเป็นของแต่ละคน
    expect((await equal.owner.agent.get('/surveys/history').expect(200)).body).toEqual([]);
  });
});

import { INestApplication } from '@nestjs/common';
import { SYSTEM_WALLETS } from '@tembo/db';
import { PrismaService } from '../src/prisma/prisma.service';
import { proRata } from '../src/surveys/pro-rata';
import { SurveysService } from '../src/surveys/surveys.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
type Q = { type: 'SINGLE_CHOICE' | 'MULTI_CHOICE' | 'SHORT_TEXT' | 'LONG_TEXT' | 'SCALE'; title: string; required: boolean; options: string[]; scaleMax?: number };
/** n คำถามแบบเลือกตอบ */
const qs = (n: number): Q[] => Array.from({ length: n }, (_, i) => ({ type: 'SINGLE_CHOICE', title: `ข้อ ${i + 1}`, required: true, options: ['ใช่', 'ไม่ใช่'] }));
const base = { title: 'ความเครียดของนักศึกษา', questions: qs(8), rewardPerResponse: 2, quota: 100, closesAt: inDays(7) };

describe('Surveys: escrow / ค่าโพสต์ / ระบบสมทบ / เพื่อนสนับสนุน', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let surveys: SurveysService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    surveys = app.get(SurveysService);
  });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  /** คำตอบที่ถูกต้องสำหรับทุกคำถามของแบบสอบถาม */
  const ans = async (surveyId: string) => {
    const questions = await prisma.surveyQuestion.findMany({ where: { surveyId } });
    return Object.fromEntries(questions.map((q) => [q.id,
      q.type === 'SINGLE_CHOICE' ? 0 : q.type === 'MULTI_CHOICE' ? [0] : q.type === 'SCALE' ? 1 : 'ตอบ']));
  };

  it('proRata แบ่งพอดีและเศษไปคนที่มีเศษมากก่อน', () => {
    expect(proRata(200, [100, 100, 100, 100, 100])).toEqual([40, 40, 40, 40, 40]);
    expect(proRata(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(proRata(7, [5, 0, 2])).toEqual([5, 0, 2]);
    expect(proRata(0, [5, 5])).toEqual([0, 0]);
  });

  it('ไม่มีรางวัลขั้นต่ำตามจำนวนข้อ · จำนวนข้อสูงสุด 50 · เปิดรับไม่เกิน 60 วัน', async () => {
    const { agent } = await makeUser(app);
    // นโยบายใหม่ไม่มีรางวัลขั้นต่ำตามจำนวนข้อ
    await agent.post('/surveys').send({ ...base, questions: qs(25), rewardPerResponse: 1, quota: 10, ownerContribution: 10 }).expect(201);
    await agent.post('/surveys').send({ ...base, questions: qs(51), rewardPerResponse: 20, ownerContribution: 50 }).expect(400);
    await agent.post('/surveys').send({ ...base, closesAt: inDays(61), ownerContribution: 50 }).expect(400);
  });

  it('โพสต์ฟรี 5 ครั้ง/เดือน (แบบสอบถาม + กิจกรรม รวมกัน) แล้วเสียค่าโพสต์ 50 · ไม่ยืนยันเสียทุกโพสต์ · ไม่มีรางวัลก็โพสต์ได้', async () => {
    const { agent, wallet } = await makeUser(app, { balance: 300 });
    const q0 = (await agent.get('/surveys/quote').expect(200)).body;
    expect(q0.posting).toMatchObject({ verified: true, freePerMonth: 5, usedThisMonth: 0, freeLeft: 5, nextFee: 0 });

    const s1 = (await agent.post('/surveys').send({ ...base, ownerContribution: 100 }).expect(201)).body;
    expect(s1).toMatchObject({ status: 'OPEN', postFee: 0, targetPool: 200, escrowBalance: 100, remainingToFund: 100, payableResponses: 50 });
    expect(await balanceOf(prisma, wallet.id)).toBe(200);
    // ไม่มีรางวัล (No Reward) — ไม่ต้องลงเหรียญ และรับคำตอบได้ทันที
    const free = (await agent.post('/surveys').send({ ...base, rewardPerResponse: 0, quota: 30, ownerContribution: 0 }).expect(201)).body;
    expect(free).toMatchObject({ status: 'OPEN', postFee: 0, targetPool: 0, payableResponses: 30 });
    const r = await makeUser(app, { balance: 0 });
    expect((await r.agent.post(`/surveys/${free.id}/responses`).send({ answers: await ans(free.id) }).expect(200)).body).toMatchObject({ reward: 0, balance: 0 });
    for (let i = 0; i < 3; i++) await agent.post('/surveys').send({ ...base, rewardPerResponse: 0, ownerContribution: 0 }).expect(201);
    expect((await agent.get('/surveys/quote')).body.posting).toMatchObject({ usedThisMonth: 5, freeLeft: 0, nextFee: 50 });
    const paid = (await agent.post('/surveys').send({ ...base, rewardPerResponse: 0, ownerContribution: 0 }).expect(201)).body;
    expect(paid.postFee).toBe(50);
    expect(await balanceOf(prisma, wallet.id)).toBe(150);
    expect(await balanceOf(prisma, SYSTEM_WALLETS.BURN)).toBe(50);

    // ยังไม่ยืนยันอีเมลมหาวิทยาลัย: เสียค่าบริการ 50 ทุกโพสต์ (เลือกให้รางวัลหรือไม่ก็ได้)
    const guest = await makeUser(app, { cmu: false, balance: 60 });
    expect((await guest.agent.get('/surveys/quote')).body.posting).toMatchObject({ verified: false, freeLeft: 0, nextFee: 50 });
    const g = (await guest.agent.post('/surveys').send({ ...base, rewardPerResponse: 0, ownerContribution: 0 }).expect(201)).body;
    expect(g.postFee).toBe(50);
    await guest.agent.post('/surveys').send({ ...base, rewardPerResponse: 0, ownerContribution: 0 }).expect(400); // เหรียญไม่พอ
    // แก้ไขโพสต์เดิมไม่เสียค่าโพสต์ซ้ำ
    await guest.agent.patch(`/surveys/${g.id}`).send({ title: 'แก้ชื่อแบบสอบถาม' }).expect(200);
    expect(await balanceOf(prisma, guest.wallet.id)).toBe(10);
  });

  it('แอดมินปรับค่าตั้ง: โควตาฟรี / ค่าโพสต์ / รางวัลต่ำสุด / สิทธิ์ผู้ไม่ยืนยัน', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const user = await makeUser(app, { balance: 100 });
    await user.agent.get('/admin/policy/settings').expect(403);
    const cur = (await admin.agent.get('/admin/policy/settings').expect(200)).body;
    expect(cur).toMatchObject({ freePostsPerMonth: 5, postFee: 50, tutorFeePercent: 5 });
    await admin.agent.put('/admin/policy/settings').send({ ...cur, minReward: 10, maxReward: 5 }).expect(400);
    await admin.agent.put('/admin/policy/settings').send({ ...cur, freePostsPerMonth: 0, postFee: 20, minReward: 3, unverifiedCanPost: { survey: false, event: true, tutor: false } }).expect(200);

    expect((await user.agent.get('/policy').expect(200)).body.allowance).toMatchObject({ freeLeft: 0, nextFee: 20 });
    const low = await user.agent.post('/surveys').send({ ...base, ownerContribution: 100 }).expect(400); // 2 < 3
    expect(low.body.message).toMatch(/3/);
    const s = (await user.agent.post('/surveys').send({ ...base, rewardPerResponse: 3, quota: 10, ownerContribution: 30 }).expect(201)).body;
    expect(s.postFee).toBe(20);
    const guest = await makeUser(app, { cmu: false });
    expect((await guest.agent.post('/surveys').send({ ...base, rewardPerResponse: 3, ownerContribution: 3 }).expect(403)).body.message).toMatch(/cmu\.ac\.th/);
  });

  it('Coin ไม่พอ = ไม่สร้างอะไรเลย และลงเกินยอดรางวัลรวมไม่ได้', async () => {
    const { agent, wallet } = await makeUser(app, { balance: 30 });
    await agent.post('/surveys').send({ ...base, ownerContribution: 50 }).expect(400);
    expect(await prisma.survey.count()).toBe(0);
    expect(await balanceOf(prisma, wallet.id)).toBe(30);
    const r = await agent.post('/surveys').send({ ...base, quota: 10, ownerContribution: 21 }).expect(400);
    expect(r.body.message).toMatch(/สูงสุด 20/);
    await agent.post('/surveys').send({ ...base, ownerContribution: 1 }).expect(400); // ต่ำกว่ารางวัล 1 คน
  });

  it('เฉพาะ มช. (verifiedOnly): คนไม่ยืนยันตอบไม่ได้ · ผลลัพธ์แยกนับผู้ตอบที่ยืนยันแล้ว', async () => {
    const owner = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 10, quota: 5, ownerContribution: 50, verifiedOnly: true }).expect(201)).body;
    expect(s).toMatchObject({ verifiedOnly: true, ownerVerified: true });
    const guest = await makeUser(app, { cmu: false });
    const d = (await guest.agent.get(`/surveys/${s.id}`).expect(200)).body;
    expect(d).toMatchObject({ canRespond: false, respondBlockedReason: expect.stringMatching(/เฉพาะนักศึกษา มช\./) });
    await guest.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(400);
    await owner.agent.patch(`/surveys/${s.id}`).send({ verifiedOnly: false }).expect(200);
    await guest.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    const a = await makeUser(app);
    await a.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    expect((await owner.agent.get(`/surveys/${s.id}/results`).expect(200)).body).toMatchObject({ responses: 2, verifiedResponses: 1 });
  });

  it('Request Support: ต้องยืนยัน CMU, รอแอดมิน, อนุมัติ/ปรับจำนวนได้, ใช้งบสนับสนุน และมีเพดานต่อโพสต์/ต่อคน', async () => {
    const nonCmu = await makeUser(app, { cmu: false });
    const r = await nonCmu.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100 }).expect(400);
    expect(r.body.message).toMatch(/cmu\.ac\.th/);

    const owner = await makeUser(app, { balance: 300 });
    const admin = await makeUser(app, { role: 'ADMIN' });
    // เพดาน: 20/คน × 10 คน = 200 · ต่อโพสต์ 500
    const cap = await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 30, quota: 10, ownerContribution: 30, supportAmount: 250 }).expect(400);
    expect(cap.body.message).toMatch(/200/);
    // 2 × 100 = 200 → ขอสนับสนุน 100, ผู้โพสต์ลง 100
    const s = (await owner.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100, supportReason: 'งานวิจัยสุขภาพจิตของนักศึกษา' }).expect(201)).body;
    expect(s).toMatchObject({ status: 'PENDING_REVIEW', subsidyStatus: 'PENDING', subsidyAmount: 100, remainingToFund: 0 });
    const respondent = await makeUser(app);
    await respondent.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(400); // ยังรอตรวจ

    await owner.agent.get('/admin/policy/support').expect(403);
    const queue = (await admin.agent.get('/admin/policy/support').expect(200)).body;
    expect(queue).toEqual([expect.objectContaining({ id: s.id, kind: 'SURVEY', requested: 100, participants: 100, reason: 'งานวิจัยสุขภาพจิตของนักศึกษา' })]);
    expect((await admin.agent.get('/admin/policy/overview').expect(200)).body.budget).toMatchObject({ total: 5000, used: 0, pending: 100 });
    // แอดมินปรับลดเหลือ 60 → ผู้โพสต์/เพื่อนเติมส่วนที่ขาดได้
    await admin.agent.post(`/admin/policy/support/survey/${s.id}`).send({ approve: true, amount: 60 }).expect(200);
    await admin.agent.post(`/admin/policy/support/survey/${s.id}`).send({ approve: true }).expect(409);
    const after = (await owner.agent.get(`/surveys/${s.id}`).expect(200)).body;
    expect(after).toMatchObject({ status: 'OPEN', subsidyStatus: 'APPROVED', subsidyAmount: 60, escrowBalance: 160, remainingToFund: 40, funded: { owner: 100, system: 60, sponsors: 0 } });
    expect((await admin.agent.get('/admin/policy/overview')).body.budget).toMatchObject({ used: 60, pending: 0, remaining: 4940 });
  });

  it('แอดมินปฏิเสธคำขอสนับสนุน → เปิดรับได้ตามปกติ และยอดที่ขอไว้กลับมาให้เพื่อนเติมได้', async () => {
    const owner = await makeUser(app);
    const admin = await makeUser(app, { role: 'ADMIN' });
    const s = (await owner.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100 }).expect(201)).body;
    await admin.agent.post(`/admin/policy/support/survey/${s.id}`).send({ approve: false, note: 'ไม่ใช่งานวิจัย' }).expect(200);
    const d = (await owner.agent.get(`/surveys/${s.id}`).expect(200)).body;
    expect(d).toMatchObject({ status: 'OPEN', subsidyStatus: 'REJECTED', subsidyAmount: 0, remainingToFund: 100, subsidyNote: 'ไม่ใช่งานวิจัย' });
  });

  it('งบสนับสนุนไม่พอ → ขอเกินงบที่เหลือไม่ได้', async () => {
    const admin = await makeUser(app, { role: 'ADMIN' });
    const cur = (await admin.agent.get('/admin/policy/settings')).body;
    await admin.agent.put('/admin/policy/settings').send({ ...cur, supportTotalBudget: 150 }).expect(200);
    const a = await makeUser(app);
    await a.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100 }).expect(201);
    const owner = await makeUser(app);
    const q = (await owner.agent.get('/surveys/quote').expect(200)).body;
    expect(q.support).toMatchObject({ total: 150, pending: 100, remaining: 50, eligible: true });
    const r = await owner.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100 }).expect(400);
    expect(r.body.message).toMatch(/50/);
  });

  it('เพื่อนสนับสนุนได้ไม่เกินยอดที่ขาด ผู้สนับสนุนตอบไม่ได้ และตอบแล้วสนับสนุนไม่ได้', async () => {
    const owner = await makeUser(app);
    const friend = await makeUser(app, { balance: 500 });
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 5, ownerContribution: 100 }).expect(201)).body;
    const r = await friend.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 401 }).expect(400);
    expect(r.body.message).toMatch(/ไม่เกิน 400/);
    const d = (await friend.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 150 }).expect(200)).body;
    expect(d).toMatchObject({ myContribution: 150, remainingToFund: 250, funded: { sponsors: 150, sponsorCount: 1 }, canRespond: false });
    await friend.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 50 }).expect(200); // ลงเพิ่มได้ รวมเป็นแถวเดียว
    expect(await prisma.surveyContribution.count({ where: { surveyId: s.id, kind: 'SPONSOR' } })).toBe(1);

    const rr = await friend.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(400);
    expect(rr.body.message).toMatch(/สนับสนุน/);
    await owner.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(400);

    const resp = await makeUser(app);
    await resp.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    await resp.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 10 }).expect(400);
  });

  it('จ่ายรางวัล: คนไม่ยืนยันตอบได้แต่ไม่ได้เหรียญ, ตอบได้ครั้งเดียว, Coin ใน Escrow หมดแล้วรับเพิ่มไม่ได้', async () => {
    const owner = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 10, quota: 5, ownerContribution: 20 }).expect(201)).body;
    const nonCmu = await makeUser(app, { cmu: false });
    expect((await nonCmu.agent.get(`/surveys/${s.id}`).expect(200)).body).toMatchObject({ canRespond: true, noCoinReason: expect.stringMatching(/cmu\.ac\.th/) });
    expect((await nonCmu.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200)).body).toEqual({ reward: 0, entered: false, noCoin: true, balance: 100 });

    const a = await makeUser(app, { balance: 0 });
    expect((await a.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200)).body).toEqual({ reward: 10, entered: false, noCoin: false, balance: 10 });
    await a.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(409);
    const b = await makeUser(app);
    await b.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    const c = await makeUser(app);
    expect((await c.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(400)).body.message).toMatch(/หมดแล้ว/);
    // ผู้โพสต์เติม แล้วคนที่ 3 ตอบได้
    await owner.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 10 }).expect(200);
    await c.agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    expect((await owner.agent.get(`/surveys/${s.id}`)).body).toMatchObject({ responsesCount: 4, escrowBalance: 0, funded: { owner: 30 } }); // รวมคนที่ยังไม่ยืนยัน 1 คน
  });

  it('กรณี C: ตอบ 60 จาก 100 คน แล้วหมดเวลา → คืน 200 Coin ตามสัดส่วน 1:1:3 (40 ต่อราย)', async () => {
    const owner = await makeUser(app, { balance: 100 });
    const admin = await makeUser(app, { role: 'ADMIN' });
    const friends = await Promise.all([1, 2, 3].map(() => makeUser(app, { balance: 100 })));
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 5, ownerContribution: 100, supportAmount: 100 }).expect(201)).body;
    await admin.agent.post(`/admin/policy/support/survey/${s.id}`).send({ approve: true }).expect(200);
    for (const f of friends) await f.agent.post(`/surveys/${s.id}/sponsor`).send({ amount: 100 }).expect(200);
    expect((await owner.agent.get(`/surveys/${s.id}`)).body).toMatchObject({ escrowBalance: 500, remainingToFund: 0 });

    for (let i = 0; i < 60; i++) {
      const r = await makeUser(app, { balance: 0 });
      await surveys.recordResponse(r.user.id, s.id, await ans(s.id));
    }
    const burnBefore = await balanceOf(prisma, SYSTEM_WALLETS.BURN);
    await prisma.survey.update({ where: { id: s.id }, data: { closesAt: new Date(Date.now() - 1000) } });
    expect(await surveys.closeExpired()).toBe(1);

    const d = (await owner.agent.get(`/surveys/${s.id}`)).body;
    expect(d).toMatchObject({ status: 'CLOSED', responsesCount: 60, escrowBalance: 0 });
    expect(await balanceOf(prisma, owner.wallet.id)).toBe(40);
    for (const f of friends) expect(await balanceOf(prisma, f.wallet.id)).toBe(40);
    expect(await balanceOf(prisma, SYSTEM_WALLETS.BURN)).toBe(burnBefore + 40); // ส่วนของระบบกลับเข้าระบบ
    expect(await surveys.closeExpired()).toBe(0);
  });

  it('ครบโควตาแล้วปิดเองและคืนส่วนเกิน / ผู้โพสต์กดปิดเองได้ คนอื่นปิดไม่ได้', async () => {
    const owner = await makeUser(app, { balance: 100 });
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 10, quota: 2, ownerContribution: 20 }).expect(201)).body;
    for (let i = 0; i < 2; i++) await (await makeUser(app)).agent.post(`/surveys/${s.id}/responses`).send({ answers: await ans(s.id) }).expect(200);
    expect((await owner.agent.get(`/surveys/${s.id}`)).body.status).toBe('CLOSED');

    const s2 = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 10, quota: 5, ownerContribution: 50 }).expect(201)).body;
    const before = await balanceOf(prisma, owner.wallet.id);
    await (await makeUser(app)).agent.post(`/surveys/${s2.id}/close`).expect(403);
    await (await makeUser(app)).agent.post(`/surveys/${s2.id}/responses`).send({ answers: await ans(s2.id) }).expect(200);
    const closed = (await owner.agent.post(`/surveys/${s2.id}/close`).expect(200)).body;
    expect(closed).toMatchObject({ status: 'CLOSED', escrowBalance: 0 });
    expect(await balanceOf(prisma, owner.wallet.id)).toBe(before + 40); // ค่าโพสต์ไม่คืน
    await owner.agent.post(`/surveys/${s2.id}/close`).expect(400);
  });

  it('ปิดก่อนแอดมินตรวจ → คำขอสนับสนุนถูกยกเลิก ไม่กินงบ', async () => {
    const owner = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send({ ...base, ownerContribution: 100, supportAmount: 100 }).expect(201)).body;
    await owner.agent.post(`/surveys/${s.id}/close`).expect(200);
    expect((await owner.agent.get('/surveys/quote')).body.support).toMatchObject({ pending: 0, used: 0, remaining: 5000 });
    expect(await balanceOf(prisma, owner.wallet.id)).toBe(100);
  });

  it('ยิงตอบพร้อมกัน 25 คน แต่โควตา 10 → จ่ายพอดี 10 คนแล้วปิด', async () => {
    const owner = await makeUser(app, { balance: 100 });
    const s = (await owner.agent.post('/surveys').send({ ...base, rewardPerResponse: 5, quota: 10, ownerContribution: 50 }).expect(201)).body;
    const users = await Promise.all(Array.from({ length: 25 }, () => makeUser(app, { balance: 0 })));
    const a = await ans(s.id);
    const results = await Promise.allSettled(users.map((u) => surveys.recordResponse(u.user.id, s.id, a)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    const d = await prisma.survey.findUniqueOrThrow({ where: { id: s.id }, include: { escrowWallet: true } });
    expect(d).toMatchObject({ status: 'CLOSED', responsesCount: 10 });
    expect(d.escrowWallet.balance).toBe(0);
    expect(await prisma.surveyResponse.count({ where: { surveyId: s.id } })).toBe(10);
  });

  it('รายการแบบสอบถามที่เปิดอยู่ และของฉัน', async () => {
    const owner = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send({ ...base, ownerContribution: 20 }).expect(201)).body;
    const other = await makeUser(app);
    const list = (await other.agent.get('/surveys').expect(200)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: s.id, payableResponses: 10, ownerName: owner.user.displayName });
    expect((await other.agent.get('/surveys/mine').expect(200)).body).toHaveLength(0);
    expect((await owner.agent.get('/surveys/mine').expect(200)).body).toHaveLength(1);
    await other.agent.get('/surveys/nope').expect(404);
  });
});

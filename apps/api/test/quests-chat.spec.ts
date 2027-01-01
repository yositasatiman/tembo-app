import { INestApplication } from '@nestjs/common';
import { bkkDay, questWindow } from '@tembo/shared';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const survey = { title: 'แบบสอบถาม', questions: [{ type: 'SHORT_TEXT', title: 'ข้อ 1', required: true, options: [] }], rewardPerResponse: 2, quota: 1, closesAt: inHours(48), ownerContribution: 2 };
const event = { title: 'งานทดสอบ', description: 'รายละเอียดงานทดสอบ', hostName: 'ชมรม', category: 'CLUB', location: 'มช.', startsAt: inHours(48), endsAt: inHours(50) };
type Q = { id: string; status: string; progress: number; stage: number | null };

describe('ภารกิจ + แชท', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('รอบเวลา: วัน / สัปดาห์ (จันทร์) / ภาคการศึกษา ตามเวลาไทย', () => {
    const t = new Date('2026-12-01T18:30:00Z'); // 2 ธ.ค. 01:30 เวลาไทย (วันพุธ)
    expect(bkkDay(t)).toBe('2026-12-02');
    expect(questWindow('WEEKLY', t).key).toBe('W2026-11-30');
    expect(questWindow('SEMESTER', t).key).toBe('2569-2');
    expect(questWindow('SEMESTER', new Date('2027-02-10T00:00:00Z')).key).toBe('2569-2');
    expect(questWindow('SEMESTER', new Date('2026-07-01T00:00:00Z')).key).toBe('2569-1');
    expect(questWindow('SEMESTER', new Date('2027-04-15T00:00:00Z')).key).toBe('2569-S');
  });

  it('ภารกิจ: เข้าแอป → รับรางวัลรายวัน, รับซ้ำไม่ได้, ด่านถัดไปล็อกจนรับด่านก่อน, streak', async () => {
    const u = await makeUser(app, { balance: 0 });
    await prisma.user.update({ where: { id: u.user.id }, data: { interests: ['ดนตรี'] } });
    // เคยเข้าเมื่อวาน + 2 วันก่อน
    const day = (n: number) => bkkDay(new Date(Date.now() - n * 86_400_000));
    await prisma.userActiveDay.createMany({ data: [{ userId: u.user.id, day: day(1) }, { userId: u.user.id, day: day(2) }] });
    let o = (await u.agent.get('/quests').expect(200)).body;
    expect(o.activeToday).toBe(false);
    expect(o.streak).toBe(2);
    await u.agent.get('/me').expect(200);
    o = (await u.agent.get('/quests').expect(200)).body;
    expect(o.streak).toBe(3);
    const q = (id: string) => o.quests.find((x: Q) => x.id === id);
    expect(q('d-visit').status).toBe('READY');
    expect(q('s1-profile')).toMatchObject({ status: 'READY', stage: 1 });
    expect(q('s2-survey5')).toMatchObject({ status: 'LOCKED', stage: 2 });
    expect(o.ready).toBe(2);
    expect(o.level).toBe(1);

    await u.agent.post('/quests/s2-survey5/claim').expect(400);
    await u.agent.post('/quests/d-survey/claim').expect(400);
    const r = (await u.agent.post('/quests/d-visit/claim').expect(200)).body;
    expect(r).toMatchObject({ reward: 1, balance: 1, quest: { status: 'CLAIMED' } });
    const dup = await u.agent.post('/quests/d-visit/claim').expect(400);
    expect(dup.body.message).toContain('รับรางวัล');
    const r2 = (await u.agent.post('/quests/s1-profile/claim').expect(200)).body;
    expect(r2.balance).toBe(6);
    expect(r2.overview.quests.find((x: Q) => x.id === 's2-survey5').status).toBe('IN_PROGRESS');
    expect(r2.overview).toMatchObject({ totalClaimed: 2, level: 2, semester: { claimed: 2, goal: 20 } });
    // ข้อความแปลตามภาษา (ผู้ใช้ทดสอบใช้ภาษาไทย)
    expect(r2.overview.quests[0].title).toBe('เข้ามาวันนี้');

    // ตอบแบบสอบถาม 1 แบบ → ภารกิจรายวันพร้อมรับ, ความคืบหน้าด่าน 2 = 1/5
    const owner = await makeUser(app);
    const s = (await owner.agent.post('/surveys').send(survey).expect(201)).body;
    await prisma.surveyResponse.create({ data: { surveyId: s.id, userId: u.user.id, reward: 0 } });
    o = (await u.agent.get('/quests').expect(200)).body;
    expect(q('d-survey').status).toBe('READY');
    expect(q('s2-survey5').progress).toBe(1);
    // เจ้าของแบบสอบถาม: โพสต์แล้ว 1 + มีคนตอบ 1
    const ow = (await owner.agent.get('/quests').expect(200)).body;
    expect(ow.quests.find((x: Q) => x.id === 's6-post').status).toBe('LOCKED');

    const h = (await u.agent.get('/quests/history').expect(200)).body;
    expect(h.map((x: { questId: string }) => x.questId)).toEqual(['s1-profile', 'd-visit']);
    const types = (await u.agent.get('/notifications').expect(200)).body.items.map((i: { type: string }) => i.type);
    expect(types).toEqual(['QUEST_COMPLETED', 'QUEST_COMPLETED']);
    await u.agent.post('/quests/nope/claim').expect(404);
    await assertLedgerInvariant(prisma);
  });

  it('แชท: ขอ → รับ → ส่งข้อความ/แชร์, อ่านแล้ว, ยังไม่รับส่งไม่ได้, คนนอกเข้าไม่ได้', async () => {
    const a = await makeUser(app, { name: 'Alice' });
    const b = await makeUser(app, { name: 'Bob' });
    const c = await makeUser(app, { name: 'Carol' });
    const unverified = await makeUser(app, { cmu: false });
    // คนที่ยังไม่ยืนยัน มช. เริ่มทักคนแปลกหน้าไม่ได้ (กันสแปม) แต่ตอบคนที่ทักมาก่อนได้ (เห็นว่าไม่มีป้ายติ๊กฟ้า)
    const target = await makeUser(app, { name: 'Dan' });
    await unverified.agent.post('/chat/requests').send({ userId: target.user.id }).expect(403);
    await target.agent.post('/chat/requests').send({ userId: unverified.user.id }).expect(200);
    expect((await unverified.agent.post('/chat/requests').send({ userId: target.user.id }).expect(200)).body).toMatchObject({ status: 'ACCEPTED', other: { name: 'Dan', verified: true } });
    expect((await target.agent.get('/chat').expect(200)).body[0].other.verified).toBe(false);
    await a.agent.post('/chat/requests').send({ userId: a.user.id }).expect(400);

    expect((await a.agent.get('/chat/users?q=bo').expect(200)).body.map((x: { name: string }) => x.name)).toEqual(['Bob']);
    const conv = (await a.agent.post('/chat/requests').send({ userId: b.user.id, intro: 'สวัสดี' }).expect(200)).body;
    expect(conv).toMatchObject({ status: 'PENDING', incoming: false, other: { name: 'Bob' } });
    expect((await a.agent.post('/chat/requests').send({ userId: b.user.id }).expect(200)).body.id).toBe(conv.id);
    expect((await b.agent.get('/chat/unread').expect(200)).body).toEqual({ unread: 0, requests: 1 });
    expect((await b.agent.get('/chat').expect(200)).body[0]).toMatchObject({ id: conv.id, incoming: true, intro: 'สวัสดี' });
    await a.agent.post(`/chat/${conv.id}/messages`).send({ body: 'hi', clientId: 'client-0001' }).expect(403);
    await a.agent.post(`/chat/${conv.id}/accept`).expect(400); // คนขอรับเองไม่ได้
    await c.agent.get(`/chat/${conv.id}`).expect(404);
    expect((await b.agent.get(`/chat/users/${a.user.id}`).expect(200)).body.conversation).toMatchObject({ id: conv.id, status: 'PENDING', requestedByMe: false });

    await b.agent.post(`/chat/${conv.id}/accept`).expect(200);
    const m1 = (await a.agent.post(`/chat/${conv.id}/messages`).send({ body: 'สวัสดี Bob', clientId: 'client-0001' }).expect(200)).body;
    // ส่งซ้ำด้วย clientId เดิม → ได้ข้อความเดิม ไม่ซ้ำ
    expect((await a.agent.post(`/chat/${conv.id}/messages`).send({ body: 'สวัสดี Bob', clientId: 'client-0001' }).expect(200)).body.id).toBe(m1.id);
    await a.agent.post(`/chat/${conv.id}/messages`).send({ body: 'อีกข้อความ', clientId: 'client-0002' }).expect(200);
    await a.agent.post(`/chat/${conv.id}/messages`).send({ body: '   ', clientId: 'client-0003' }).expect(400);
    const ev = (await a.agent.post('/events').send(event).expect(201)).body;
    await a.agent.post(`/chat/${conv.id}/messages`).send({ body: '', share: { type: 'EVENT', id: ev.id }, clientId: 'client-0004' }).expect(400); // ยังไม่อนุมัติ
    const s = (await a.agent.post('/surveys').send(survey).expect(201)).body;
    await a.agent.post(`/chat/${conv.id}/messages`).send({ body: 'ช่วยตอบหน่อย', share: { type: 'SURVEY', id: s.id }, clientId: 'client-0005' }).expect(200);

    expect((await b.agent.get('/chat/unread').expect(200)).body).toEqual({ unread: 3, requests: 0 });
    // แจ้งเตือนแชทขึ้นที่ไอคอนแชทเท่านั้น ไม่ขึ้นที่กระดิ่ง
    const bell = (await b.agent.get('/notifications').expect(200)).body;
    expect(bell.items.filter((i: { type: string }) => i.type.startsWith('CHAT_'))).toHaveLength(0);
    expect(bell.unread).toBe(0);
    const d = (await b.agent.get(`/chat/${conv.id}`).expect(200)).body;
    expect(d.messages.map((m: { body: string }) => m.body)).toEqual(['สวัสดี Bob', 'อีกข้อความ', 'ช่วยตอบหน่อย']);
    expect(d.messages[2].share).toMatchObject({ type: 'SURVEY', id: s.id, title: 'แบบสอบถาม' });
    expect((await b.agent.get('/chat/unread').expect(200)).body.unread).toBe(0);
    expect((await b.agent.get('/notifications/unread-count').expect(200)).body.unread).toBe(0);
    const da = (await a.agent.get(`/chat/${conv.id}`).expect(200)).body;
    expect(da.messages.every((m: { read: boolean; mine: boolean }) => m.mine && m.read)).toBe(true);
    expect((await a.agent.get('/chat').expect(200)).body[0].last).toMatchObject({ body: 'ช่วยตอบหน่อย', mine: true, share: 'SURVEY' });

    // ภารกิจ "ทักทายเพื่อนใหม่" นับทั้ง 2 ฝ่าย
    const qb = (await b.agent.get('/quests').expect(200)).body.quests.find((x: Q) => x.id === 's5-chat');
    expect(qb.status).toBe('LOCKED'); // ด่านก่อนหน้ายังไม่ผ่าน
  });

  it('แชท: ปฏิเสธ / ยกเลิกคำขอ / บล็อก / รายงาน → แอดมินเห็น', async () => {
    const a = await makeUser(app, { name: 'Alice' });
    const b = await makeUser(app, { name: 'Bob' });
    const admin = await makeUser(app, { role: 'ADMIN' });
    const c1 = (await a.agent.post('/chat/requests').send({ userId: b.user.id }).expect(200)).body;
    await b.agent.post(`/chat/${c1.id}/decline`).expect(200);
    expect((await b.agent.get('/chat').expect(200)).body).toHaveLength(0);
    expect((await a.agent.get('/chat').expect(200)).body[0].status).toBe('DECLINED');
    await a.agent.post('/chat/requests').send({ userId: b.user.id }).expect(400); // ขอซ้ำทันทีไม่ได้
    // B เป็นฝ่ายขอเองได้ แล้ว A ขอกลับ = รับอัตโนมัติ
    const c2 = (await b.agent.post('/chat/requests').send({ userId: a.user.id }).expect(200)).body;
    expect(c2).toMatchObject({ id: c1.id, status: 'PENDING' });
    expect((await a.agent.post('/chat/requests').send({ userId: b.user.id }).expect(200)).body.status).toBe('ACCEPTED');

    await a.agent.post(`/chat/users/${b.user.id}/block`).expect(200);
    await b.agent.post(`/chat/${c1.id}/messages`).send({ body: 'hey', clientId: 'client-0100' }).expect(403);
    await a.agent.post(`/chat/${c1.id}/messages`).send({ body: 'hey', clientId: 'client-0101' }).expect(403);
    expect((await a.agent.get(`/chat/${c1.id}`).expect(200)).body).toMatchObject({ blockedByMe: true, blockedMe: false });
    expect((await b.agent.get('/chat/users?q=ali').expect(200)).body).toHaveLength(0);
    await b.agent.get(`/chat/users/${a.user.id}`).expect(404);
    await a.agent.delete(`/chat/users/${b.user.id}/block`).expect(200);
    await b.agent.post(`/chat/${c1.id}/messages`).send({ body: 'hey', clientId: 'client-0102' }).expect(200);

    await a.agent.post(`/chat/users/${b.user.id}/report`).send({ reason: 'SPAM', detail: 'ส่งลิงก์แปลก ๆ', conversationId: c1.id }).expect(200);
    await a.agent.post(`/chat/users/${b.user.id}/report`).send({ reason: 'NOPE' }).expect(400);
    await a.agent.get('/admin/reports').expect(403);
    const reports = (await admin.agent.get('/admin/reports').expect(200)).body;
    expect(reports).toMatchObject([{ reason: 'SPAM', reporter: { name: 'Alice' }, reported: { name: 'Bob' }, resolved: false }]);
    await admin.agent.post(`/admin/reports/${reports[0].id}/resolve`).expect(200);
    await admin.agent.post(`/admin/reports/${reports[0].id}/resolve`).expect(404);

    // ยกเลิกคำขอที่ยังไม่ตอบ
    const cc = await makeUser(app);
    const c3 = (await a.agent.post('/chat/requests').send({ userId: cc.user.id }).expect(200)).body;
    await a.agent.delete(`/chat/${c3.id}/request`).expect(200);
    expect((await cc.agent.get('/chat').expect(200)).body).toHaveLength(0);
    expect((await cc.agent.get('/notifications/unread-count').expect(200)).body.unread).toBe(0);
  });
});

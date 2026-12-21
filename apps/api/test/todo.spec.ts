import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

describe('To-do และสนใจลงโฆษณา', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('To-do: แบบสอบถามที่เริ่มแล้วยังไม่ส่ง + ยืนยันอีเมล มช.', async () => {
    const owner = await makeUser(app);
    const u = await makeUser(app, { cmu: false });
    const s = (await owner.agent.post('/surveys').send({ title: 'การใช้ AI ในการเรียน', mode: 'EXTERNAL', externalUrl: 'https://docs.google.com/forms/d/e/abc/viewform', externalQuestionCount: 5, questions: [], rewardPerResponse: 0, quota: 10, closesAt: inDays(5), ownerContribution: 0 }).expect(201)).body;
    await prisma.surveyStart.create({ data: { surveyId: s.id, userId: u.user.id } });
    const t = (await u.agent.get('/todo').expect(200)).body;
    expect(t.items.map((i: { title: string }) => i.title)).toEqual(expect.arrayContaining(['ทำแบบสอบถาม "การใช้ AI ในการเรียน" ให้เสร็จ', 'ยืนยันอีเมล @cmu.ac.th']));
    expect(t.pending).toBeGreaterThanOrEqual(2);
  });

  it('กด "สนใจลงโฆษณา" → เปิดห้องแชทกับแอดมินและส่งข้อความให้ทันที (ไม่ต้องรอรับคำขอ)', async () => {
    const u = await makeUser(app, { cmu: false });
    await u.agent.post('/ads/inquiry').send({ placement: 'SIDEBAR' }).expect(404); // ยังไม่มีแอดมิน
    const admin = await makeUser(app, { role: 'ADMIN' });
    const r = (await u.agent.post('/ads/inquiry').send({ placement: 'SIDEBAR', organization: 'ร้านกาแฟหน้ามอ', note: 'อยากลง 2 สัปดาห์' }).expect(200)).body;
    const room = (await admin.agent.get(`/chat/${r.conversationId}`).expect(200)).body;
    expect(room.status).toBe('ACCEPTED');
    expect(room.messages.at(-1).body).toMatch(/สนใจลงโฆษณา[\s\S]*กล่องด้านข้าง 300 × 250[\s\S]*ร้านกาแฟหน้ามอ[\s\S]*2 สัปดาห์/);
    // กดซ้ำใช้ห้องเดิม
    expect((await u.agent.post('/ads/inquiry').send({}).expect(200)).body.conversationId).toBe(r.conversationId);
    // แอดมินเห็นที่ไอคอนแชท (ไม่ใช่กระดิ่ง)
    expect((await admin.agent.get('/chat').expect(200)).body.map((c: { id: string }) => c.id)).toContain(r.conversationId);
    expect((await admin.agent.get('/notifications').expect(200)).body.items.filter((i: { type: string }) => i.type.startsWith('CHAT_'))).toHaveLength(0);
  });
});

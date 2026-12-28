import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

describe('สนใจลงโฆษณา', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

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

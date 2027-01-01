import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

describe('Reminder (คอลัมน์ขวา)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('กิจกรรมที่ลงทะเบียน/รอคิว/ที่ตัวเองจัด เรียงตามวันที่ใกล้สุด พร้อมนับถอยหลัง · ไม่มีแบบสอบถาม', async () => {
    const org = await makeUser(app, { balance: 100, name: 'Organizer' });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    const mk = async (title: string, h: number, capacity?: number) => {
      const ev = (await org.agent.post('/events').send({ title, description: 'รายละเอียดกิจกรรมทดสอบ', hostName: 'ชมรม', category: 'CLUB', tags: [], location: 'อ่างแก้ว', startsAt: inHours(h), endsAt: inHours(h + 2), capacity }).expect(201)).body;
      await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
      return ev;
    };
    // อีก 3 วันตามปฏิทินไทย เวลา 12:00 (ไม่ขึ้นกับเวลาที่รันเทสต์ — ถ้าใช้ +74 ชม. ตอนดึกจะข้ามไปวันที่ 4)
    const bkk = new Date(Date.now() + 7 * 3_600_000);
    const noon3 = Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), bkk.getUTCDate() + 3, 12) - 7 * 3_600_000;
    const far = await mk('Open House', (noon3 - Date.now()) / 3_600_000);
    const soon = await mk('Night Market', 5, 1);
    const u = await makeUser(app);
    const other = await makeUser(app);
    await u.agent.post(`/events/${far.id}/register`).expect(200);
    await other.agent.post(`/events/${soon.id}/register`).expect(200);
    await u.agent.post(`/events/${soon.id}/register`).expect(200); // เต็ม → รอคิว

    const r = (await u.agent.get('/reminders').expect(200)).body.items;
    expect(r.map((i: { kind: string; title: string }) => `${i.kind}:${i.title}`)).toEqual(['WAITLIST:Night Market', 'EVENT:Open House']);
    expect(r[1].when).toMatch(/^อีก 3 วัน · /);
    expect(r[1].detail).toBe('อ่างแก้ว');

    const mine = (await org.agent.get('/reminders').expect(200)).body.items;
    expect(mine.map((i: { kind: string }) => i.kind)).toEqual(['HOSTING', 'HOSTING']);
    expect(mine[0]).toMatchObject({ title: 'Night Market', urgent: true, link: `/events/${soon.id}/manage` });
    // ยกเลิกแล้วไม่ขึ้น
    await u.agent.delete(`/events/${far.id}/register`).expect(200);
    expect((await u.agent.get('/reminders').expect(200)).body.items).toHaveLength(1);
    expect(await prisma.event.count()).toBe(2);
  });
});

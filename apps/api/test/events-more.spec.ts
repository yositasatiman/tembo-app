import { INestApplication } from '@nestjs/common';
import { EventsService } from '../src/events/events.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const base = {
  title: 'Campus Night Market', description: 'Student-run food stalls and live music', hostName: 'CMU Student Union',
  category: 'UNIVERSITY', tags: ['อาหาร', 'ดนตรี'], location: 'Ang Kaew', startsAt: inHours(48), endsAt: inHours(52),
};

describe('Events: แก้ไข / ปิดรับสมัคร / กลุ่มเป้าหมาย / สนใจ / กิจกรรมของฉัน / แจ้งเตือน / ฉบับร่าง', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let events: EventsService;

  beforeAll(async () => { ({ app, prisma } = await createTestApp()); events = app.get(EventsService); });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  async function publish(body: Record<string, unknown> = {}) {
    const org = await makeUser(app, { balance: 100, name: 'Organizer' });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    const ev = (await org.agent.post('/events').send({ ...base, ...body }).expect(201)).body;
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    return { org, ev };
  }
  const setProfile = (id: string, faculty: string, studyYear: number) => prisma.user.update({ where: { id }, data: { faculty, studyYear } });

  it('วันปิดรับสมัคร: ต้องก่อนเริ่มงาน; เลยวันแล้วลงทะเบียนไม่ได้', async () => {
    const { agent } = await makeUser(app);
    await agent.post('/events').send({ ...base, registrationClosesAt: inHours(50) }).expect(400);
    const { ev } = await publish({ registrationClosesAt: inHours(24) });
    expect(ev).toMatchObject({ registrationClosesAt: expect.any(String), registrationClosed: false });
    await prisma.event.update({ where: { id: ev.id }, data: { registrationClosesAt: new Date(Date.now() - 1000) } });
    const u = await makeUser(app, { lang: 'en' });
    const d = (await u.agent.get(`/events/${ev.id}`).expect(200)).body;
    expect(d).toMatchObject({ registrationClosed: true, registerBlockedReason: 'Registration has closed' });
    await u.agent.post(`/events/${ev.id}/register`).expect(400);
  });

  it('กลุ่มเป้าหมาย: คนนอกคณะ/ชั้นปีไม่เห็นในรายการและลงทะเบียนไม่ได้', async () => {
    const { ev } = await publish({ eligibleFaculties: ['วิศวกรรมศาสตร์'], eligibleYears: [3, 4] });
    const out = await makeUser(app); await setProfile(out.user.id, 'นิติศาสตร์', 3);
    const inn = await makeUser(app); await setProfile(inn.user.id, 'วิศวกรรมศาสตร์', 4);
    expect((await out.agent.get('/events').expect(200)).body).toHaveLength(0);
    expect((await out.agent.get(`/events/${ev.id}`).expect(200)).body.registerBlockedReason).toMatch(/วิศวกรรมศาสตร์/);
    await out.agent.post(`/events/${ev.id}/register`).expect(400);
    expect((await inn.agent.get('/events').expect(200)).body).toHaveLength(1);
    await inn.agent.post(`/events/${ev.id}/register`).expect(200);
    const n = (await inn.agent.get('/notifications').expect(200)).body.items[0];
    expect(n).toMatchObject({ type: 'EVENT_REGISTERED', title: 'ลงทะเบียนสำเร็จ' });
  });

  it('แก้ไข: เฉพาะผู้จัด; จำนวนที่รับไม่น้อยกว่าคนที่ลงแล้ว; เพิ่มที่นั่งเลื่อนคิวรอ; เปลี่ยนเวลาแจ้งผู้ลงทะเบียน', async () => {
    const { org, ev } = await publish({ capacity: 1 });
    const a = await makeUser(app); const b = await makeUser(app);
    await a.agent.post(`/events/${ev.id}/register`).expect(200);
    await b.agent.post(`/events/${ev.id}/register`).expect(200);
    expect((await b.agent.get(`/events/${ev.id}`).expect(200)).body.myStatus).toBe('WAITLISTED');

    await a.agent.patch(`/events/${ev.id}`).send({ title: 'Hacked' }).expect(403);
    await org.agent.patch(`/events/${ev.id}`).send({ endsAt: inHours(47) }).expect(400); // จบก่อนเริ่ม
    await org.agent.patch(`/events/${ev.id}`).send({ registrationClosesAt: inHours(60) }).expect(400);

    const newStart = inHours(72);
    const d = (await org.agent.patch(`/events/${ev.id}`).send({
      title: 'Campus Night Market 2', capacity: 2, startsAt: newStart, endsAt: inHours(75), location: 'Main Hall', coverUrl: 'https://example.com/a.jpg',
    }).expect(200)).body;
    expect(d).toMatchObject({ title: 'Campus Night Market 2', capacity: 2, registeredCount: 2, location: 'Main Hall', startsAt: newStart, coverUrl: 'https://example.com/a.jpg' });
    expect((await b.agent.get(`/events/${ev.id}`).expect(200)).body.myStatus).toBe('REGISTERED');
    const types = (await b.agent.get('/notifications').expect(200)).body.items.map((x: { type: string }) => x.type);
    expect(types).toEqual(expect.arrayContaining(['WAITLIST_PROMOTED', 'EVENT_UPDATED']));
    await org.agent.patch(`/events/${ev.id}`).send({ capacity: 1 }).expect(400);

    await prisma.event.update({ where: { id: ev.id }, data: { startsAt: new Date(Date.now() - 60_000) } });
    await org.agent.patch(`/events/${ev.id}`).send({ title: 'Too late' }).expect(400);
  });

  it('สนใจ: บันทึก/เลิกบันทึก, แท็บที่บันทึกไว้, และกิจกรรมแท็กเดียวกันขึ้นใน “ฟีดของคุณ”', async () => {
    const { ev } = await publish();
    const similar = await publish({ title: 'Jazz night', tags: ['ดนตรี'] });
    const u = await makeUser(app);
    await prisma.user.update({ where: { id: u.user.id }, data: { interests: ['กีฬา'] } });
    await u.agent.post(`/events/${ev.id}/save`).expect(200);
    expect((await u.agent.get('/events?filter=saved').expect(200)).body.map((e: { id: string; saved: boolean }) => [e.id, e.saved])).toEqual([[ev.id, true]]);
    const feed = (await u.agent.get('/feed?tab=foryou').expect(200)).body;
    expect(feed.find((i: { id: string }) => i.id === similar.ev.id)).toMatchObject({ reasons: expect.arrayContaining(['คล้ายกิจกรรมที่คุณสนใจ']) });
    await u.agent.delete(`/events/${ev.id}/save`).expect(200);
    expect((await u.agent.get('/events?filter=saved').expect(200)).body).toEqual([]);
  });

  it('กิจกรรมของฉัน: รวมที่จัดเอง ที่ลงทะเบียน และที่ยกเลิก (myCancelled)', async () => {
    const { org, ev } = await publish();
    const other = await publish({ title: 'Other event' });
    const u = await makeUser(app);
    await u.agent.post(`/events/${ev.id}/register`).expect(200);
    await u.agent.post(`/events/${other.ev.id}/register`).expect(200);
    await u.agent.delete(`/events/${other.ev.id}/register`).expect(200);
    const mine = (await u.agent.get('/events?filter=mine').expect(200)).body;
    expect(mine.find((e: { id: string }) => e.id === ev.id)).toMatchObject({ myStatus: 'REGISTERED', myCancelled: false });
    expect(mine.find((e: { id: string }) => e.id === other.ev.id)).toMatchObject({ myStatus: null, myCancelled: true });
    expect((await org.agent.get('/events?filter=mine').expect(200)).body[0]).toMatchObject({ isOrganizer: true });
  });

  it('แจ้งเตือนใกล้เริ่ม: ส่ง 1 ครั้งภายใน 24 ชม. ก่อนเริ่ม เฉพาะผู้ลงทะเบียน', async () => {
    const { ev } = await publish({ capacity: 1 });
    const a = await makeUser(app); const w = await makeUser(app);
    await a.agent.post(`/events/${ev.id}/register`).expect(200);
    await w.agent.post(`/events/${ev.id}/register`).expect(200);
    expect(await events.remind()).toBe(0); // ยังเหลือ 48 ชม.
    await prisma.event.update({ where: { id: ev.id }, data: { startsAt: new Date(Date.now() + 5 * 3_600_000), endsAt: new Date(Date.now() + 8 * 3_600_000) } });
    expect(await events.remind()).toBe(1);
    expect(await events.remind()).toBe(0);
    expect((await a.agent.get('/notifications').expect(200)).body.items[0].type).toBe('EVENT_REMINDER');
    expect((await w.agent.get('/notifications').expect(200)).body.items.some((x: { type: string }) => x.type === 'EVENT_REMINDER')).toBe(false);
  });

  it('ฉบับร่างกิจกรรมแยกจากฉบับร่างแบบสอบถาม', async () => {
    const u = await makeUser(app);
    const d = (await u.agent.post('/event-drafts').send({ title: 'Night market', stepsDone: 1, data: { title: 'Night market' } }).expect(201)).body;
    expect((await u.agent.get('/event-drafts').expect(200)).body).toHaveLength(1);
    expect((await u.agent.get('/survey-drafts').expect(200)).body).toHaveLength(0);
    await u.agent.get(`/survey-drafts/${d.id}`).expect(404);
    await u.agent.delete(`/event-drafts/${d.id}`).expect(200);
  });
});

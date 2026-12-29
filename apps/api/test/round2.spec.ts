import { INestApplication } from '@nestjs/common';
import { EventsService } from '../src/events/events.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const base = {
  title: 'Robotics Meetup',
  description: 'พบปะคนชอบหุ่นยนต์ แลกเปลี่ยนโปรเจกต์',
  hostName: 'กลุ่มหุ่นยนต์',
  category: 'CLUB',
  tags: ['เทคโนโลยี'],
  location: 'ตึก 30 ปี วิศวะ',
  startsAt: inHours(48),
  endsAt: inHours(52),
};

describe('รอบแก้ไข 2: ประเภท/แท็กกิจกรรม · รูปแบบแจกเหรียญ · ค้นหา · ประวัติเหรียญ', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  async function publish(body: Record<string, unknown> = {}, balance = 300) {
    const org = await makeUser(app, { balance, name: 'Organizer' });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    const ev = (await org.agent.post('/events').send({ ...base, ...body }).expect(201)).body;
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    return { org, admin, ev };
  }
  const startNow = (id: string) => prisma.event.update({ where: { id }, data: { startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000) } });
  async function attend(org: Awaited<ReturnType<typeof makeUser>>, evId: string, n: number, checkIn: number) {
    const people = [];
    for (let i = 0; i < n; i++) {
      const u = await makeUser(app, { balance: 0, name: `P${i}` });
      await u.agent.post(`/events/${evId}/register`).expect(200);
      people.push(u);
    }
    await startNow(evId);
    const { code } = (await org.agent.get(`/events/${evId}/checkin-code`).expect(200)).body;
    const results = [];
    for (const u of people.slice(0, checkIn)) results.push((await u.agent.post(`/events/${evId}/checkin`).send({ code }).expect(200)).body);
    return { people, code, results };
  }

  it('ประเภท "อื่น ๆ" ต้องกรอกชื่อ · แท็กที่สร้างเองจัดรูปและไม่ซ้ำ · ค้นหา/กรองตามประเภทและแท็กได้', async () => {
    const org = await makeUser(app, { balance: 100 });
    await org.agent.post('/events').send({ ...base, category: 'OTHER' }).expect(400);
    const ev = (await org.agent.post('/events').send({ ...base, category: 'OTHER', categoryOther: 'เครือข่ายศิษย์เก่า', tags: ['  Robotics ', 'robotics', 'Technology', '#AI และข้อมูล'] }).expect(201)).body;
    expect(ev).toMatchObject({ category: 'OTHER', categoryOther: 'เครือข่ายศิษย์เก่า', tags: ['Robotics', 'เทคโนโลยี', 'AI และข้อมูล'] });
    const ev2 = (await org.agent.post('/events').send({ ...base, title: 'External talk', category: 'EXTERNAL' }).expect(201)).body;
    // แก้ไข: เปลี่ยนประเภท + แท็ก
    await org.agent.patch(`/events/${ev2.id}`).send({ category: 'OTHER' }).expect(400);
    expect((await org.agent.patch(`/events/${ev2.id}`).send({ category: 'STUDENT_GROUP', tags: ['การแข่งขัน', 'Hackathon CMU'] }).expect(200)).body).toMatchObject({ category: 'STUDENT_GROUP', categoryOther: null, tags: ['การแข่งขัน', 'Hackathon CMU'] });

    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    for (const id of [ev.id, ev2.id]) await admin.agent.post(`/admin/events/${id}/review`).send({ approve: true }).expect(200);
    const viewer = await makeUser(app);
    const ids = async (qs: string) => (await viewer.agent.get(`/events/search?${qs}`).expect(200)).body.map((e: { id: string }) => e.id);
    expect(await ids('tag=Robotics')).toEqual([ev.id]);
    expect(await ids('tag=Hackathon%20CMU')).toEqual([ev2.id]);
    expect(await ids('category=STUDENT_GROUP')).toEqual([ev2.id]);
    expect(await ids('q=ศิษย์เก่า')).toEqual([ev.id]);
    expect(await ids('location=30%20ปี&sort=new')).toEqual([ev2.id, ev.id]);
    expect(await ids(`from=${encodeURIComponent(inHours(100))}`)).toEqual([]);
    expect((await ids('reg=open')).sort()).toEqual([ev.id, ev2.id].sort());
    expect(await ids('reg=full')).toEqual([]);
  });

  it('แจกทุกคนที่เช็กอิน (FIXED): ต้องจำกัดจำนวน จำนวนรางวัล = จำนวนที่รับ และเพิ่มจำนวนที่รับเกินเหรียญที่พักไว้ไม่ได้', async () => {
    const org = await makeUser(app, { balance: 300 });
    await org.agent.post('/events').send({ ...base, rewardMode: 'FIXED', rewardPerCheckIn: 5, rewardSlots: 3 }).expect(400); // ไม่จำกัดจำนวน
    await org.agent.post('/events').send({ ...base, rewardMode: 'FIXED', capacity: 4, rewardPerCheckIn: 5, rewardSlots: 3 }).expect(400); // ไม่เท่ากัน
    const { org: o2, ev } = await publish({ rewardMode: 'FIXED', capacity: 3, rewardPerCheckIn: 5, rewardSlots: 3 });
    expect(ev.rewardMode).toBe('FIXED');
    await o2.agent.patch(`/events/${ev.id}`).send({ capacity: 5 }).expect(400);
    const { results } = await attend(o2, ev.id, 3, 3);
    expect(results.map((r) => r.reward)).toEqual([5, 5, 5]);
  });

  it('จำนวนจำกัด (LIMITED): N คนแรกได้ คนต่อไปเช็กอินได้แต่ไม่ได้เหรียญ · สแกนซ้ำไม่ได้', async () => {
    const { org, ev } = await publish({ capacity: 5, rewardPerCheckIn: 10, rewardSlots: 2 });
    expect(ev.rewardMode).toBe('LIMITED');
    const { people, code, results } = await attend(org, ev.id, 3, 3);
    expect(results.map((r) => r.reward)).toEqual([10, 10, 0]);
    await people[0].agent.post(`/events/${ev.id}/checkin`).send({ code }).expect(409);
  });

  it('สุ่มผู้โชคดี (RANDOM): ไม่จ่ายตอนเช็กอิน · สุ่มเฉพาะผู้เช็กอิน · สุ่มได้ครั้งเดียว · คืนเหรียญที่เหลือตอนปิดงาน', async () => {
    const org0 = await makeUser(app, { balance: 300 });
    await org0.agent.post('/events').send({ ...base, rewardMode: 'RANDOM', rewardPerCheckIn: 5, rewardSlots: 2, completionReward: 3 }).expect(400);
    const { org, ev } = await publish({ rewardMode: 'RANDOM', capacity: 10, rewardPerCheckIn: 10, rewardSlots: 2 });
    const { people, results } = await attend(org, ev.id, 5, 3);
    expect(results.every((r) => r.reward === 0 && /สุ่ม/.test(r.note))).toBe(true);
    // ก่อนงานจบสุ่มไม่ได้ / คนอื่นสุ่มไม่ได้
    await org.agent.post(`/events/${ev.id}/draw`).expect(400);
    await people[0].agent.post(`/events/${ev.id}/draw`).expect(403);
    await prisma.event.update({ where: { id: ev.id }, data: { endsAt: new Date(Date.now() - 60_000) } });
    const list = (await org.agent.post(`/events/${ev.id}/draw`).expect(200)).body as { userId?: string; reward: number; checkedInAt: string | null }[];
    const winners = list.filter((x) => x.reward > 0);
    expect(winners).toHaveLength(2);
    expect(winners.every((w) => w.checkedInAt)).toBe(true); // สุ่มเฉพาะคนที่เช็กอินจริง
    await org.agent.post(`/events/${ev.id}/draw`).expect(409);
    const det = (await org.agent.get(`/events/${ev.id}`).expect(200)).body;
    expect(det).toMatchObject({ rewardedCount: 2 });
    expect(det.rewardDrawnAt).toBeTruthy();
    const got = await Promise.all(people.map(async (u) => (await u.agent.get(`/events/${ev.id}`)).body.myReward));
    expect(got.filter((x: number) => x === 10)).toHaveLength(2);
    expect(got.slice(3)).toEqual([0, 0]); // ไม่ได้เช็กอิน ไม่มีสิทธิ์
    // ปิดงาน → คืนเหรียญรางวัลที่เหลือ
    await prisma.event.update({ where: { id: ev.id }, data: { endsAt: new Date(Date.now() - 5 * 3_600_000) } });
    await app.get(EventsService).sweep();
    expect(await balanceOf(prisma, det.escrowWalletId ?? (await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).escrowWalletId)).toBe(0);
  });

  it('สุ่มอัตโนมัติตอนปิดงาน ถ้าผู้จัดไม่ได้กด', async () => {
    const { org, ev } = await publish({ rewardMode: 'RANDOM', capacity: 10, rewardPerCheckIn: 10, rewardSlots: 5 });
    await attend(org, ev.id, 2, 2);
    await prisma.event.update({ where: { id: ev.id }, data: { endsAt: new Date(Date.now() - 5 * 3_600_000) } });
    await app.get(EventsService).sweep();
    const e = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect(e.rewardDrawnAt).toBeTruthy();
    expect(e.rewardedCount).toBe(2); // ผู้เช็กอินมีแค่ 2 คน
  });

  it('ค้นหาแบบสอบถาม ผู้คน และติวเตอร์ ด้วยตัวกรอง', async () => {
    const owner = await makeUser(app, { balance: 500 });
    const mk = (title: string, rewardPerResponse: number, category: string, days: number) => owner.agent.post('/surveys').send({
      title, description: 'ช่วยตอบแบบสอบถามงานวิจัย', category, questions: [{ type: 'SINGLE_CHOICE', title: 'ข้อ 1', required: true, options: ['ก', 'ข'] }],
      rewardPerResponse, quota: 5, closesAt: inHours(days * 24), ownerContribution: rewardPerResponse * 5,
    }).expect(201);
    await mk('การนอนของนักศึกษา', 10, 'HEALTH', 2);
    await mk('แอปส่งอาหาร', 2, 'BUSINESS', 20);
    const v = await makeUser(app);
    const titles = async (qs: string) => (await v.agent.get(`/surveys/search?${qs}`).expect(200)).body.map((s: { title: string }) => s.title);
    expect(await titles('category=HEALTH')).toEqual(['การนอนของนักศึกษา']);
    expect(await titles('minReward=5')).toEqual(['การนอนของนักศึกษา']);
    expect(await titles('closing=week')).toEqual(['การนอนของนักศึกษา']);
    expect(await titles('sort=reward')).toEqual(['การนอนของนักศึกษา', 'แอปส่งอาหาร']);
    expect(await titles('q=อาหาร')).toEqual(['แอปส่งอาหาร']);
  });

  it('ค้นหาผู้คนตามคณะ/ชั้นปี/ความสนใจ', async () => {
    const a = await makeUser(app, { name: 'Anan' });
    const b = await makeUser(app, { name: 'Bee' });
    await prisma.user.update({ where: { id: a.user.id }, data: { faculty: 'วิศวกรรมศาสตร์', studyYear: 2, interests: ['เทคโนโลยี'], discoverable: true } });
    await prisma.user.update({ where: { id: b.user.id }, data: { faculty: 'บริหารธุรกิจ', studyYear: 3, interests: ['ธุรกิจ'], discoverable: true } });
    const me = await makeUser(app);
    const names = async (qs: string) => (await me.agent.get(`/society/people?${qs}`).expect(200)).body.map((p: { name: string }) => p.name).sort();
    expect(await names('faculty=วิศวกรรมศาสตร์')).toEqual(['Anan']);
    expect(await names('year=3')).toEqual(['Bee']);
    expect(await names('interest=ธุรกิจ')).toEqual(['Bee']);
    expect(await names('sort=name')).toEqual(expect.arrayContaining(['Anan', 'Bee']));
  });

  it('ประวัติเหรียญกรองวันนี้ / เดือนนี้ / เทอมนี้ / ทั้งหมด จากธุรกรรมจริง', async () => {
    const u = await makeUser(app, { balance: 100 });
    const all = (await u.agent.get('/me/wallet?period=all').expect(200)).body;
    expect(all).toMatchObject({ period: 'all', periodIn: 100, periodOut: 0, periodStart: null });
    expect(all.entries).toHaveLength(1);
    // ย้อนรายการไปเดือนที่แล้ว → ไม่อยู่ใน "วันนี้" และ "เดือนนี้"
    await prisma.ledgerEntry.updateMany({ where: { walletId: u.wallet.id }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    for (const p of ['today', 'month']) {
      const w = (await u.agent.get(`/me/wallet?period=${p}`).expect(200)).body;
      expect(w).toMatchObject({ period: p, periodIn: 0, entries: [] });
      expect(w.periodStart).toBeTruthy();
    }
    const sem = (await u.agent.get('/me/wallet?period=semester').expect(200)).body;
    expect(sem.periodLabel).toMatch(/ภาค|Semester|Summer/);
    expect((await u.agent.get('/me/wallet?period=bogus').expect(200)).body.period).toBe('all');
  });
});

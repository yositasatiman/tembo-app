import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const base = {
  title: 'Workshop UX', description: 'เวิร์กช็อปออกแบบประสบการณ์ผู้ใช้สำหรับนักศึกษา', hostName: 'ชมรมดีไซน์',
  category: 'CLUB', tags: [], location: 'ตึก 30 ปี', startsAt: inHours(48), endsAt: inHours(50),
};

describe('จัดการกิจกรรม: คุณสมบัติ / อนุมัติเอง / คิวรอ / ฟอร์ม / QR เช็กอิน', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterEach(async () => assertLedgerInvariant(prisma));
  afterAll(async () => app.close());

  async function publish(body: Record<string, unknown> = {}) {
    const org = await makeUser(app, { balance: 200, name: 'Organizer' });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    const ev = (await org.agent.post('/events').send({ ...base, ...body }).expect(201)).body;
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    return { org, ev };
  }
  const startNow = (id: string) => prisma.event.update({ where: { id }, data: { startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000) } });
  const att = async (org: Awaited<ReturnType<typeof makeUser>>, id: string) => (await org.agent.get(`/events/${id}/attendees`).expect(200)).body as { id: string; email: string; status: string; studyYear: number | null }[];

  it('คุณสมบัติ: เฉพาะยืนยันอีเมล มช. + คณะ + ชั้นปี ใช้ร่วมกันได้ และบอกเหตุผลเมื่อไม่ผ่าน', async () => {
    const { ev } = await publish({ verifiedOnly: true, eligibleYears: [1] });
    const notVerified = await makeUser(app, { cmu: false });
    const r = await notVerified.agent.post(`/events/${ev.id}/register`).expect(400);
    expect(r.body.message).toBe('เปิดให้เฉพาะผู้ที่ยืนยันอีเมล @cmu.ac.th แล้ว');
    const ok = await makeUser(app);
    await prisma.user.update({ where: { id: ok.user.id }, data: { studyYear: 1 } });
    await ok.agent.post(`/events/${ev.id}/register`).expect(200);
    const wrongYear = await makeUser(app);
    await prisma.user.update({ where: { id: wrongYear.user.id }, data: { studyYear: 3 } });
    expect((await wrongYear.agent.post(`/events/${ev.id}/register`).expect(400)).body.message).toContain('ชั้นปีที่ 1');
  });

  it('อนุมัติเอง: สมัครแล้วรอผู้จัด → อนุมัติ/ปฏิเสธพร้อมเหตุผล/ย้ายเข้าคิว, แจ้งผู้สมัคร, เต็มแล้วอนุมัติไม่ได้', async () => {
    const { org, ev } = await publish({ approvalMode: 'MANUAL', capacity: 1 });
    expect(ev).toMatchObject({ approvalMode: 'MANUAL', phase: 'PENDING_REVIEW' });
    const [a, b, c] = await Promise.all([1, 2, 3].map(() => makeUser(app)));
    for (const u of [a, b, c]) expect((await u.agent.post(`/events/${ev.id}/register`).expect(200)).body.myStatus).toBe('PENDING');
    // ผู้สมัครเช็กอิน/ดูรายชื่อ/ตัดสินเองไม่ได้
    const list = await att(org, ev.id);
    expect(list).toHaveLength(3);
    expect(list[0].email).toBeTruthy();
    await a.agent.post(`/events/${ev.id}/registrations/${list[0].id}/decision`).send({ action: 'approve' }).expect(403);

    const idOf = (u: typeof a) => list.find((x) => x.email === (u.user.cmuEmail ?? u.user.email))!.id;
    await org.agent.post(`/events/${ev.id}/registrations/${idOf(a)}/decision`).send({ action: 'approve' }).expect(200);
    // เต็มแล้ว อนุมัติเพิ่มไม่ได้ → ย้ายเข้าคิว
    await org.agent.post(`/events/${ev.id}/registrations/${idOf(b)}/decision`).send({ action: 'approve' }).expect(400);
    await org.agent.post(`/events/${ev.id}/registrations/${idOf(b)}/decision`).send({ action: 'waitlist' }).expect(200);
    await org.agent.post(`/events/${ev.id}/registrations/${idOf(c)}/decision`).send({ action: 'reject', reason: 'รับเฉพาะสมาชิกชมรม' }).expect(200);

    expect((await a.agent.get(`/events/${ev.id}`).expect(200)).body).toMatchObject({ myStatus: 'REGISTERED', registeredCount: 1 });
    const cView = (await c.agent.get(`/events/${ev.id}`).expect(200)).body;
    expect(cView).toMatchObject({ myStatus: 'REJECTED', myRejectReason: 'รับเฉพาะสมาชิกชมรม' });
    await c.agent.post(`/events/${ev.id}/register`).expect(403); // สมัครซ้ำหลังถูกปฏิเสธไม่ได้
    const notes = (await c.agent.get('/notifications').expect(200)).body.items;
    expect(notes[0]).toMatchObject({ type: 'REGISTRATION_REJECTED', title: 'ผู้จัดไม่อนุมัติการสมัคร' });
    expect(notes[0].body).toContain('รับเฉพาะสมาชิกชมรม');
    const detail = (await org.agent.get(`/events/${ev.id}`).expect(200)).body;
    expect(detail).toMatchObject({ pendingCount: 0, rejectedCount: 1, waitlistCount: 1 });

    // คนที่อนุมัติแล้วยกเลิก → คิวรอเลื่อนขึ้นอัตโนมัติ + แจ้งเตือน
    await a.agent.delete(`/events/${ev.id}/register`).expect(200);
    expect((await b.agent.get(`/events/${ev.id}`).expect(200)).body).toMatchObject({ myStatus: 'REGISTERED', registeredCount: 1 });
    expect((await b.agent.get('/notifications').expect(200)).body.items[0].type).toBe('WAITLIST_PROMOTED');
  });

  it('ปิดคิวรอ: เต็มแล้วไม่รับเพิ่ม · ยังไม่ถึงวันเปิดรับสมัคร → สมัครไม่ได้', async () => {
    const { ev } = await publish({ capacity: 1, waitlistEnabled: false });
    const [a, b] = await Promise.all([1, 2].map(() => makeUser(app)));
    await a.agent.post(`/events/${ev.id}/register`).expect(200);
    expect((await b.agent.post(`/events/${ev.id}/register`).expect(400)).body.message).toBe('กิจกรรมนี้เต็มแล้ว');

    const later = await publish({ title: 'Later event', registrationOpensAt: inHours(24) });
    expect(later.ev.phase).toBe('PENDING_REVIEW');
    expect((await b.agent.get(`/events/${later.ev.id}`).expect(200)).body.phase).toBe('UPCOMING');
    expect((await b.agent.post(`/events/${later.ev.id}/register`).expect(400)).body.message).toMatch(/^เปิดรับสมัคร /);
  });

  it('ฟอร์มภายนอก: ต้องมีลิงก์ · แบบฟอร์มอย่างเดียวลงทะเบียนใน TEMBO ไม่ได้', async () => {
    const { agent } = await makeUser(app, { balance: 100 });
    await agent.post('/events').send({ ...base, registrationMode: 'FORM' }).expect(400);
    const { ev } = await publish({ registrationMode: 'FORM', registrationUrl: 'https://forms.gle/abc123' });
    const u = await makeUser(app);
    const d = (await u.agent.get(`/events/${ev.id}`).expect(200)).body;
    expect(d).toMatchObject({ registrationMode: 'FORM', registrationUrl: 'https://forms.gle/abc123', registerBlockedReason: 'ลงทะเบียนผ่านแบบฟอร์มของผู้จัด' });
    await u.agent.post(`/events/${ev.id}/register`).expect(400);
    // ของเดิม: ส่งลิงก์มาโดยไม่ระบุช่องทาง = ทั้งสองอย่าง
    expect((await publish({ title: 'Legacy', registrationUrl: 'https://forms.gle/xyz' })).ev.registrationMode).toBe('BOTH');
  });

  it('QR คงที่: ใช้ได้เฉพาะกิจกรรมของตัวเอง, ปิดเช็กอินได้, ช่วงเวลาที่ผู้จัดกำหนด, รางวัลครั้งเดียว', async () => {
    const { org, ev } = await publish({ rewardPerCheckIn: 20, rewardSlots: 5 });
    const other = await publish({ title: 'Another event' });
    const u = await makeUser(app, { balance: 0 });
    await u.agent.post(`/events/${ev.id}/register`).expect(200);
    await u.agent.patch(`/events/${ev.id}/checkin-settings`).send({ qrMode: 'STATIC' }).expect(403);
    const s = (await org.agent.patch(`/events/${ev.id}/checkin-settings`).send({ qrMode: 'STATIC' }).expect(200)).body;
    // QR คงที่ดาวน์โหลดได้ก่อนถึงช่วงเช็กอิน
    expect(s).toMatchObject({ qrMode: 'STATIC', windowOpen: false, expiresInSec: null });
    expect(s.code).toMatch(/^[A-Z2-9]{8}$/);
    await u.agent.post(`/events/${ev.id}/checkin`).send({ code: s.code }).expect(400); // ยังไม่ถึงเวลา
    await startNow(ev.id);
    await startNow(other.ev.id);
    // QR ของงานนี้ใช้กับอีกงานไม่ได้
    await prisma.event.update({ where: { id: other.ev.id }, data: { checkInQrMode: 'STATIC' } });
    await u.agent.post(`/events/${other.ev.id}/register`).expect(400); // เริ่มแล้ว
    const otherCode = (await other.org.agent.get(`/events/${other.ev.id}/checkin-code`).expect(200)).body.code;
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code: otherCode }).expect(400)).body.message).toBe('QR นี้ไม่ใช่ของกิจกรรมนี้');
    // ผู้จัดปิดเช็กอิน
    await org.agent.patch(`/events/${ev.id}/checkin-settings`).send({ enabled: false }).expect(200);
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code: s.code }).expect(400)).body.message).toBe('ผู้จัดปิดการเช็กอินอยู่');
    // ช่วงเวลาที่ผู้จัดกำหนด: ปิดเกินขอบเขตไม่ได้
    await org.agent.patch(`/events/${ev.id}/checkin-settings`).send({ enabled: true, closesAt: inHours(48) }).expect(400);
    await org.agent.patch(`/events/${ev.id}/checkin-settings`).send({ enabled: true, opensAt: inHours(-0.5), closesAt: inHours(0.5) }).expect(200);
    const r = (await u.agent.post(`/events/${ev.id}/checkin`).send({ code: s.code.toLowerCase() }).expect(200)).body;
    expect(r).toMatchObject({ reward: 20, balance: 20 });
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code: s.code }).expect(409)).body.message).toBe('คุณเช็กอินไปแล้ว');
    expect(await balanceOf(prisma, u.wallet.id)).toBe(20);
    const list = await att(org, ev.id);
    expect(list[0]).toMatchObject({ status: 'REGISTERED', reward: 20 });
  });

  it('ผู้สมัครที่ยังรออนุมัติ เช็กอินไม่ได้', async () => {
    const { org, ev } = await publish({ approvalMode: 'MANUAL' });
    const u = await makeUser(app);
    await u.agent.post(`/events/${ev.id}/register`).expect(200);
    await startNow(ev.id);
    const { code } = (await org.agent.get(`/events/${ev.id}/checkin-code`).expect(200)).body;
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code }).expect(400)).body.message).toBe('การสมัครของคุณยังรอผู้จัดอนุมัติ');
    expect((await org.agent.get(`/events/${ev.id}`).expect(200)).body.phase).toBe('ONGOING');
  });

  it('ผู้จัดได้แจ้งเตือนเมื่อมีผู้สมัครใหม่ (ไม่ซ้ำจนกว่าจะอ่าน) และเห็นในกำหนดการ', async () => {
    const { org, ev } = await publish({ approvalMode: 'MANUAL' });
    const [a, b] = await Promise.all([1, 2].map(() => makeUser(app)));
    await a.agent.post(`/events/${ev.id}/register`).expect(200);
    await b.agent.post(`/events/${ev.id}/register`).expect(200);
    const n = (await org.agent.get('/notifications').expect(200)).body.items.filter((x: { type: string }) => x.type === 'REGISTRATION_PENDING');
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ title: 'มีผู้สมัครรออนุมัติ', link: `/events/${ev.id}/manage#registrations` });
    const r = (await org.agent.get('/reminders').expect(200)).body.items.find((x: { kind: string }) => x.kind === 'HOSTING');
    expect(r.detail).toContain('รออนุมัติ 2 คน');
    expect(r.urgent).toBe(true);
  });

  it('ผู้จัดเช็กอินให้แทน: ได้รางวัล, ผู้สมัครที่ยังไม่อนุมัติเช็กอินไม่ได้, คนอื่นทำแทนไม่ได้', async () => {
    const { org, ev } = await publish({ approvalMode: 'MANUAL', rewardPerCheckIn: 10, rewardSlots: 3 });
    const [a, b] = await Promise.all([1, 2].map(() => makeUser(app, { balance: 0 })));
    await a.agent.post(`/events/${ev.id}/register`).expect(200);
    await b.agent.post(`/events/${ev.id}/register`).expect(200);
    const list = await att(org, ev.id);
    const ida = list.find((x) => x.email === (a.user.cmuEmail ?? a.user.email))!.id;
    const idb = list.find((x) => x.email === (b.user.cmuEmail ?? b.user.email))!.id;
    await org.agent.post(`/events/${ev.id}/registrations/${ida}/decision`).send({ action: 'approve' }).expect(200);
    await org.agent.post(`/events/${ev.id}/registrations/${ida}/checkin`).expect(400); // ยังไม่ถึงเวลา
    await startNow(ev.id);
    await a.agent.post(`/events/${ev.id}/registrations/${ida}/checkin`).expect(403);
    expect((await org.agent.post(`/events/${ev.id}/registrations/${idb}/checkin`).expect(400)).body.message).toBe('อนุมัติผู้สมัครคนนี้ก่อน');
    const after = (await org.agent.post(`/events/${ev.id}/registrations/${ida}/checkin`).expect(200)).body;
    expect(after.find((x: { id: string }) => x.id === ida)).toMatchObject({ checkedInByOrganizer: true, reward: 10 });
    await org.agent.post(`/events/${ev.id}/registrations/${ida}/checkin`).expect(409);
    expect(await balanceOf(prisma, a.wallet.id)).toBe(10);
  });

  it('รางวัลอยู่จนจบงาน: ล็อกเหรียญรวม, สแกนรอบสองช่วงท้ายงานได้เพิ่มครั้งเดียว', async () => {
    const org = await makeUser(app, { balance: 200 });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    await org.agent.post('/events').send({ ...base, completionReward: 5 }).expect(400); // ต้องมีรางวัลเช็กอินก่อน
    const ev = (await org.agent.post('/events').send({ ...base, rewardPerCheckIn: 10, rewardSlots: 2, completionReward: 5 }).expect(201)).body;
    expect(ev.escrowBalance).toBe(30 + ev.postFee);
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    const u = await makeUser(app, { balance: 0 });
    await u.agent.post(`/events/${ev.id}/register`).expect(200);
    await startNow(ev.id);
    const { code } = (await org.agent.get(`/events/${ev.id}/checkin-code`).expect(200)).body;
    const first = (await u.agent.post(`/events/${ev.id}/checkin`).send({ code }).expect(200)).body;
    expect(first).toMatchObject({ reward: 10 });
    expect(first.note).toContain('รับเพิ่ม 5 เหรียญ');
    // ยังไม่ถึงช่วงท้ายงาน
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code }).expect(409)).body.message).toMatch(/สแกนอีกครั้งตั้งแต่/);
    await prisma.event.update({ where: { id: ev.id }, data: { endsAt: new Date(Date.now() + 10 * 60_000) } });
    const code2 = (await org.agent.get(`/events/${ev.id}/checkin-code`).expect(200)).body.code;
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code: code2 }).expect(200)).body).toMatchObject({ reward: 5, balance: 15, completion: true });
    expect((await u.agent.post(`/events/${ev.id}/checkin`).send({ code: code2 }).expect(409)).body.message).toBe('คุณรับรางวัลอยู่จนจบงานไปแล้ว');
    expect((await u.agent.get(`/events/${ev.id}`).expect(200)).body).toMatchObject({ myReward: 15, myCompleted: true });
  });

  it('คุณสมบัติ: เฉพาะบุคลากร / เฉพาะรายชื่ออีเมล (กลุ่มกำหนดเอง)', async () => {
    const staffOnly = await publish({ eligibleMemberTypes: ['STAFF'] });
    const student = await makeUser(app);
    expect((await student.agent.post(`/events/${staffOnly.ev.id}/register`).expect(400)).body.message).toBe('เปิดให้เฉพาะบุคลากร/อาจารย์');
    await student.agent.patch('/me/profile').send({ displayName: 'Ajarn', faculty: 'วิศวกรรมศาสตร์', studyYear: 1, memberType: 'STAFF' }).expect(200);
    await student.agent.post(`/events/${staffOnly.ev.id}/register`).expect(200);

    const listed = await makeUser(app);
    const other = await makeUser(app);
    const { org, ev } = await publish({ title: 'Club members only', allowedEmails: [`  ${listed.user.email.toUpperCase()} `] });
    expect(ev).toMatchObject({ restrictedToList: true, allowedEmails: [listed.user.email] });
    expect((await other.agent.get(`/events/${ev.id}`).expect(200)).body.allowedEmails).toEqual([]);
    expect((await other.agent.post(`/events/${ev.id}/register`).expect(400)).body.message).toBe('เปิดให้เฉพาะรายชื่อที่ผู้จัดกำหนด');
    await listed.agent.post(`/events/${ev.id}/register`).expect(200);
    // ผู้จัดแก้รายชื่อได้
    await org.agent.patch(`/events/${ev.id}`).send({ allowedEmails: [] }).expect(200);
    await other.agent.post(`/events/${ev.id}/register`).expect(200);
  });
});

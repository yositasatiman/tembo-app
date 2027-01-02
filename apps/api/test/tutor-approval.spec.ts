import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const allWeek = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const post = (o: Record<string, unknown> = {}) => ({
  subject: 'PROGRAMMING', topic: 'Java พื้นฐาน', description: 'สอนภาษา Java ตั้งแต่พื้นฐาน เน้นอธิบายให้เข้าใจและลงมือทำ',
  experience: 'ประสบการณ์ 4 ปี', pricePerHour: 1000, mode: 'ONLINE', tags: ['Java'], durations: [60, 90], availability: allWeek, ...o,
});

describe('Tutor System Update: ตรวจโพสต์ + มัดจำ/ยอดคงเหลือ', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('ส่งตรวจสอบ → ซ่อนจากสาธารณะ → แอดมินไม่อนุมัติ (ต้องมีเหตุผล) → แก้ไขส่งใหม่ → อนุมัติ → แสดงและจองได้', async () => {
    const tutor = await makeUser(app, { name: 'Pim' });
    const other = await makeUser(app, { name: 'Maya', balance: 500 });
    const admin = await makeUser(app, { role: 'ADMIN' });

    const p = (await tutor.agent.post('/tutors').send(post()).expect(201)).body;
    expect(p).toMatchObject({ status: 'PENDING', reviewNote: null, isMine: true });
    expect(p.submittedAt).toBeTruthy();
    // เจ้าของเห็นในคลาสของฉันพร้อมสถานะ · คนอื่นไม่เห็น / เปิดดู / จอง / บันทึกไม่ได้
    expect((await tutor.agent.get('/tutors/board').expect(200)).body.posts).toMatchObject([{ id: p.id, status: 'PENDING' }]);
    expect((await other.agent.get('/tutors').expect(200)).body).toHaveLength(0);
    await other.agent.get(`/tutors/${p.id}`).expect(404);
    await other.agent.get(`/tutors/${p.id}/slots?date=2030-01-01&minutes=60`).expect(404);
    await other.agent.post(`/tutors/${p.id}/save`).expect(404);
    await other.agent.post(`/tutors/${p.id}/book`).send({ startsAt: p.nextSlots[0], minutes: 60 }).expect(404);

    // คิวแอดมิน: เฉพาะ ADMIN
    await other.agent.get('/admin/tutor/posts').expect(403);
    await other.agent.post(`/admin/tutor/posts/${p.id}/approve`).expect(403);
    const queue = (await admin.agent.get('/admin/tutor/posts').expect(200)).body;
    expect(queue).toMatchObject([{ id: p.id, topic: 'Java พื้นฐาน', pricePerHour: 1000, mode: 'ONLINE', tutor: { name: 'Pim' }, status: 'PENDING' }]);
    expect((await admin.agent.get(`/tutors/${p.id}`).expect(200)).body.status).toBe('PENDING');

    // ไม่อนุมัติ: ต้องระบุเหตุผล
    await admin.agent.post(`/admin/tutor/posts/${p.id}/reject`).send({ reason: '' }).expect(400);
    expect((await admin.agent.post(`/admin/tutor/posts/${p.id}/reject`).send({ reason: 'รูปปกไม่เหมาะสม' }).expect(200)).body).toMatchObject({ status: 'REJECTED', reviewNote: 'รูปปกไม่เหมาะสม' });
    await admin.agent.post(`/admin/tutor/posts/${p.id}/approve`).expect(400); // ไม่ได้รอตรวจแล้ว
    const n1 = (await tutor.agent.get('/notifications').expect(200)).body.items[0];
    expect(n1).toMatchObject({ type: 'TUTOR_POST_REJECTED' });
    expect(n1.body).toContain('รูปปกไม่เหมาะสม');
    expect((await tutor.agent.get(`/tutors/${p.id}`).expect(200)).body).toMatchObject({ status: 'REJECTED', reviewNote: 'รูปปกไม่เหมาะสม' });
    await other.agent.get(`/tutors/${p.id}`).expect(404);
    expect((await admin.agent.get('/admin/tutor/posts?status=REJECTED').expect(200)).body).toHaveLength(1);

    // แก้ไขแล้วส่งใหม่ → PENDING
    expect((await tutor.agent.patch(`/tutors/${p.id}`).send({ coverUrl: '' , description: 'สอนภาษา Java ตั้งแต่พื้นฐาน มีแบบฝึกหัดทุกคาบ และสรุปให้' }).expect(200)).body).toMatchObject({ status: 'PENDING', reviewNote: null });

    // อนุมัติ → แสดงต่อสาธารณะ + แจ้งเจ้าของ
    await admin.agent.post(`/admin/tutor/posts/${p.id}/approve`).expect(200);
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_POST_APPROVED');
    expect((await other.agent.get('/tutors').expect(200)).body.map((x: { id: string }) => x.id)).toEqual([p.id]);
    const seen = (await other.agent.get(`/tutors/${p.id}`).expect(200)).body;
    expect(seen).toMatchObject({ status: 'APPROVED', reviewNote: null, bookBlocked: null });

    // เปิด/ปิดรับจองไม่ต้องตรวจใหม่ · แก้เนื้อหา → ตรวจใหม่และซ่อนอีกครั้ง
    expect((await tutor.agent.patch(`/tutors/${p.id}`).send({ open: false }).expect(200)).body.status).toBe('APPROVED');
    await tutor.agent.patch(`/tutors/${p.id}`).send({ open: true }).expect(200);
    expect((await tutor.agent.patch(`/tutors/${p.id}`).send({ pricePerHour: 1 }).expect(200)).body.status).toBe('PENDING');
    expect((await other.agent.get('/tutors').expect(200)).body).toHaveLength(0);
  });

  it('ฟอร์มตาม Figma: วิชาพิมพ์เอง (จัดหมวดให้) · หัวข้อว่าง = ใช้ชื่อวิชา · ประสบการณ์ไม่บังคับ · 30 นาที / ตามผู้เรียนต้องการ', async () => {
    const tutor = await makeUser(app, { name: 'Pim' });
    const base = { description: 'สอนภาษา Java ตั้งแต่พื้นฐาน เน้นอธิบายให้เข้าใจและลงมือทำ', pricePerHour: 200, mode: 'BOTH', availability: allWeek };
    const a = (await tutor.agent.post('/tutors').send({ ...base, subjectName: 'ภาษา JAVA', topic: '', experience: '', place: 'ห้องสมุดคณะวิศวกรรมศาสตร์', durations: [30, 60] }).expect(201)).body;
    expect(a).toMatchObject({ subjectName: 'ภาษา JAVA', topic: 'ภาษา JAVA', subject: 'PROGRAMMING', experience: '', durations: [30, 60], flexibleDuration: false, place: 'ห้องสมุดคณะวิศวกรรมศาสตร์' });
    const b = (await tutor.agent.post('/tutors').send({ ...base, subjectName: 'TOEIC', topic: 'เทคนิคพาร์ท Listening', durations: [60], flexibleDuration: true }).expect(201)).body;
    expect(b).toMatchObject({ subject: 'LANGUAGE', topic: 'เทคนิคพาร์ท Listening', flexibleDuration: true, durations: [30, 60, 90, 120] });
    // แก้ชื่อวิชา → จัดหมวดใหม่
    expect((await tutor.agent.patch(`/tutors/${a.id}`).send({ subjectName: 'แคลคูลัส 1', topic: '' }).expect(200)).body).toMatchObject({ subject: 'MATH', topic: 'แคลคูลัส 1', status: 'PENDING' });
  });

  it('จอง: มัดจำ 20% ผ่าน TEMBO → แจ้งทั้ง 2 ฝ่าย → หลังเรียนชำระยอดคงเหลือ (= ยืนยันเรียน) → ติวเตอร์ยืนยัน → ปิดงาน', async () => {
    const tutor = await makeUser(app, { name: 'Pim', balance: 0 });
    const learner = await makeUser(app, { name: 'Maya', balance: 1000 });
    const p = (await tutor.agent.post('/tutors').send(post()).expect(201)).body;
    await prisma.tutorPost.update({ where: { id: p.id }, data: { status: 'APPROVED' } });

    // ค่าเรียน 1,000 · มัดจำ 200 · คงเหลือ 800 (ตัวอย่างในเอกสาร)
    const b = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: p.nextSlots[0], minutes: 60, price: 1, deposit: 0 }).expect(200)).body;
    expect(b).toMatchObject({ status: 'CONFIRMED', price: 1000, deposit: 200, remaining: 800, remainingDue: 800, paymentStatus: 'DEPOSIT_PAID', canPayRemaining: false });
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(800);
    expect((await learner.agent.get('/notifications').expect(200)).body.items[0]).toMatchObject({ type: 'TUTOR_BOOKED', title: 'จองสำเร็จ' });
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_BOOKED');
    // ทั้ง 2 ฝ่ายเห็นรายละเอียดการจอง + สถานะการชำระ
    expect((await tutor.agent.get(`/bookings/${b.id}`).expect(200)).body).toMatchObject({ role: 'TUTOR', deposit: 200, remainingDue: 800, paymentStatus: 'DEPOSIT_PAID' });

    // ยังไม่จบคาบ → ชำระยอดคงเหลือไม่ได้
    await learner.agent.post(`/bookings/${b.id}/pay`).expect(400);
    await prisma.tutorBooking.update({ where: { id: b.id }, data: { startsAt: new Date(Date.now() - 2 * 3_600_000), endsAt: new Date(Date.now() - 3_600_000) } });
    expect((await learner.agent.get(`/bookings/${b.id}`).expect(200)).body).toMatchObject({ paymentStatus: 'BALANCE_DUE', canPayRemaining: true });

    // เหรียญไม่พอ → ชำระไม่ได้ (ธุรกรรมไม่เกิดบางส่วน)
    await prisma.wallet.update({ where: { id: learner.wallet.id }, data: { balance: 100 } });
    await learner.agent.post(`/bookings/${b.id}/pay`).expect(400);
    expect((await learner.agent.get(`/bookings/${b.id}`).expect(200)).body).toMatchObject({ paidRemaining: 0, myReport: null });
    await prisma.wallet.update({ where: { id: learner.wallet.id }, data: { balance: 800 } });

    const paid = (await learner.agent.post(`/bookings/${b.id}/pay`).expect(200)).body;
    expect(paid).toMatchObject({ status: 'CONFIRMED', paidRemaining: 800, remainingDue: 0, paymentStatus: 'PAID', myReport: 'HAPPENED' });
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_PAYMENT');
    const done = (await tutor.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(200)).body;
    // ค่าธรรมเนียม 5% ของ 1,000 = 50 · ติวเตอร์ได้ 950
    expect(done).toMatchObject({ status: 'COMPLETED', forfeited: 1000, platformFee: 50, tutorPayout: 950, paymentStatus: 'PAID' });
    expect(await balanceOf(prisma, tutor.wallet.id)).toBe(950);
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(0);
    expect(done.payments.map((x: { kind: string; amount: number }) => `${x.kind}:${x.amount}`)).toEqual(['DEPOSIT:200', 'BALANCE:800', 'PAYOUT:950', 'FEE:50']);
    await assertLedgerInvariant(prisma);
  });
});

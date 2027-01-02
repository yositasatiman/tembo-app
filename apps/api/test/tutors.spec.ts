import { SYSTEM_WALLETS } from '@tembo/db';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { TutorsService } from '../src/tutors/tutors.service';
import { assertLedgerInvariant, balanceOf, createTestApp, makeUser, resetDb } from './helpers';

const allWeek = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const post = (o: Record<string, unknown> = {}) => ({
  subject: 'PROGRAMMING', topic: 'Algorithms & Data Structures', description: 'ติวโจทย์ algorithm ให้เข้าใจเป็นภาพ พร้อมแบบฝึกหัด',
  experience: 'TA วิชา 261217 2 ปี', pricePerHour: 100, mode: 'ONLINE', tags: ['Python', 'C++'], durations: [60, 90], availability: allWeek, ...o,
});
const bkkKey = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

describe('ติวเตอร์ + การจอง', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  async function setup(balance = 200) {
    const tutor = await makeUser(app, { name: 'Pimchanok' });
    const learner = await makeUser(app, { name: 'Maya', balance });
    const p = (await tutor.agent.post('/tutors').send(post()).expect(201)).body;
    await prisma.tutorPost.update({ where: { id: p.id }, data: { status: 'APPROVED' } });
    const date = bkkKey(new Date(Date.now() + 3 * 86_400_000));
    const slots = (await learner.agent.get(`/tutors/${p.id}/slots?date=${date}&minutes=60`).expect(200)).body;
    return { tutor, learner, p, date, slots };
  }
  const toPast = (id: string, hoursAgo = 2) => prisma.tutorBooking.update({ where: { id }, data: { startsAt: new Date(Date.now() - hoursAgo * 3_600_000), endsAt: new Date(Date.now() - (hoursAgo - 1) * 3_600_000) } });

  it('โพสต์: ต้องยืนยัน มช., ตรวจข้อมูล, ค้นหา/กรอง, แก้ไข/ปิดรับ', async () => {
    const unverified = await makeUser(app, { cmu: false });
    await unverified.agent.post('/tutors').send(post()).expect(403);
    const t = await makeUser(app, { name: 'Pimchanok' });
    await t.agent.post('/tutors').send(post({ subject: undefined, subjectName: '', topic: '' })).expect(400); // ต้องมีชื่อวิชา
    await t.agent.post('/tutors').send(post({ availability: [] })).expect(400);
    await t.agent.post('/tutors').send(post({ durations: [45] })).expect(400);
    const p = (await t.agent.post('/tutors').send(post()).expect(201)).body;
    expect(p).toMatchObject({ topic: 'Algorithms & Data Structures', isMine: true, rating: null, open: true, bookBlocked: 'นี่คือโพสต์ของคุณ' });
    expect(p.nextSlots).toHaveLength(3);
    await t.agent.post('/tutors').send(post({ subject: 'MATH', topic: 'Calculus 1', pricePerHour: 50, mode: 'ONSITE', place: 'ห้องสมุดคณะวิศวะ', tags: ['Calculus'] })).expect(201);
    await prisma.tutorPost.updateMany({ data: { status: 'APPROVED' } });
    const u = await makeUser(app);
    expect((await u.agent.get('/tutors?q=python').expect(200)).body.map((x: { topic: string }) => x.topic)).toEqual([]); // แท็กต้องตรงตัว
    expect((await u.agent.get('/tutors?q=Python').expect(200)).body).toHaveLength(1);
    expect((await u.agent.get('/tutors?q=calc').expect(200)).body[0].topic).toBe('Calculus 1');
    expect((await u.agent.get('/tutors?maxPrice=80').expect(200)).body).toHaveLength(1);
    expect((await u.agent.get('/tutors?mode=ONLINE').expect(200)).body).toHaveLength(1);
    expect((await u.agent.get('/tutors?sort=price_low').expect(200)).body[0].pricePerHour).toBe(50);
    expect((await u.agent.get('/tutors?when=week&part=morning').expect(200)).body).toHaveLength(2);
    await u.agent.patch(`/tutors/${p.id}`).send({ pricePerHour: 1 }).expect(403);
    await t.agent.patch(`/tutors/${p.id}`).send({ open: false }).expect(200);
    expect((await u.agent.get('/tutors').expect(200)).body).toHaveLength(1);
    expect((await u.agent.get(`/tutors/${p.id}`).expect(200)).body).toMatchObject({ open: false, bookBlocked: 'ยังไม่เปิดรับจองตอนนี้', nextSlots: [] });
    expect((await t.agent.get('/tutors?filter=board').expect(200)).body).toHaveLength(2);
    await t.agent.delete(`/tutors/${p.id}`).expect(200);
    await u.agent.get(`/tutors/${p.id}`).expect(404);
  });

  it('จอง: หักมัดจำเข้า Escrow, กันจองซ้ำเวลาเดียวกัน, เปิดแชทอัตโนมัติ, ยกเลิกล่วงหน้าคืนเต็ม', async () => {
    const { tutor, learner, p, date, slots } = await setup();
    const slot = slots.find((s: { available: boolean }) => s.available);
    expect(slot).toBeTruthy();
    await tutor.agent.post(`/tutors/${p.id}/book`).send({ startsAt: slot.startsAt, minutes: 60 }).expect(400); // จองตัวเอง
    await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: slot.startsAt, minutes: 45 }).expect(400);
    await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: new Date(new Date(slot.startsAt).getTime() + 10 * 60_000).toISOString(), minutes: 60 }).expect(400);
    const b = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: slot.startsAt, minutes: 60, note: 'อยากทวน DP' }).expect(200)).body;
    // ผู้เรียนจ่ายมัดจำ 20% ผ่าน TEMBO (พักใน Escrow) · ยอดคงเหลือชำระหลังเรียน · ค่าธรรมเนียม 5% หักตอนจ่ายติวเตอร์
    expect(b).toMatchObject({ role: 'LEARNER', status: 'CONFIRMED', phase: 'UPCOMING', deposit: 20, price: 100, remaining: 80, remainingDue: 80, paymentStatus: 'DEPOSIT_PAID', canPayRemaining: false, feePercent: 5, feePreview: { fee: 5, net: 95 }, cancelRefund: 20, note: 'อยากทวน DP' });
    expect(b.payments).toMatchObject([{ kind: 'DEPOSIT', amount: 20 }]);
    expect(b.code).toMatch(/^TB-\d{4}-\d{4}$/);
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(180);
    // เวลาเดียวกัน → คนอื่นจองไม่ได้ และช่องนั้นไม่ว่างแล้ว
    const other = await makeUser(app);
    await other.agent.post(`/tutors/${p.id}/book`).send({ startsAt: slot.startsAt, minutes: 90 }).expect(400);
    const after = (await other.agent.get(`/tutors/${p.id}/slots?date=${date}&minutes=60`).expect(200)).body;
    expect(after.find((s: { startsAt: string }) => s.startsAt === slot.startsAt).available).toBe(false);
    // ติวเตอร์เห็นการจอง + แจ้งเตือน + แชทเปิดแล้ว
    expect((await tutor.agent.get('/bookings?role=tutor').expect(200)).body[0]).toMatchObject({ id: b.id, role: 'TUTOR', learner: { name: 'Maya' } });
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_BOOKED');
    expect((await learner.agent.get(`/chat/users/${tutor.user.id}`).expect(200)).body.conversation.status).toBe('ACCEPTED');
    await other.agent.get(`/bookings/${b.id}`).expect(404);
    expect((await learner.agent.get('/tutors?filter=mytutor').expect(200)).body.map((x: { id: string }) => x.id)).toEqual([p.id]);
    // ยกเลิกล่วงหน้า > 24 ชม. → คืนเต็ม
    const c = (await learner.agent.post(`/bookings/${b.id}/cancel`).send({ reason: 'ติดสอบ' }).expect(200)).body;
    expect(c).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', remainingDue: 0, refunded: 20, forfeited: 0, platformFee: 0, tutorPayout: 0, cancelledByMe: true, cancelRefund: null });
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(200);
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_CANCELLED');
    await learner.agent.post(`/bookings/${b.id}/cancel`).send({}).expect(400);
    await assertLedgerInvariant(prisma);
  });

  it('ยกเลิกกระชั้นชิดคืนครึ่งเดียว / ติวเตอร์ยกเลิกคืนเต็ม / เหรียญไม่พอจองไม่ได้', async () => {
    const { tutor, learner, p, slots } = await setup(40);
    const free = slots.filter((s: { available: boolean }) => s.available);
    const b1 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[0].startsAt, minutes: 60 }).expect(200)).body;
    const b2 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[4].startsAt, minutes: 60 }).expect(200)).body;
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(0);
    await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[8].startsAt, minutes: 60 }).expect(400); // เหรียญไม่พอ
    await prisma.tutorBooking.update({ where: { id: b1.id }, data: { startsAt: new Date(Date.now() + 5 * 3_600_000), endsAt: new Date(Date.now() + 6 * 3_600_000) } });
    expect((await learner.agent.get(`/bookings/${b1.id}`).expect(200)).body.cancelRefund).toBe(10);
    // ยกเลิกกระชั้นชิด: คืนมัดจำ 50% · อีก 50% เป็นค่าชดเชยติวเตอร์ (หักค่าธรรมเนียม 5%)
    expect((await learner.agent.post(`/bookings/${b1.id}/cancel`).send({}).expect(200)).body).toMatchObject({ refunded: 10, forfeited: 10, platformFee: 1, tutorPayout: 9 });
    expect((await tutor.agent.post(`/bookings/${b2.id}/cancel`).send({ reason: 'ป่วย' }).expect(200)).body).toMatchObject({ refunded: 20, tutorPayout: 0, cancelledByMe: true });
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(30);
    expect(await balanceOf(prisma, tutor.wallet.id)).toBe(109);
    expect(await balanceOf(prisma, SYSTEM_WALLETS.BURN)).toBe(1);
    await assertLedgerInvariant(prisma);
  });

  it('หลังเรียน: ยืนยันตรงกัน → ติวเตอร์ได้ค่าเรียนหักค่าธรรมเนียม + รีวิว (ได้ 10 เหรียญ, รีวิวซ้ำไม่ได้), แจ้งไม่ตรง → แอดมินตัดสิน, ไม่มีใครแจ้ง 48 ชม. → ระบบสรุป', async () => {
    const { tutor, learner, p, slots } = await setup(500);
    const free = slots.filter((s: { available: boolean }) => s.available);
    const b = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[0].startsAt, minutes: 60 }).expect(200)).body;
    await learner.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(400); // ยังไม่ถึงเวลา
    await toPast(b.id);
    expect((await learner.agent.get(`/bookings/${b.id}`).expect(200)).body).toMatchObject({ phase: 'AWAITING', canReport: true, cancelRefund: null });
    await learner.agent.post(`/bookings/${b.id}/review`).send({ rating: 5 }).expect(400);
    expect((await learner.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(200)).body).toMatchObject({ status: 'CONFIRMED', myReport: 'HAPPENED' });
    await learner.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(400);
    // เรียนเสร็จ: ติวเตอร์ได้มัดจำ (หักค่าธรรมเนียม) · ผู้เรียนมียอดคงเหลือ 80
    expect((await tutor.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(200)).body).toMatchObject({ status: 'COMPLETED', refunded: 0, forfeited: 20, platformFee: 1, tutorPayout: 19, paymentStatus: 'BALANCE_DUE', remainingDue: 80 });
    expect((await learner.agent.get(`/bookings/${b.id}`).expect(200)).body).toMatchObject({ canPayRemaining: true });
    await tutor.agent.post(`/bookings/${b.id}/pay`).expect(403);
    // ผู้เรียนชำระยอดคงเหลือผ่าน TEMBO → จ่ายติวเตอร์ทันที (หักค่าธรรมเนียม)
    expect((await learner.agent.post(`/bookings/${b.id}/pay`).expect(200)).body).toMatchObject({ paymentStatus: 'PAID', remainingDue: 0, paidRemaining: 80, forfeited: 100, platformFee: 5, tutorPayout: 95, canPayRemaining: false });
    await learner.agent.post(`/bookings/${b.id}/pay`).expect(400);
    expect((await learner.agent.get(`/bookings/${b.id}`).expect(200)).body.payments.map((x: { kind: string; amount: number }) => `${x.kind}:${x.amount}`)).toEqual(['DEPOSIT:20', 'PAYOUT:19', 'FEE:1', 'BALANCE:80', 'PAYOUT:76', 'FEE:4']);
    expect((await tutor.agent.get('/notifications').expect(200)).body.items[0].type).toBe('TUTOR_PAYMENT');
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(400);
    expect(await balanceOf(prisma, tutor.wallet.id)).toBe(195);
    expect(await balanceOf(prisma, SYSTEM_WALLETS.BURN)).toBe(5);
    await tutor.agent.post(`/bookings/${b.id}/review`).send({ rating: 5 }).expect(403);
    const r = (await learner.agent.post(`/bookings/${b.id}/review`).send({ rating: 4, tags: ['CLEAR', 'PATIENT'], comment: 'อธิบายเข้าใจง่ายมาก' }).expect(200)).body;
    expect(r).toMatchObject({ reward: 10, booking: { reviewed: true, canReview: false } });
    await learner.agent.post(`/bookings/${b.id}/review`).send({ rating: 5 }).expect(400);
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(410);
    const d = (await learner.agent.get(`/tutors/${p.id}`).expect(200)).body;
    expect(d).toMatchObject({ rating: 4, ratingCount: 1, bookingCount: 1, reviews: [{ author: 'Maya', rating: 4, comment: 'อธิบายเข้าใจง่ายมาก' }], tagCounts: [{ tag: 'CLEAR', count: 1 }, { tag: 'PATIENT', count: 1 }] });
    expect((await tutor.agent.get('/tutors/board').expect(200)).body.stats).toMatchObject({ completed: 1, students: 1, earned: 95, rating: 4 });

    // แจ้งไม่ตรงกัน → DISPUTED → แอดมินตัดสินว่าผู้เรียนไม่มา (ติวเตอร์ได้ค่าเรียน)
    const b2 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[4].startsAt, minutes: 60 }).expect(200)).body;
    await toPast(b2.id, 5);
    await learner.agent.post(`/bookings/${b2.id}/report`).send({ outcome: 'OTHER_NO_SHOW' }).expect(200);
    expect((await tutor.agent.post(`/bookings/${b2.id}/report`).send({ outcome: 'HAPPENED' }).expect(200)).body.status).toBe('DISPUTED');
    const admin = await makeUser(app, { role: 'ADMIN' });
    await learner.agent.get('/admin/tutor/disputes').expect(403);
    expect((await admin.agent.get('/admin/tutor/disputes').expect(200)).body).toMatchObject([{ id: b2.id, learnerReport: 'TUTOR_NO_SHOW', tutorReport: 'HAPPENED' }]);
    await admin.agent.post(`/admin/tutor/bookings/${b2.id}/resolve`).send({ outcome: 'NO_SHOW' }).expect(200);
    expect((await learner.agent.get(`/bookings/${b2.id}`).expect(200)).body).toMatchObject({ status: 'NO_SHOW', forfeited: 20, refunded: 0, tutorPayout: 19, paymentStatus: 'CLOSED', remainingDue: 0 });
    await admin.agent.post(`/admin/tutor/bookings/${b2.id}/resolve`).send({ outcome: 'COMPLETED' }).expect(400);

    // ติวเตอร์ยอมรับว่าไม่ได้มา → คืนทันที
    const b3 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[8].startsAt, minutes: 60 }).expect(200)).body;
    await toPast(b3.id, 8);
    expect((await tutor.agent.post(`/bookings/${b3.id}/report`).send({ outcome: 'MY_NO_SHOW' }).expect(200)).body).toMatchObject({ status: 'REFUNDED', refunded: 20, tutorPayout: 0, paymentStatus: 'REFUNDED' });

    // ไม่มีใครแจ้ง / แจ้งฝ่ายเดียว → ครบ 48 ชม. ระบบสรุป
    const b4 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[12].startsAt, minutes: 60 }).expect(200)).body;
    const b5 = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[16].startsAt, minutes: 60 }).expect(200)).body;
    await toPast(b4.id, 60); await toPast(b5.id, 70);
    await tutor.agent.post(`/bookings/${b5.id}/report`).send({ outcome: 'OTHER_NO_SHOW' }).expect(200);
    await app.get(TutorsService).sweep();
    expect((await learner.agent.get(`/bookings/${b4.id}`).expect(200)).body).toMatchObject({ status: 'COMPLETED', refunded: 0, tutorPayout: 19, paymentStatus: 'BALANCE_DUE', remainingDue: 80 });
    expect((await learner.agent.get(`/bookings/${b5.id}`).expect(200)).body).toMatchObject({ status: 'NO_SHOW', forfeited: 20 });
    expect(await balanceOf(prisma, learner.wallet.id)).toBe(350);
    await assertLedgerInvariant(prisma);
  });

  it('รายงานรีวิว → แอดมินซ่อน (คะแนนเฉลี่ยคำนวณใหม่), แชร์ติวเตอร์ในแชท', async () => {
    const { tutor, learner, p, slots } = await setup();
    const free = slots.filter((s: { available: boolean }) => s.available);
    const b = (await learner.agent.post(`/tutors/${p.id}/book`).send({ startsAt: free[0].startsAt, minutes: 60 }).expect(200)).body;
    await toPast(b.id);
    await learner.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(200);
    await tutor.agent.post(`/bookings/${b.id}/report`).send({ outcome: 'HAPPENED' }).expect(200);
    await learner.agent.post(`/bookings/${b.id}/review`).send({ rating: 1, comment: 'ไม่ดี' }).expect(200);
    const rid = (await tutor.agent.get(`/tutors/${p.id}`).expect(200)).body.reviews[0].id;
    await learner.agent.post(`/tutors/reviews/${rid}/report`).send({ reason: 'SPAM' }).expect(400);
    await tutor.agent.post(`/tutors/reviews/${rid}/report`).send({ reason: 'INAPPROPRIATE', detail: 'ไม่จริง' }).expect(200);
    const admin = await makeUser(app, { role: 'ADMIN' });
    expect((await admin.agent.get('/admin/reports').expect(200)).body[0]).toMatchObject({ reason: 'INAPPROPRIATE', review: { id: rid, rating: 1, hidden: false } });
    await admin.agent.post(`/admin/tutor/reviews/${rid}/hide`).expect(200);
    expect((await learner.agent.get(`/tutors/${p.id}`).expect(200)).body).toMatchObject({ rating: null, ratingCount: 0, reviews: [] });
    expect((await admin.agent.get('/admin/reports').expect(200)).body[0]).toMatchObject({ resolved: true, review: { hidden: true } });

    const conv = (await learner.agent.get(`/chat/users/${tutor.user.id}`).expect(200)).body.conversation;
    await learner.agent.post(`/chat/${conv.id}/messages`).send({ body: '', share: { type: 'TUTOR', id: p.id }, clientId: 'client-tutor-1' }).expect(200);
    const m = (await tutor.agent.get(`/chat/${conv.id}`).expect(200)).body.messages.at(-1);
    expect(m.share).toMatchObject({ type: 'TUTOR', id: p.id, title: 'Algorithms & Data Structures', available: true });
    expect(m.share.meta).toContain('เขียนโปรแกรม');
  });
});

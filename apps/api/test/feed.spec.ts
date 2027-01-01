import { INestApplication } from '@nestjs/common';
import { scoreFeedItem, type SurveySummary, pick } from '@tembo/shared';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const qs = (n: number) => Array.from({ length: n }, (_, i) => ({ type: 'SINGLE_CHOICE', title: `ข้อ ${i + 1}`, required: true, options: ['ใช่', 'ไม่'] }));
const survey = (o: Record<string, unknown> = {}) => ({ title: 'แบบสอบถาม', questions: qs(5), rewardPerResponse: 5, quota: 10, closesAt: inDays(10), ownerContribution: 50, ...o });
const event = (o: Record<string, unknown> = {}) => ({
  title: 'งานทดสอบ', description: 'รายละเอียดงานทดสอบ', hostName: 'ชมรม', category: 'CLUB', location: 'มช.',
  startsAt: inDays(10), endsAt: new Date(Date.now() + 10 * 86_400_000 + 3_600_000).toISOString(), ...o,
});

describe('ฟีดรวม + จับคู่ความสนใจ', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('คะแนน: ความสนใจ 1 หัวข้อชนะรางวัลสูงสุด', () => {
    const base = { tags: [], ownerFaculty: 'วิทยาศาสตร์', questionCount: 5, closesAt: inDays(10) } as unknown as SurveySummary;
    const viewer = { interests: ['ดนตรี'], faculty: 'สังคมศาสตร์' };
    const rich = scoreFeedItem({ kind: 'survey', survey: { ...base, rewardPerResponse: 1000 } }, viewer);
    const match = scoreFeedItem({ kind: 'survey', survey: { ...base, tags: ['ดนตรี'], rewardPerResponse: 2 } }, viewer);
    expect(rich.score).toBe(1.5);
    expect(rich.relevant).toBe(false);
    expect(match.score).toBeGreaterThan(rich.score);
    expect(match.reasons.map((r) => pick(r, 'th'))).toContain('สนใจดนตรี');
    expect(match.reasons.map((r) => pick(r, 'en'))).toContain('You like Music');
  });

  it('All: ใกล้หมดเขต / รางวัลสูงสุด / ติวเตอร์ใน Newest / Saved รวมทุกประเภทเรียงตามเวลาที่บันทึก', async () => {
    const viewer = await makeUser(app);
    const a = await makeUser(app, { balance: 500 });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    const sSoon = (await a.agent.post('/surveys').send(survey({ title: 'ใกล้ปิด', closesAt: inDays(1) })).expect(201)).body;
    const sLate = (await a.agent.post('/surveys').send(survey({ title: 'ปิดช้า', closesAt: inDays(20), rewardPerResponse: 10, quota: 5, ownerContribution: 50 })).expect(201)).body;
    const sFree = (await a.agent.post('/surveys').send(survey({ title: 'รางวัลน้อย', closesAt: inDays(5), rewardPerResponse: 2, quota: 10, ownerContribution: 20 })).expect(201)).body;
    const ev = (await a.agent.post('/events').send(event({ registrationClosesAt: inDays(3) })).expect(201)).body;
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    const tp = (await a.agent.post('/tutors').send({ subject: 'MATH', topic: 'Calculus 1', description: 'ติวแคลคูลัสพื้นฐานให้เข้าใจง่ายพร้อมแบบฝึกหัด', experience: 'TA 2 ปี', pricePerHour: 200, mode: 'ONLINE', durations: [60], availability: [{ day: 1, start: '09:00', end: '12:00' }] }).expect(201)).body;
    await admin.agent.post(`/admin/tutor/posts/${tp.id}/approve`).expect(200);

    const ids = (r: { body: { id: string }[] }) => r.body.map((i) => i.id);
    expect(ids(await viewer.agent.get('/explore?sort=closing').expect(200))).toEqual([sSoon.id, ev.id, sFree.id, sLate.id]);
    expect((await viewer.agent.get('/explore?sort=closing').expect(200)).body[0].reasons[0]).toMatch(/^ปิดในอีก/);
    expect(ids(await viewer.agent.get('/explore?sort=rewards').expect(200))).toEqual([sLate.id, sSoon.id, sFree.id]);
    const newest = (await viewer.agent.get('/explore').expect(200)).body;
    expect(newest[0]).toMatchObject({ kind: 'tutor', id: tp.id });

    await viewer.agent.post(`/surveys/${sLate.id}/save`).expect(200);
    await viewer.agent.post(`/events/${ev.id}/save`).expect(200);
    await viewer.agent.post(`/tutors/${tp.id}/save`).expect(200);
    const saved = (await viewer.agent.get('/explore?sort=saved').expect(200)).body;
    expect(saved.map((i: { kind: string }) => i.kind)).toEqual(['tutor', 'event', 'survey']);
    expect(saved[0].tutor.saved).toBe(true);
    expect((await viewer.agent.get('/tutors?filter=saved').expect(200)).body).toHaveLength(1);
    await viewer.agent.delete(`/tutors/${tp.id}/save`).expect(200);
    expect((await viewer.agent.get('/explore?sort=saved').expect(200)).body).toHaveLength(2);
  });

  it('Feed › Faculty / University + สิทธิ์โพสต์ทางการ', async () => {
    const viewer = await makeUser(app);
    await prisma.user.update({ where: { id: viewer.user.id }, data: { faculty: 'วิศวกรรมศาสตร์' } });
    const eng = await makeUser(app, { balance: 500 });
    await prisma.user.update({ where: { id: eng.user.id }, data: { faculty: 'วิศวกรรมศาสตร์' } });
    const sci = await makeUser(app, { balance: 500 });
    await prisma.user.update({ where: { id: sci.user.id }, data: { faculty: 'วิทยาศาสตร์' } });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });

    // ไม่มีสิทธิ์ → โพสต์ประเภท University/Faculty ไม่ได้
    await eng.agent.post('/events').send(event({ category: 'FACULTY' })).expect(403);
    await eng.agent.post('/events').send(event({ category: 'UNIVERSITY' })).expect(403);
    await viewer.agent.post('/admin/official-posters').send({ email: eng.user.email, canPostUniversity: false, canPostFaculty: true }).expect(403);
    await admin.agent.post('/admin/official-posters').send({ email: eng.user.email, canPostUniversity: false, canPostFaculty: true }).expect(200);
    await admin.agent.post('/admin/official-posters').send({ email: sci.user.email, canPostUniversity: true, canPostFaculty: false }).expect(200);
    expect((await admin.agent.get('/admin/official-posters').expect(200)).body).toHaveLength(2);
    expect((await eng.agent.get('/me').expect(200)).body).toMatchObject({ canPostFaculty: true, canPostUniversity: false });

    const fac = (await eng.agent.post('/events').send(event({ title: 'งานคณะวิศวะ', category: 'FACULTY' })).expect(201)).body;
    const uni = (await sci.agent.post('/events').send(event({ title: 'งานมหาวิทยาลัย', category: 'UNIVERSITY' })).expect(201)).body;
    const club = (await sci.agent.post('/events').send(event({ title: 'งานชมรมวิทย์' })).expect(201)).body;
    for (const e of [fac, uni, club]) await admin.agent.post(`/admin/events/${e.id}/review`).send({ approve: true }).expect(200);
    const sEng = (await eng.agent.post('/surveys').send(survey({ title: 'แบบสอบถามวิศวะ' })).expect(201)).body;
    const sUni = (await sci.agent.post('/surveys').send(survey({ title: 'แบบสอบถามมหาวิทยาลัย' })).expect(201)).body;

    const ids = (r: { body: { id: string }[] }) => r.body.map((i) => i.id).sort();
    expect(ids(await viewer.agent.get('/feed?tab=faculty').expect(200))).toEqual([fac.id, sEng.id].sort());
    expect(ids(await viewer.agent.get('/feed?tab=university').expect(200))).toEqual([uni.id, sUni.id].sort());
    // ถอนสิทธิ์
    await admin.agent.post('/admin/official-posters').send({ email: sci.user.email, canPostUniversity: false, canPostFaculty: false }).expect(200);
    expect((await admin.agent.get('/admin/official-posters').expect(200)).body).toHaveLength(1);
  });

  it('all = ใหม่สุดก่อน ไม่รวมของตัวเองและที่ตอบแล้ว / foryou = เฉพาะที่ตรงความสนใจหรือคณะ เรียงตามคะแนน', async () => {
    const viewer = await makeUser(app);
    await prisma.user.update({ where: { id: viewer.user.id }, data: { interests: ['ดนตรี', 'อาหาร'], faculty: 'สังคมศาสตร์' } });
    const a = await makeUser(app, { balance: 500 });
    const admin = await makeUser(app, { role: 'ADMIN', balance: 0 });
    await prisma.user.update({ where: { id: a.user.id }, data: { faculty: 'วิทยาศาสตร์' } });

    const sMusic = (await a.agent.post('/surveys').send(survey({ title: 'ดนตรี', tags: ['ดนตรี'] })).expect(201)).body;
    const sRich = (await a.agent.post('/surveys').send(survey({ title: 'รางวัลสูง', rewardPerResponse: 20, quota: 5, ownerContribution: 100 })).expect(201)).body;
    const ev = (await a.agent.post('/events').send(event({ tags: ['อาหาร', 'ดนตรี'] })).expect(201)).body;
    await admin.agent.post(`/admin/events/${ev.id}/review`).send({ approve: true }).expect(200);
    await viewer.agent.post('/surveys').send(survey({ title: 'ของฉัน', tags: ['ดนตรี'] })).expect(201);

    const all = (await viewer.agent.get('/explore').expect(200)).body;
    expect(all.map((i: { id: string }) => i.id)).toEqual([ev.id, sRich.id, sMusic.id]);

    const mine = (await viewer.agent.get('/feed').expect(200)).body;
    expect(mine.map((i: { id: string }) => i.id)).toEqual([ev.id, sMusic.id]);
    expect(mine[0].reasons).toEqual(expect.arrayContaining(['สนใจอาหาร', 'สนใจดนตรี']));

    // ตอบแล้วหายจากฟีด
    const questions = await prisma.surveyQuestion.findMany({ where: { surveyId: sMusic.id } });
    await viewer.agent.post(`/surveys/${sMusic.id}/responses`).send({ answers: Object.fromEntries(questions.map((q) => [q.id, 0])) }).expect(200);
    expect((await viewer.agent.get('/feed?tab=foryou').expect(200)).body.map((i: { id: string }) => i.id)).toEqual([ev.id]);
  });
});

import { INestApplication } from '@nestjs/common';
import { preferenceKeywords, scoreFeedItem, type SurveySummary } from '@tembo/shared';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const survey = (title: string, tags: string[] = []) => ({
  title, questions: [{ type: 'SINGLE_CHOICE', title: 'ข้อ 1', required: true, options: ['ใช่', 'ไม่ใช่'] }],
  tags, rewardPerResponse: 0, quota: 10, closesAt: inDays(7), ownerContribution: 0,
});

describe('ปรับแต่งความชอบ (Feed › For You)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('บันทึกหัวข้อละเอียด → ได้หมวดหลักอัตโนมัติ + ข้อความเล่าความชอบ / แก้โปรไฟล์ไม่ล้างความสนใจ', async () => {
    const { agent } = await makeUser(app);
    await agent.patch('/me/preferences').send({ topics: [] }).expect(400);
    await agent.patch('/me/preferences').send({ topics: ['ไม่มีหัวข้อนี้'] }).expect(400);
    const me = (await agent.patch('/me/preferences').send({ topics: ['คาเฟ่', 'ปัญญาประดิษฐ์ (AI)'], preferenceText: 'ช่วงนี้อยากหาที่ฝึกงานสาย data และชอบไปคาเฟ่' }).expect(200)).body;
    expect(me.interestTopics).toEqual(['คาเฟ่', 'ปัญญาประดิษฐ์ (AI)']);
    expect(me.interests.sort()).toEqual(['อาหาร', 'เทคโนโลยี'].sort());
    expect(me.preferenceText).toMatch(/ฝึกงาน/);
    const after = (await agent.patch('/me/profile').send({ displayName: 'Mew', faculty: 'วิศวกรรมศาสตร์', studyYear: 3 }).expect(200)).body;
    expect(after).toMatchObject({ displayName: 'Mew', profileDone: true, interestTopics: ['คาเฟ่', 'ปัญญาประดิษฐ์ (AI)'] });
    expect(after.interests).toHaveLength(2);
  });

  it('ฟีด For You จับคู่หัวข้อละเอียดและคำในข้อความเล่าความชอบกับชื่อโพสต์', async () => {
    const owner = await makeUser(app);
    const u = await makeUser(app);
    await prisma.user.update({ where: { id: u.user.id }, data: { interests: ['กีฬา'] } });
    const cafe = (await owner.agent.post('/surveys').send(survey('รีวิวคาเฟ่รอบมหาวิทยาลัย')).expect(201)).body;
    const intern = (await owner.agent.post('/surveys').send(survey('ประสบการณ์ฝึกงานของนักศึกษาปี 4')).expect(201)).body;
    await owner.agent.post('/surveys').send(survey('ความพึงพอใจหอพัก')).expect(201);
    await u.agent.patch('/me/preferences').send({ interests: ['กีฬา'], topics: ['คาเฟ่'], preferenceText: 'อยากหาที่ฝึกงาน' }).expect(200);
    const feed = (await u.agent.get('/feed').expect(200)).body;
    expect(feed.map((i: { id: string }) => i.id).slice(0, 2).sort()).toEqual([cafe.id, intern.id].sort());
    expect(feed.find((i: { id: string }) => i.id === cafe.id).reasons[0]).toBe('สนใจคาเฟ่');
    expect(feed.find((i: { id: string }) => i.id === intern.id).reasons).toContain('ตรงกับที่คุณเล่าไว้');
  });

  it('preferenceKeywords ตัดคำไทยและหาหัวข้อที่พูดถึง', () => {
    const k = preferenceKeywords('ชอบถ่ายรูปและไปคาเฟ่ ช่วงนี้สนใจ machine learning');
    expect(k).toEqual(expect.arrayContaining(['คาเฟ่', 'ถ่ายภาพ', 'ปัญญาประดิษฐ์ (AI)']));
    expect(k).not.toContain('และ');
    const s = { title: 'Workshop ถ่ายภาพ', description: null, tags: [] } as unknown as SurveySummary;
    expect(scoreFeedItem({ kind: 'survey', survey: { ...s, questionCount: 5, rewardPerResponse: 0, closesAt: inDays(7), ownerFaculty: null } }, { interests: [], faculty: null, topics: ['ถ่ายภาพ'] }).relevant).toBe(true);
  });
});

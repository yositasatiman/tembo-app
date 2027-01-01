import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

type P = { id: string; name: string; relation: string; sharedInterests: string[]; mutualFriends: number; requestId: string | null };

describe('Society', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => { ({ app, prisma } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  async function person(name: string, interests: string[], o: Record<string, unknown> = {}) {
    const u = await makeUser(app, { name, ...o });
    await prisma.user.update({ where: { id: u.user.id }, data: { interests, faculty: 'วิศวกรรมศาสตร์', studyYear: 3, ...(o.data as object ?? {}) } });
    return u;
  }

  it('โปรไฟล์ใหม่: bio / สาขา / ทักษะ / ซ่อนจาก Society', async () => {
    const a = await person('Alice', ['ดนตรี']);
    const me = (await a.agent.patch('/me/profile').send({ displayName: 'Alice', faculty: 'วิศวกรรมศาสตร์', studyYear: 3, interests: ['ดนตรี'], bio: 'ชอบดนตรี', major: 'Computer Engineering', skills: ['Python', 'Python', 'Figma'], discoverable: false }).expect(200)).body;
    expect(me).toMatchObject({ bio: 'ชอบดนตรี', major: 'Computer Engineering', skills: ['Python', 'Figma'], discoverable: false });
    const b = await person('Bob', ['ดนตรี']);
    expect((await b.agent.get('/society/people').expect(200)).body).toHaveLength(0);
    // ซ่อนโปรไฟล์: คนแปลกหน้าเปิดจากลิงก์ไม่ได้ ส่งคำขอก็ไม่ได้ · เจ้าของ/แอดมิน/คนที่รู้จักกันแล้วยังเห็น
    await b.agent.get(`/society/users/${a.user.id}`).expect(404);
    await b.agent.post('/society/requests').send({ userId: a.user.id }).expect(404);
    expect((await a.agent.get(`/society/users/${a.user.id}`).expect(200)).body).toMatchObject({ name: 'Alice', bio: 'ชอบดนตรี', major: 'Computer Engineering' });
    const admin = await makeUser(app, { role: 'ADMIN' });
    await admin.agent.get(`/society/users/${a.user.id}`).expect(200);
    await a.agent.post('/society/requests').send({ userId: b.user.id }).expect(200); // Alice เป็นฝ่ายขอ → Bob เห็นโปรไฟล์และรับได้
    expect((await b.agent.get(`/society/users/${a.user.id}`).expect(200)).body).toMatchObject({ name: 'Alice', relation: 'INCOMING' });
  });

  it('หาเพื่อน: เรียงตามความสนใจที่ตรงกัน, ค้นหา, กรองคณะ/ชั้นปี, ไม่แสดงคนที่บล็อก', async () => {
    const me = await person('Me', ['ดนตรี', 'เทคโนโลยี', 'กีฬา']);
    await person('Two', ['ดนตรี', 'เทคโนโลยี'], { data: { faculty: 'มนุษยศาสตร์', studyYear: 1, skills: ['Figma'] } });
    await person('One', ['ดนตรี']);
    const blocked = await person('Blocked', ['ดนตรี', 'เทคโนโลยี', 'กีฬา']);
    await blocked.agent.post(`/chat/users/${me.user.id}/block`).expect(200);
    const list: P[] = (await me.agent.get('/society/people').expect(200)).body;
    expect(list.map((x) => x.name)).toEqual(['Two', 'One']);
    expect(list[0].sharedInterests).toEqual(['ดนตรี', 'เทคโนโลยี']);
    expect((await me.agent.get('/society/people?q=figma').expect(200)).body.map((x: P) => x.name)).toEqual(['Two']);
    expect((await me.agent.get('/society/people?filter=faculty').expect(200)).body.map((x: P) => x.name)).toEqual(['One']);
    expect((await me.agent.get('/society/people?filter=year').expect(200)).body.map((x: P) => x.name)).toEqual(['One']);
    await me.agent.get(`/society/users/${blocked.user.id}`).expect(404);
  });

  it('คำขอเป็นเพื่อน: ส่ง → รับ = เป็นเพื่อน + แชทได้, เพื่อนร่วมกัน, ยกเลิก/ปฏิเสธ/เลิกเป็นเพื่อน', async () => {
    const a = await person('Alice', ['ดนตรี']);
    const b = await person('Bob', ['ดนตรี']);
    const c = await person('Carol', ['ดนตรี']);
    const unverified = await person('New', ['ดนตรี'], { cmu: false });
    const dan = await person('Dan', ['ดนตรี']);
    // ยังไม่ยืนยัน มช. ส่งคำขอเป็นเพื่อนไม่ได้ แต่รับคำขอที่คนอื่นส่งมาได้
    await unverified.agent.post('/society/requests').send({ userId: dan.user.id }).expect(403);
    await dan.agent.post('/society/requests').send({ userId: unverified.user.id }).expect(200);
    expect((await unverified.agent.post('/society/requests').send({ userId: dan.user.id }).expect(200)).body.relation).toBe('FRIENDS');
    await a.agent.post('/society/requests').send({ userId: a.user.id }).expect(400);

    const pr = (await a.agent.post('/society/requests').send({ userId: b.user.id, message: 'เจอกันที่ชมรม' }).expect(200)).body;
    expect(pr.relation).toBe('OUTGOING');
    const inc = (await b.agent.get(`/society/users/${a.user.id}`).expect(200)).body;
    expect(inc).toMatchObject({ relation: 'INCOMING', requestMessage: 'เจอกันที่ชมรม' });
    expect((await b.agent.get('/notifications').expect(200)).body.items[0].type).toBe('FRIEND_REQUEST');
    expect((await b.agent.get('/society/friends').expect(200)).body.incoming).toMatchObject([{ name: 'Alice', message: 'เจอกันที่ชมรม' }]);
    await a.agent.post(`/society/requests/${inc.requestId}/accept`).expect(400); // ผู้ขอรับเองไม่ได้
    expect((await b.agent.post(`/society/requests/${inc.requestId}/accept`).expect(200)).body.relation).toBe('FRIENDS');
    expect((await a.agent.get('/notifications').expect(200)).body.items[0].type).toBe('FRIEND_ACCEPTED');
    expect((await a.agent.get(`/chat/users/${b.user.id}`).expect(200)).body.conversation.status).toBe('ACCEPTED');

    // C เป็นเพื่อนกับ B → A กับ C มีเพื่อนร่วมกัน 1 คน; C ขอ A แล้ว A ขอกลับ = รับอัตโนมัติ
    const r2 = (await c.agent.post('/society/requests').send({ userId: b.user.id }).expect(200)).body;
    await b.agent.post(`/society/requests/${r2.requestId}/accept`).expect(200);
    expect((await a.agent.get(`/society/users/${c.user.id}`).expect(200)).body).toMatchObject({ mutualFriends: 1, mutualNames: ['Bob'] });
    await c.agent.post('/society/requests').send({ userId: a.user.id }).expect(200);
    expect((await a.agent.post('/society/requests').send({ userId: c.user.id }).expect(200)).body.relation).toBe('FRIENDS');
    expect((await a.agent.get('/society/friends').expect(200)).body.friends.map((x: P) => x.name).sort()).toEqual(['Bob', 'Carol']);

    // ปฏิเสธ → ฝั่งผู้ขอยังเห็น "ส่งแล้ว"; ยกเลิกได้
    const d = await person('Dan', ['ดนตรี']);
    const rd = (await d.agent.post('/society/requests').send({ userId: a.user.id }).expect(200)).body;
    await a.agent.post(`/society/requests/${rd.requestId}/decline`).expect(200);
    expect((await d.agent.get(`/society/users/${a.user.id}`).expect(200)).body.relation).toBe('OUTGOING');
    expect((await a.agent.get(`/society/users/${d.user.id}`).expect(200)).body.relation).toBe('NONE');
    expect((await d.agent.get('/society/friends').expect(200)).body.outgoing).toHaveLength(1);
    await d.agent.delete(`/society/requests/${rd.requestId}`).expect(200);
    expect((await d.agent.get(`/society/users/${a.user.id}`).expect(200)).body.relation).toBe('NONE');

    await a.agent.delete(`/society/friends/${b.user.id}`).expect(200);
    await a.agent.delete(`/society/friends/${b.user.id}`).expect(404);
    expect((await b.agent.get('/society/friends').expect(200)).body.friends.map((x: P) => x.name)).toEqual(['Carol']);

    // รายงานผู้ใช้ด้วยเหตุผล "โปรไฟล์ปลอม"
    await a.agent.post(`/chat/users/${d.user.id}/report`).send({ reason: 'FAKE', detail: 'ใช้รูปคนอื่น' }).expect(200);
  });
});

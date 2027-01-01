import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../src/common/auth';
import { PrismaService } from '../src/prisma/prisma.service';
import { ageOtps, createTestApp, FakeMail, login, makeUser, resetDb } from './helpers';

const cookieOf = (res: request.Response, name: string) =>
  ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${name}=`))?.split(';')[0];

describe('เซสชันผูกกับ access token · ความเป็นส่วนตัว (รอบแก้ช่องโหว่)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: FakeMail;
  beforeAll(async () => ({ app, prisma, mail } = await createTestApp()));
  beforeEach(async () => { await resetDb(prisma); mail.sent = []; });
  afterAll(async () => app.close());

  const http = () => request(app.getHttpServer());

  it('หมุน refresh token แล้ว access token ใหม่ใช้ได้ และออกจากระบบด้วย access token อย่างเดียวก็ตัดทั้งเซสชัน', async () => {
    const { res } = await login(app, prisma, mail, 'rot2@cmu.ac.th');
    const at1 = cookieOf(res, ACCESS_COOKIE)!;
    const rt1 = cookieOf(res, REFRESH_COOKIE)!;
    const r = await http().post('/auth/refresh').set('Cookie', rt1).expect(200);
    const at2 = cookieOf(r, ACCESS_COOKIE)!;
    const rt2 = cookieOf(r, REFRESH_COOKIE)!;
    // token เดิมกับใหม่อยู่ในเซสชันเดียวกัน ยังใช้ได้ทั้งคู่จนกว่าจะออกจากระบบ (หลายแท็บไม่หลุด)
    await http().get('/me').set('Cookie', at1).expect(200);
    await http().get('/me').set('Cookie', at2).expect(200);
    // ออกจากระบบโดยไม่มี refresh cookie → ใช้ familyId จาก access token
    await http().post('/auth/logout').set('Cookie', at2).expect(200);
    await http().get('/me').set('Cookie', at2).expect(401);
    await http().get('/me').set('Cookie', at1).expect(401);
    await http().post('/auth/refresh').set('Cookie', rt2).expect(401);
  });

  it('เครื่องอื่นไม่หลุดตอนเครื่องหนึ่งออกจากระบบ · เปลี่ยนรหัสผ่านแล้วเครื่องที่เปลี่ยนยังใช้ต่อได้ เครื่องอื่นหลุดทันที', async () => {
    const a = await makeUser(app);
    const dev2 = await app.get(AuthService).issueSession(a.user, 'Device-2');
    const dev3 = await app.get(AuthService).issueSession(a.user, 'Device-3');
    await http().post('/auth/logout').set('Cookie', `${REFRESH_COOKIE}=${dev3.refreshToken}`).expect(200);
    await http().get('/me').set('Cookie', `${ACCESS_COOKIE}=${dev3.accessToken}`).expect(401);
    await http().get('/me').set('Cookie', `${ACCESS_COOKIE}=${dev2.accessToken}`).expect(200);
    await a.agent.get('/me').expect(200);

    await a.agent.post('/auth/password').send({ password: 'OldPass#2026' }).expect(200); // ตั้งครั้งแรก: ไม่ตัดเครื่องอื่น
    await http().get('/me').set('Cookie', `${ACCESS_COOKIE}=${dev2.accessToken}`).expect(200);
    await a.agent.post('/auth/password').send({ currentPassword: 'OldPass#2026', password: 'NewPass#2026' }).expect(200);
    await a.agent.get('/me').expect(200);
    await http().get('/me').set('Cookie', `${ACCESS_COOKIE}=${dev2.accessToken}`).expect(401);
  });

  it('รีเซ็ตรหัสผ่านด้วย OTP = ออกจากระบบทุกเครื่องเดิม', async () => {
    const email = 'reset2@cmu.ac.th';
    const { agent, res } = await login(app, prisma, mail, email);
    await agent.post('/auth/password').send({ password: 'Tembo@2026' }).expect(200);
    const oldAt = cookieOf(res, ACCESS_COOKIE)!;
    await ageOtps(prisma);
    await http().post('/auth/otp/request').send({ email, reset: true, mode: 'signin' }).expect(200);
    await http().post('/auth/otp/verify').send({ email, code: mail.lastCode(email)!, reset: true, mode: 'signin' }).expect(200);
    await http().get('/me').set('Cookie', oldAt).expect(401);
  });

  it('token ที่ไม่มีเซสชัน (รุ่นเก่า) ใช้ไม่ได้ แต่ refresh แล้วใช้ต่อได้', async () => {
    const { res } = await login(app, prisma, mail, 'legacy@cmu.ac.th');
    const rt = cookieOf(res, REFRESH_COOKIE)!;
    await prisma.session.updateMany({ data: { familyId: null } }); // เซสชันที่สร้างก่อนมี familyId
    const r = await http().post('/auth/refresh').set('Cookie', rt).expect(200);
    await http().get('/me').set('Cookie', cookieOf(r, ACCESS_COOKIE)!).expect(200);
  });

  it('ไม่ระบุโหมด: ตอบเหมือนกันทั้งอีเมลที่มีบัญชีและไม่มี · ใส่รหัสผ่านกับอีเมลที่ไม่มีบัญชี = รหัสผ่านผิด', async () => {
    const { agent } = await login(app, prisma, mail, 'has@cmu.ac.th');
    await agent.post('/auth/password').send({ password: 'ValidPass#1' }).expect(200);
    await ageOtps(prisma);
    const a = (await http().post('/auth/otp/request').send({ email: 'has@cmu.ac.th' }).expect(200)).body;
    const b = (await http().post('/auth/otp/request').send({ email: 'nobody-xyz@cmu.ac.th' }).expect(200)).body;
    expect(a).toEqual(b);
    await http().post('/auth/otp/request').send({ email: 'nobody-abc@cmu.ac.th', password: 'Whatever#1' }).expect(401);
  });

  it('ค้นแชทไม่เจอคนที่ซ่อนโปรไฟล์ · คนที่คุยกันอยู่แล้วยังเปิดโปรไฟล์ได้', async () => {
    const a = await makeUser(app, { name: 'Alice' });
    const h = await makeUser(app, { name: 'Hidden Person' });
    await h.agent.post('/chat/requests').send({ userId: a.user.id }).expect(200);
    await prisma.user.update({ where: { id: h.user.id }, data: { discoverable: false } });
    expect((await a.agent.get('/chat/users?q=Hidden').expect(200)).body).toEqual([]);
    await a.agent.get(`/chat/users/${h.user.id}`).expect(200); // มีห้องแชทกันแล้ว
    const c = await makeUser(app, { name: 'Carol' });
    await c.agent.get(`/chat/users/${h.user.id}`).expect(404);
    await c.agent.post('/chat/requests').send({ userId: h.user.id }).expect(404);
  });

  it('CSV: ตัวเลขติดลบไม่ถูกแตะ แต่สูตรที่ขึ้นต้นด้วย + - @ ถูกกัน', async () => {
    const owner = await makeUser(app, { balance: 500 });
    const s = (await owner.agent.post('/surveys').send({
      title: 'CSV Number Test', mode: 'IN_APP', rewardMode: 'EQUAL', rewardPerResponse: 10, quota: 5, ownerContribution: 50,
      closesAt: new Date(Date.now() + 48 * 3_600_000).toISOString(), questions: [{ type: 'SHORT_TEXT', title: 'Answer', required: true }],
    }).expect(201)).body;
    for (const ans of ['-42', '@SUM(A1:A9)', '+1-1']) {
      const u = await makeUser(app);
      const form = (await u.agent.get(`/surveys/${s.id}/form`).expect(200)).body;
      await u.agent.post(`/surveys/${s.id}/responses`).send({ answers: { [form.questions[0].id]: ans } }).expect(200);
    }
    const csv = (await owner.agent.get(`/surveys/${s.id}/results.csv`).expect(200)).text;
    expect(csv).toMatch(/,-42(\r?\n|$)/);
    expect(csv).toContain(",'@SUM(A1:A9)");
    expect(csv).toContain(",'+1-1");
  });
});

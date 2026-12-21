import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { ageOtps, createTestApp, FakeMail, login, resetDb } from './helpers';

describe('รหัสผ่าน + OTP ทุกครั้ง', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: FakeMail;
  beforeAll(async () => { ({ app, prisma, mail } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());
  const agent = () => request.agent(app.getHttpServer()).set('Cookie', 'tembo_lang=th');

  it('สมัครใหม่ด้วย OTP → ต้องตั้งรหัสผ่าน → ครั้งต่อไปต้องใช้รหัสผ่าน + OTP', async () => {
    const email = 'mew@example.com';
    const { agent: a, res } = await login(app, prisma, mail, email);
    expect(res.body.me.hasPassword).toBe(false);
    expect(res.body.me).not.toHaveProperty('passwordHash');
    await a.post('/auth/password').send({ password: 'short1' }).expect(400);
    await a.post('/auth/password').send({ password: 'onlyletters' }).expect(400);
    for (const weak of ['tembo@2026', 'TEMBO@2026', 'Tembo@abcd', 'Tembo2026']) await a.post('/auth/password').send({ password: weak }).expect(400);
    expect((await a.post('/auth/password').send({ password: 'Tembo@2026' }).expect(200)).body.hasPassword).toBe(true);
    // เปลี่ยนรหัสต้องใส่รหัสเดิม
    await a.post('/auth/password').send({ password: 'NewPass#123' }).expect(400);
    await a.post('/auth/password').send({ password: 'NewPass#123', currentPassword: 'Wrong!999' }).expect(401);
    await a.post('/auth/password').send({ password: 'NewPass#123', currentPassword: 'Tembo@2026' }).expect(200);

    await ageOtps(prisma);
    const b = agent();
    // ขอ OTP โดยไม่ใส่รหัสผ่าน → ยังไม่ส่ง OTP
    expect((await b.post('/auth/otp/request').send({ email }).expect(200)).body).toEqual({ needsPassword: true, otpSent: false });
    const before = mail.lastCode(email);
    await b.post('/auth/otp/request').send({ email, password: 'Tembo@2026' }).expect(401);
    expect(mail.lastCode(email)).toBe(before);
    const r = (await b.post('/auth/otp/request').send({ email, password: 'NewPass#123' }).expect(200)).body;
    expect(r).toMatchObject({ needsPassword: true, otpSent: true });
    const code = mail.lastCode(email)!;
    // OTP ถูกแต่ไม่มี ticket จากขั้นรหัสผ่าน → ไม่ให้เข้า (และไม่เผา OTP)
    await b.post('/auth/otp/verify').send({ email, code }).expect(403);
    await b.post('/auth/otp/verify').send({ email, code, ticket: 'bad' }).expect(403);
    const ok = (await b.post('/auth/otp/verify').send({ email, code, ticket: r.ticket }).expect(200)).body;
    expect(ok.me).toMatchObject({ email, hasPassword: true });
  });

  it('ใส่รหัสผิด 5 ครั้งติด → ล็อก 15 นาที', async () => {
    const email = 'lock@example.com';
    const { agent: a } = await login(app, prisma, mail, email);
    await a.post('/auth/password').send({ password: 'Tembo@2026' }).expect(200);
    const b = agent();
    for (let i = 0; i < 5; i++) await b.post('/auth/otp/request').send({ email, password: `Wrong${i}x!x` }).expect(401);
    const locked = await b.post('/auth/otp/request').send({ email, password: 'Tembo@2026' }).expect(429);
    expect(locked.body.message).toMatch(/ลองใหม่ใน 15 นาที/);
  });

  it('ลืมรหัสผ่าน: ยืนยัน OTP แล้วรหัสเดิมถูกล้าง ต้องตั้งรหัสใหม่', async () => {
    const email = 'forgot@example.com';
    const { agent: a } = await login(app, prisma, mail, email);
    await a.post('/auth/password').send({ password: 'Tembo@2026' }).expect(200);
    await ageOtps(prisma);
    const b = agent();
    expect((await b.post('/auth/otp/request').send({ email, reset: true }).expect(200)).body).toMatchObject({ otpSent: true });
    const me = (await b.post('/auth/otp/verify').send({ email, code: mail.lastCode(email)!, reset: true }).expect(200)).body.me;
    expect(me.hasPassword).toBe(false);
    await b.post('/auth/password').send({ password: 'BrandNew!99' }).expect(200);
  });
});

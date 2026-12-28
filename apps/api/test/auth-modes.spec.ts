import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { ageOtps, createTestApp, FakeMail, login, resetDb } from './helpers';

describe('แยก เข้าสู่ระบบ / สมัครสมาชิก', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: FakeMail;
  beforeAll(async () => { ({ app, prisma, mail } = await createTestApp()); });
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());
  const agent = () => request.agent(app.getHttpServer()).set('Cookie', 'tembo_lang=th');

  it('สมัคร: อีเมลใหม่ได้ OTP + เวลาหมดอายุ/รอส่งใหม่ แล้วสร้างบัญชี · สมัครซ้ำด้วยอีเมลเดิมไม่ได้', async () => {
    const a = agent();
    const r = await a.post('/auth/otp/request').send({ email: 'new@example.com', mode: 'signup' }).expect(200);
    expect(r.body).toMatchObject({ otpSent: true, expiresInMin: 10, resendInSec: 60 });
    // ขอซ้ำทันทีโดนรอ 60 วินาที
    await a.post('/auth/otp/request').send({ email: 'new@example.com', mode: 'signup' }).expect(429);
    const code = mail.lastCode('new@example.com')!;
    const v = await a.post('/auth/otp/verify').send({ email: 'new@example.com', code, mode: 'signup' }).expect(200);
    expect(v.body.isNew).toBe(true);
    await ageOtps(prisma);
    const dup = await agent().post('/auth/otp/request').send({ email: 'new@example.com', mode: 'signup' }).expect(409);
    expect(dup.body.message).toContain('มีบัญชีอยู่แล้ว');
    expect(await prisma.user.count({ where: { email: 'new@example.com' } })).toBe(1);
  });

  it('เข้าสู่ระบบ: อีเมลที่ไม่มีบัญชี ไม่ส่ง OTP ไม่สร้างบัญชี และตอบเหมือนรหัสผ่านผิด', async () => {
    const a = agent();
    const sentBefore = mail.sent.length;
    expect((await a.post('/auth/otp/request').send({ email: 'ghost@example.com', mode: 'signin' }).expect(200)).body).toEqual({ needsPassword: true, otpSent: false });
    const wrong = await a.post('/auth/otp/request').send({ email: 'ghost@example.com', mode: 'signin', password: 'Whatever#1' }).expect(401);
    expect(wrong.body.message).toBe('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    // ลืมรหัสผ่านกับอีเมลที่ไม่มีบัญชี: ตอบเหมือนส่งแล้ว แต่ไม่ส่งจริง
    expect((await a.post('/auth/otp/request').send({ email: 'ghost@example.com', mode: 'signin', reset: true }).expect(200)).body.otpSent).toBe(true);
    expect(mail.sent.length).toBe(sentBefore);
    await a.post('/auth/otp/verify').send({ email: 'ghost@example.com', code: '123456', mode: 'signin' }).expect(400);
    expect(await prisma.user.count({ where: { email: 'ghost@example.com' } })).toBe(0);
  });

  it('เข้าสู่ระบบ: รหัสผ่านถูกก่อนจึงส่ง OTP แล้วเข้าได้ · ลืมรหัสผ่านยังใช้ได้', async () => {
    const email = 'pim@example.com';
    const { agent: first } = await login(app, prisma, mail, email);
    await first.post('/auth/password').send({ password: 'Tembo@2026' }).expect(200);
    await ageOtps(prisma);
    const a = agent();
    const before = mail.sent.length;
    expect((await a.post('/auth/otp/request').send({ email, mode: 'signin' }).expect(200)).body).toEqual({ needsPassword: true, otpSent: false });
    expect(mail.sent.length).toBe(before);
    await a.post('/auth/otp/request').send({ email, mode: 'signin', password: 'Wrong#2026' }).expect(401);
    expect(mail.sent.length).toBe(before);
    const ok = await a.post('/auth/otp/request').send({ email, mode: 'signin', password: 'Tembo@2026' }).expect(200);
    expect(ok.body.ticket).toBeTruthy();
    const v = await a.post('/auth/otp/verify').send({ email, code: mail.lastCode(email), mode: 'signin', ticket: ok.body.ticket }).expect(200);
    expect(v.body).toMatchObject({ isNew: false, me: { hasPassword: true } });
    // สมัครด้วยอีเมลนี้ไม่ได้ แม้ผ่าน OTP มา
    await ageOtps(prisma);
    await agent().post('/auth/otp/verify').send({ email, code: '000000', mode: 'signup' }).expect(409);
    // ลืมรหัสผ่าน
    const b = agent();
    await b.post('/auth/otp/request').send({ email, mode: 'signin', reset: true }).expect(200);
    const r = await b.post('/auth/otp/verify').send({ email, code: mail.lastCode(email), mode: 'signin', reset: true }).expect(200);
    expect(r.body.me.hasPassword).toBe(false);
  });

  it('ข้อกำหนดการใช้งาน: บัญชีใหม่และบัญชีเดิมต้องยอมรับฉบับปัจจุบัน', async () => {
    const { agent: a, res } = await login(app, prisma, mail, 'terms@example.com');
    expect(res.body.me.termsAccepted).toBe(false);
    await a.post('/me/terms').send({ version: '2020-01-01' }).expect(400);
    const { TERMS_VERSION } = await import('@tembo/shared');
    expect((await a.post('/me/terms').send({ version: TERMS_VERSION }).expect(200)).body.termsAccepted).toBe(true);
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'terms@example.com' } });
    expect(u.termsVersion).toBe(TERMS_VERSION);
    expect(u.termsAcceptedAt).toBeTruthy();
    // ฉบับเปลี่ยน → ต้องยอมรับใหม่
    await prisma.user.update({ where: { id: u.id }, data: { termsVersion: 'old' } });
    expect((await a.get('/me').expect(200)).body.termsAccepted).toBe(false);
  });
});

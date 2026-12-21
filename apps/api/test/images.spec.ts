import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import sharp from 'sharp';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

describe('Images (อัปโหลดรูปปก)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('ย่อเป็น ≤1600×900 WebP, ตัด EXIF, เปิดดูได้โดยไม่ล็อกอิน และใช้เป็นรูปปกได้', async () => {
    const u = await makeUser(app);
    // รูป 3000×2000 พร้อม EXIF (เช่น GPS/ชื่อกล้อง)
    const jpg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#7c3aed' } })
      .jpeg().withExif({ IFD0: { Make: 'SecretCam', Artist: 'Someone' } }).toBuffer();
    expect((await sharp(jpg).metadata()).exif).toBeDefined();
    const up = (await u.agent.post('/images').set('Content-Type', 'image/jpeg').send(jpg).expect(201)).body;
    expect(up).toMatchObject({ url: `/api/images/${up.id}`, width: 1350, height: 900 });

    const res = await request(app.getHttpServer()).get(`/images/${up.id}`).buffer(true).parse((r, cb) => { const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toMatch(/immutable/);
    const meta = await sharp(res.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 1350, height: 900 });
    expect(meta.exif).toBeUndefined();

    // ใช้เป็นรูปปกติวเตอร์ได้ (ลิงก์ภายใน) · ลิงก์ http ธรรมดาไม่ได้
    const post = { subject: 'PROGRAMMING', topic: 'Algorithms & Data Structures', description: 'ติวโจทย์ algorithm ให้เข้าใจเป็นภาพ พร้อมแบบฝึกหัด', experience: 'TA 2 ปี', pricePerHour: 100, mode: 'ONLINE', durations: [60], availability: [{ day: 1, start: '08:00', end: '20:00' }] };
    const tp = (await u.agent.post('/tutors').send({ ...post, coverUrl: up.url }).expect(201)).body;
    expect(tp.coverUrl).toBe(up.url);
    await u.agent.post('/tutors').send({ ...post, coverUrl: '/api/images/../../etc' }).expect(400);
  });

  it('ไม่ใช่รูป / ไม่ได้ล็อกอิน = ปฏิเสธ', async () => {
    const u = await makeUser(app);
    await request(app.getHttpServer()).post('/images').set('Content-Type', 'image/png').send(Buffer.from('x')).expect(401);
    await u.agent.post('/images').set('Content-Type', 'image/png').send(Buffer.from('<svg onload=alert(1)>')).expect(400);
    await request(app.getHttpServer()).get('/images/cnotfound00000000000000000').expect(404);
  });
});

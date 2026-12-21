import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, makeUser, resetDb } from './helpers';

describe('ค้นหาคน (Society)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => ({ app, prisma } = await createTestApp()));
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('หาเจอจากชื่อ ทักษะ (บางส่วน) ความสนใจ และอีเมลเต็ม แม้ยังไม่ได้เลือกความสนใจ · ไม่เห็นคนที่ซ่อนโปรไฟล์', async () => {
    const me = await makeUser(app, { name: 'Me' });
    const nok = await makeUser(app, { name: 'Nokpanita Srisuk', cmu: false });
    await prisma.user.update({ where: { id: nok.user.id }, data: { interests: [], skills: ['Figma', 'Python'] } });
    const music = await makeUser(app, { name: 'Ploy' });
    await prisma.user.update({ where: { id: music.user.id }, data: { interests: ['ดนตรี'] } });
    const hidden = await makeUser(app, { name: 'Nokky Hidden' });
    await prisma.user.update({ where: { id: hidden.user.id }, data: { discoverable: false } });
    // คนจำนวนมากที่ใช้งานล่าสุดกว่า ไม่ทำให้หาไม่เจอ
    for (let i = 0; i < 5; i++) await makeUser(app, { name: `Someone ${i}` });

    const names = async (q: string) => (await me.agent.get(`/society/people?q=${encodeURIComponent(q)}`).expect(200)).body.map((x: { name: string }) => x.name);
    expect(await names('nokpa')).toEqual(['Nokpanita Srisuk']);
    expect(await names('nok')).toEqual(['Nokpanita Srisuk']); // คนที่ซ่อนโปรไฟล์ไม่ขึ้น
    expect(await names('pyth')).toEqual(['Nokpanita Srisuk']);
    expect(await names('Music')).toContain('Ploy');
    expect(await names(nok.user.email.toUpperCase())).toEqual(['Nokpanita Srisuk']);
    expect(await names('100%_x')).toEqual([]);
    // แชทใหม่: ค้นด้วยอีเมลเต็มได้
    expect((await me.agent.get(`/chat/users?q=${encodeURIComponent(nok.user.email)}`).expect(200)).body.map((x: { name: string }) => x.name)).toEqual(['Nokpanita Srisuk']);
  });
});

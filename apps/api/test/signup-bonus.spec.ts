import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, FakeMail, login, resetDb } from './helpers';

describe('โบนัสสมัคร (ย้อนหลัง)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mail: FakeMail;
  beforeAll(async () => ({ app, prisma, mail } = await createTestApp()));
  beforeEach(async () => resetDb(prisma));
  afterAll(async () => app.close());

  it('บัญชีที่ยังไม่มีโบนัสสมัคร (สมัครช่วงที่ย้ายโบนัส) ได้ย้อนหลังตอนล็อกอิน ครั้งเดียว', async () => {
    await login(app, prisma, mail, 'late@gmail.com');
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'late@gmail.com' }, include: { wallet: true } });
    // จำลองบัญชีที่ยังไม่ได้โบนัส
    await prisma.ledgerEntry.deleteMany({ where: { tx: { idempotencyKey: `signup:${u.id}` } } });
    await prisma.ledgerTx.deleteMany({ where: { idempotencyKey: `signup:${u.id}` } });
    await prisma.wallet.update({ where: { id: u.wallet!.id }, data: { balance: 0 } });
    expect((await login(app, prisma, mail, 'late@gmail.com')).res.body.me.balance).toBe(100);
    expect(await prisma.ledgerTx.count({ where: { idempotencyKey: `signup:${u.id}` } })).toBe(1);
  });
});

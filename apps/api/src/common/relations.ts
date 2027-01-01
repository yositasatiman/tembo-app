import type { PrismaService } from '../prisma/prisma.service';

const pair = (x: string, y: string) => (x < y ? { aId: x, bId: y } : { aId: y, bId: x });

/**
 * ทั้งสองคนรู้จักกันในระบบแล้วหรือยัง: เป็นเพื่อน/มีคำขอเป็นเพื่อนค้างอยู่ · มีห้องแชท (ที่ไม่ถูกปฏิเสธ) · หรือเคยจองติวกัน
 * ใช้ตัดสินว่า (1) เห็นโปรไฟล์ของคนที่ซ่อนโปรไฟล์ได้ไหม (2) ผู้ใช้ที่ยังไม่ยืนยัน มช. ทักแชทได้ไหม
 */
export async function related(prisma: PrismaService, me: string, other: string): Promise<boolean> {
  const key = pair(me, other);
  const [friend, conv, booking] = await Promise.all([
    prisma.friendship.findFirst({ where: { ...key, status: { in: ['ACCEPTED', 'PENDING'] } }, select: { id: true } }),
    prisma.conversation.findFirst({ where: { ...key, status: { in: ['ACCEPTED', 'PENDING'] } }, select: { id: true } }),
    prisma.tutorBooking.findFirst({ where: { OR: [{ tutorId: me, learnerId: other }, { tutorId: other, learnerId: me }] }, select: { id: true } }),
  ]);
  return !!(friend || conv || booking);
}

/** เคยจองติวกัน (ติวเตอร์ ↔ ผู้เรียน) */
export async function sharesBooking(prisma: PrismaService, me: string, other: string): Promise<boolean> {
  return !!(await prisma.tutorBooking.findFirst({ where: { OR: [{ tutorId: me, learnerId: other }, { tutorId: other, learnerId: me }] }, select: { id: true } }));
}

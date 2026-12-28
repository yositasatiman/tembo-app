import { Controller, Get, Injectable, UseGuards } from '@nestjs/common';
import { bi, fmtDMYTime, ReminderItem, RemindersResponse } from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';

const BKK = 7 * 3_600_000;
const dayKey = (d: Date) => new Date(d.getTime() + BKK).toISOString().slice(0, 10);
const hhmm = (d: Date) => new Date(d.getTime() + BKK).toISOString().slice(11, 16);
const HORIZON_DAYS = 30;

/** "กำลังจัดอยู่" / "วันนี้ · 18:00" / "พรุ่งนี้ · 09:00" / "อีก 3 วัน · 31/12/2569 18:00" */
function when(start: Date, end: Date | null, now: Date) {
  if (start <= now && (!end || end > now)) return bi('Happening now', 'กำลังจัดอยู่');
  const days = Math.round((Date.parse(dayKey(start)) - Date.parse(dayKey(now))) / 86_400_000);
  if (days === 0) return bi(`Today · ${hhmm(start)}`, `วันนี้ · ${hhmm(start)} น.`);
  if (days === 1) return bi(`Tomorrow · ${hhmm(start)}`, `พรุ่งนี้ · ${hhmm(start)} น.`);
  return bi(`In ${days} days · ${fmtDMYTime(start)}`, `อีก ${days} วัน · ${fmtDMYTime(start)}`);
}

/**
 * Reminder ส่วนตัว: กิจกรรมที่ลงทะเบียน/รอคิว · กิจกรรมที่ตัวเองจัด · คาบติว (ทั้งผู้เรียนและติวเตอร์)
 * · ข้อความสำคัญจากติวเตอร์ที่ยังไม่อ่าน (7 วัน) — เรียงตามความใกล้ถึง ไม่รวมแบบสอบถาม
 */
@Injectable()
export class RemindersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, now = new Date()): Promise<RemindersResponse> {
    const until = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
    const upcoming = { status: 'PUBLISHED' as const, endsAt: { gt: now }, startsAt: { lt: until } };
    const [regs, hosting, lessons, notes] = await Promise.all([
      this.prisma.eventRegistration.findMany({
        where: { userId, status: { in: ['REGISTERED', 'WAITLISTED', 'PENDING'] }, checkedInAt: null, event: upcoming },
        include: { event: { select: { id: true, title: true, location: true, startsAt: true, endsAt: true } } }, take: 20,
      }),
      this.prisma.event.findMany({
        where: { organizerId: userId, ...upcoming }, take: 10,
        select: { id: true, title: true, location: true, startsAt: true, endsAt: true, registrations: { where: { status: { in: ['REGISTERED', 'PENDING'] } }, select: { status: true } } },
      }),
      this.prisma.tutorBooking.findMany({
        where: { OR: [{ learnerId: userId }, { tutorId: userId }], status: 'CONFIRMED', endsAt: { gt: now }, startsAt: { lt: until } },
        include: { post: { select: { topic: true } }, tutor: { select: { displayName: true } }, learner: { select: { displayName: true } } }, take: 20,
      }),
      this.prisma.notification.findMany({
        where: { userId, readAt: null, type: { in: ['TUTOR_BOOKED', 'TUTOR_CANCELLED', 'TUTOR_REMINDER'] }, createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) } },
        orderBy: { createdAt: 'desc' }, take: 3,
      }),
    ]);

    const soon = (d: Date) => d.getTime() - now.getTime() < 86_400_000;
    const items: ReminderItem[] = [];
    for (const r of regs) {
      const e = r.event;
      const w = r.status !== 'REGISTERED';
      items.push({
        id: `e-${e.id}`, kind: w ? 'WAITLIST' : 'EVENT', title: e.title, at: e.startsAt.toISOString(),
        detail: r.status === 'PENDING' ? bi('Waiting for the organizer to approve', 'รอผู้จัดอนุมัติ') : w ? bi('On the waitlist', 'อยู่ในรายชื่อสำรอง') : e.location,
        when: when(e.startsAt, e.endsAt, now), urgent: !w && soon(e.startsAt), link: `/events/${e.id}`,
      });
    }
    const pending = (e: { registrations: { status: string }[] }) => e.registrations.filter((r) => r.status === 'PENDING').length;
    const approved = (e: { registrations: { status: string }[] }) => e.registrations.filter((r) => r.status === 'REGISTERED').length;
    for (const e of hosting) {
      items.push({
        id: `h-${e.id}`, kind: 'HOSTING', title: e.title, at: e.startsAt.toISOString(),
        detail: pending(e) ? bi(`You’re hosting · ${approved(e)} registered · ${pending(e)} waiting for approval`, `คุณเป็นผู้จัด · ลงทะเบียน ${approved(e)} คน · รออนุมัติ ${pending(e)} คน`)
          : bi(`You’re hosting · ${approved(e)} registered`, `คุณเป็นผู้จัด · ลงทะเบียน ${approved(e)} คน`),
        when: when(e.startsAt, e.endsAt, now), urgent: soon(e.startsAt) || pending(e) > 0, link: pending(e) ? `/events/${e.id}/manage#registrations` : `/events/${e.id}/manage`,
      });
    }
    for (const b of lessons) {
      const asTutor = b.tutorId === userId;
      const other = (asTutor ? b.learner.displayName : b.tutor.displayName) ?? '';
      items.push({
        id: `b-${b.id}`, kind: 'LESSON', title: b.post.topic, at: b.startsAt.toISOString(),
        detail: (asTutor ? bi(`Teaching ${other}`, `สอน ${other}`) : bi(`With tutor ${other}`, `เรียนกับติวเตอร์ ${other}`)),
        when: when(b.startsAt, b.endsAt, now), urgent: soon(b.startsAt), link: `/bookings/${b.id}`,
      });
    }
    items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    // ข้อความสำคัญจากติวเตอร์ (ยังไม่อ่าน) ขึ้นก่อน
    const noteItems: ReminderItem[] = notes.map((n) => ({
      id: `n-${n.id}`, kind: 'TUTOR_NOTE', title: n.title, detail: n.body, at: n.createdAt.toISOString(),
      when: bi(fmtDMYTime(n.createdAt), fmtDMYTime(n.createdAt)), urgent: n.type === 'TUTOR_CANCELLED', link: n.link ?? '/bookings',
    }));
    return { items: [...noteItems, ...items].slice(0, 8) };
  }
}

@Controller('reminders')
@UseGuards(AuthGuard)
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}
  @Get() list(@CurrentUser() u: AuthUser) { return this.reminders.list(u.id); }
}

import { Controller, Get, Injectable, UseGuards } from '@nestjs/common';
import { bi, fmtDMYTime, pick, TodoItem, TodoResponse } from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';
import { QuestsService } from '../quests/quests';

const BKK = 7 * 3_600_000;
const dayKey = (d: Date) => new Date(d.getTime() + BKK).toISOString().slice(0, 10);
const hhmm = (d: Date) => new Date(d.getTime() + BKK).toISOString().slice(11, 16);
/** "วันนี้ 18:00" / "พรุ่งนี้ 09:00" / วันที่ */
function when(d: Date, now: Date) {
  const diff = (Date.parse(dayKey(d)) - Date.parse(dayKey(now))) / 86_400_000;
  if (diff === 0) return bi(`Today · ${hhmm(d)}`, `วันนี้ · ${hhmm(d)} น.`);
  if (diff === 1) return bi(`Tomorrow · ${hhmm(d)}`, `พรุ่งนี้ · ${hhmm(d)} น.`);
  return bi(fmtDMYTime(d), fmtDMYTime(d));
}

/**
 * To-do ของผู้ใช้ (หน้า All / Feed): สิ่งที่ค้างอยู่จากข้อมูลจริงในระบบ
 * แบบสอบถามที่เริ่มทำแต่ยังไม่ส่ง · กิจกรรมที่ลงทะเบียนและใกล้ถึง · คาบติวที่ใกล้ถึง/รอยืนยันผล · คำขอแชท · ภารกิจที่รับรางวัลได้ · ยืนยันอีเมล มช.
 */
@Injectable()
export class TodoService {
  constructor(private readonly prisma: PrismaService, private readonly quests: QuestsService) {}

  async list(userId: string, now = new Date()): Promise<TodoResponse> {
    const soon = new Date(now.getTime() + 2 * 86_400_000);
    const [user, starts, regs, bookings, toReport, requests, quest] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { cmuVerifiedAt: true } }),
      this.prisma.surveyStart.findMany({
        where: { userId, submittedAt: null, survey: { status: 'OPEN', closesAt: { gt: now }, responses: { none: { userId } } } },
        include: { survey: { select: { id: true, title: true, closesAt: true } } }, orderBy: { startedAt: 'desc' }, take: 3,
      }),
      this.prisma.eventRegistration.findMany({
        where: { userId, status: 'REGISTERED', checkedInAt: null, event: { status: 'PUBLISHED', endsAt: { gt: now }, startsAt: { lt: soon } } },
        include: { event: { select: { id: true, title: true, startsAt: true } } }, orderBy: { event: { startsAt: 'asc' } }, take: 3,
      }),
      this.prisma.tutorBooking.findMany({
        where: { OR: [{ learnerId: userId }, { tutorId: userId }], status: 'CONFIRMED', startsAt: { gt: now, lt: soon } },
        include: { post: { select: { topic: true } } }, orderBy: { startsAt: 'asc' }, take: 2,
      }),
      this.prisma.tutorBooking.findMany({
        where: { status: 'CONFIRMED', endsAt: { lt: now }, OR: [{ learnerId: userId, learnerReport: null }, { tutorId: userId, tutorReport: null }] },
        include: { post: { select: { topic: true } } }, take: 2,
      }),
      this.prisma.conversation.count({ where: { status: 'PENDING', requestedById: { not: userId }, OR: [{ aId: userId }, { bId: userId }] } }),
      this.quests.overview(userId, now),
    ]);
    const items: TodoItem[] = [];
    for (const s of starts) {
      const today = dayKey(s.survey.closesAt) === dayKey(now);
      items.push({ id: `s-${s.surveyId}`, title: bi(`Finish "${s.survey.title}" survey`, `ทำแบบสอบถาม "${s.survey.title}" ให้เสร็จ`), link: `/surveys/${s.surveyId}`, badge: today ? bi('Due today', 'ปิดวันนี้') : bi(`Closes ${fmtDMYTime(s.survey.closesAt)}`, `ปิด ${fmtDMYTime(s.survey.closesAt)}`), tone: today ? 'danger' : 'warning', done: false });
    }
    for (const r of regs) items.push({ id: `e-${r.eventId}`, title: bi(`Check in: ${r.event.title}`, `เช็กอิน: ${r.event.title}`), link: `/events/${r.eventId}`, badge: when(r.event.startsAt, now), tone: 'warning', done: false });
    for (const b of bookings) items.push({ id: `b-${b.id}`, title: bi(`Lesson: ${b.post.topic}`, `คาบติว: ${b.post.topic}`), link: `/bookings/${b.id}`, badge: when(b.startsAt, now), tone: 'warning', done: false });
    for (const b of toReport) items.push({ id: `r-${b.id}`, title: bi(`Confirm your lesson: ${b.post.topic}`, `ยืนยันผลคาบติว: ${b.post.topic}`), link: `/bookings/${b.id}`, badge: bi('Waiting for you', 'รอคุณยืนยัน'), tone: 'danger', done: false });
    if (requests) items.push({ id: 'chat-req', title: bi(`${requests} chat request${requests > 1 ? 's' : ''} waiting`, `มีคำขอแชท ${requests} รายการ`), link: '/chat', badge: null, tone: 'info', done: false });
    if (!user.cmuVerifiedAt) items.push({ id: 'verify', title: bi('Verify your @cmu.ac.th email', 'ยืนยันอีเมล @cmu.ac.th'), link: '/me', badge: bi('Blue badge + CMU rewards', 'ติ๊กฟ้า + ของรางวัล มช.'), tone: 'info', done: false });
    for (const q of quest.quests.filter((x) => x.status === 'READY').slice(0, 2)) {
      items.push({ id: `q-${q.id}`, title: bi(`Claim quest: ${pick(q.title, 'en')}`, `รับรางวัลภารกิจ: ${pick(q.title, 'th')}`), link: '/quests', badge: bi(`+${q.reward} Coin`, `+${q.reward} เหรียญ`), tone: 'success', done: false });
    }
    // เช็กอินรายวัน (เข้าแอปวันนี้) — แสดงเป็นรายการที่ทำแล้ว
    const daily = quest.quests.find((x) => x.id === 'd-visit');
    if (daily?.status === 'CLAIMED') items.push({ id: 'daily', title: bi('Daily check-in', 'เช็กอินรายวัน'), link: '/quests', badge: bi(`Done · +${daily.reward} Coin`, `เสร็จแล้ว · +${daily.reward} เหรียญ`), tone: 'success', done: true });
    return { items: items.slice(0, 6), pending: items.filter((i) => !i.done).length };
  }
}

@Controller('todo')
@UseGuards(AuthGuard)
export class TodoController {
  constructor(private readonly todo: TodoService) {}
  @Get() list(@CurrentUser() u: AuthUser) { return this.todo.list(u.id); }
}

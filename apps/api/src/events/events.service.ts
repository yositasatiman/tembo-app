import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger,
  NotFoundException, OnModuleDestroy, OnModuleInit,
} from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Prisma, SYSTEM_WALLETS } from '@tembo/db';
import {
  CheckInCodeResponse, CheckInResponse, CreateEventInput, EVENT_RULES, EventAttendee, EventDetail,
  EventFilter, EventSummary, quoteEvent, UpdateEventInput,
} from '@tembo/shared';
import { bi, FACULTY_EN, fmtDMYTime, pick } from '@tembo/shared';
import type { AuthUser } from '../common/auth';
import { config } from '../config';
import { LedgerService, Tx } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications';
import { PrismaService } from '../prisma/prisma.service';
import { PolicyService } from '../policy/policy';

const MIN = 60_000;
/** ตัวอักษรของรหัสเช็กอิน — ไม่มี 0/O/1/I เพื่อกันอ่านผิด */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const eventInclude = (viewerId: string) => ({
  escrowWallet: { select: { balance: true } },
  registrations: { where: { userId: viewerId }, select: { status: true, checkedInAt: true, reward: true, createdAt: true } },
  saves: { where: { userId: viewerId }, select: { userId: true } },
}) satisfies Prisma.EventInclude;
type Viewer = { faculty: string | null; studyYear: number | null };
/** ผู้ใช้อยู่ในกลุ่มที่กิจกรรมเปิดรับหรือไม่ (ว่าง = ทุกคน) */
const eligible = (e: { eligibleFaculties: string[]; eligibleYears: number[] }, u: Viewer) =>
  (!e.eligibleFaculties.length || (!!u.faculty && e.eligibleFaculties.includes(u.faculty)))
  && (!e.eligibleYears.length || (!!u.studyYear && e.eligibleYears.includes(u.studyYear)));
/** หมดเวลารับสมัคร: เลยวันปิดรับ หรือกิจกรรมเริ่มแล้ว */
const registrationClosed = (e: { registrationClosesAt: Date | null; startsAt: Date }, now = new Date()) =>
  (!!e.registrationClosesAt && e.registrationClosesAt <= now) || e.startsAt <= now;
type EventRow = Prisma.EventGetPayload<{ include: ReturnType<typeof eventInclude> }>;

const checkInWindow = (e: { startsAt: Date; endsAt: Date }) => ({
  opensAt: new Date(e.startsAt.getTime() - EVENT_RULES.CHECKIN_OPENS_BEFORE_MIN * MIN),
  closesAt: new Date(e.endsAt.getTime() + EVENT_RULES.CHECKIN_CLOSES_AFTER_MIN * MIN),
});

const initials = (name: string | null) => (name ?? '?').trim().split(/\s+/).map((w) => [...w][0] ?? '').slice(0, 2).join('').toUpperCase() || '?';

/**
 * Event ในมหาวิทยาลัย (docs/coin-rules.md หัวข้อ Event)
 * - สร้าง → ล็อกค่าโพสต์ + Coin รางวัลไว้ใน Escrow → รอแอดมินอนุมัติ
 * - อนุมัติ → ค่าโพสต์เข้า SYSTEM_BURN / ไม่อนุมัติ → คืนทั้งหมด
 * - ลงทะเบียนในแอป (เต็มแล้วเข้าคิวรอ) และถ้ามีลิงก์ฟอร์มของผู้จัด ผู้ใช้กรอกต่อเอง
 * - เช็กอินด้วยรหัสที่เปลี่ยนทุกนาที (ผู้จัดเปิด QR ที่หน้างาน) → รับ Coin รางวัลจาก Escrow
 * - จบงาน/ยกเลิก → คืน Coin รางวัลที่เหลือให้ผู้จัด
 */
@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(EventsService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly notifications: NotificationsService, private readonly policy: PolicyService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.sweep().catch((e) => this.log.error('event sweep failed', e));
    }, 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  // ───────────── สร้าง ─────────────

  /** กิจกรรมประเภท University / Faculty ต้องมีสิทธิ์โพสต์ทางการที่แอดมินมอบให้ */
  private async assertCategory(userId: string, category: string) {
    if (category !== 'UNIVERSITY' && category !== 'FACULTY') return;
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, canPostUniversity: true, canPostFaculty: true } });
    const ok = u?.role === 'ADMIN' || (category === 'UNIVERSITY' ? u?.canPostUniversity : u?.canPostFaculty);
    if (!ok) {
      throw new ForbiddenException(category === 'UNIVERSITY'
        ? bi('Only approved university accounts can post University events. Choose Club, or ask an admin for access.', 'กิจกรรมระดับมหาวิทยาลัยโพสต์ได้เฉพาะบัญชีที่ได้รับอนุญาต เลือกประเภทชมรม หรือขอสิทธิ์จากแอดมิน')
        : bi('Only approved faculty accounts can post Faculty events. Choose Club, or ask an admin for access.', 'กิจกรรมระดับคณะโพสต์ได้เฉพาะบัญชีที่ได้รับอนุญาต เลือกประเภทชมรม หรือขอสิทธิ์จากแอดมิน'));
    }
  }

  async create(userId: string, input: CreateEventInput): Promise<EventDetail> {
    await this.assertCategory(userId, input.category);
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${`post-create:${userId}`}))`;
      const postFee = await this.policy.assertCanPost(tx, userId, 'event', input.rewardPerCheckIn);
      const q = quoteEvent({ ...input, postFee });
      const support = Math.min(input.supportAmount ?? 0, q.rewardPool);
      if (support > 0) {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('support-budget'))`;
        await this.policy.checkSupportRequest(tx, userId, support, input.rewardSlots, q.rewardPool);
      }
      const escrow = await tx.wallet.create({ data: { kind: 'ESCROW' } });
      const event = await tx.event.create({
        data: {
          organizerId: userId,
          title: input.title,
          description: input.description,
          hostName: input.hostName,
          category: input.category,
          tags: [...new Set(input.tags)],
          coverUrl: input.coverUrl || null,
          location: input.location,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          capacity: input.capacity,
          registrationUrl: input.registrationUrl || null,
          registrationClosesAt: input.registrationClosesAt,
          eligibleFaculties: [...new Set(input.eligibleFaculties)],
          eligibleYears: [...new Set(input.eligibleYears)].sort(),
          rewardPerCheckIn: input.rewardPerCheckIn,
          rewardSlots: input.rewardPerCheckIn > 0 ? input.rewardSlots : 0,
          postFee: q.postFee,
          status: 'PENDING_REVIEW',
          subsidyStatus: support > 0 ? 'PENDING' : 'NONE',
          subsidyAmount: support,
          supportReason: support > 0 ? input.supportReason || null : null,
          escrowWalletId: escrow.id,
          checkInSecret: randomBytes(32).toString('hex'),
        },
      });
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      const own = q.total - support;
      if (own > 0) await this.ledger.post(tx, {
        type: 'ESCROW_FUND', idempotencyKey: `event:${event.id}:fund`,
        memo: bi(`Posting fee${q.rewardPool ? ' + reward Coin' : ''} for event "${event.title}" (held until admin review)`, `ค่าโพสต์${q.rewardPool ? ' + เหรียญรางวัล' : ''} กิจกรรม "${event.title}" (พักไว้รอแอดมินตรวจ)`),
        entries: [{ walletId: wallet.id, delta: -own }, { walletId: escrow.id, delta: own }],
      });
      return event.id;
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  // ───────────── ล็อก ─────────────

  private async lock(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Event" WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    return tx.event.findUniqueOrThrow({ where: { id }, include: { escrowWallet: { select: { balance: true } } } });
  }

  /** คืน Coin ทั้งหมดที่เหลือใน Escrow ให้ผู้จัด (ต้องล็อกแถว Event แล้ว) */
  private async refundEscrow(tx: Tx, e: { id: string; title: string; organizerId: string; escrowWalletId: string }, reason: string) {
    const escrow = await tx.wallet.findUniqueOrThrow({ where: { id: e.escrowWalletId } });
    if (escrow.balance <= 0) return 0;
    const ev = await tx.event.findUniqueOrThrow({ where: { id: e.id }, select: { subsidyStatus: true, subsidyAmount: true, rewardPerCheckIn: true, rewardSlots: true, postFee: true, status: true } });
    // เงินสนับสนุนจากแอดมินที่ยังไม่ได้แจก → คืนระบบตามสัดส่วนของยอดรางวัล (ส่วนที่เหลือคืนผู้จัด)
    let toSystem = 0;
    if (ev.subsidyStatus === 'APPROVED' && ev.subsidyAmount > 0) {
      const pool = ev.rewardPerCheckIn * ev.rewardSlots;
      const rewardLeft = escrow.balance - (ev.status === 'PENDING_REVIEW' ? ev.postFee : 0);
      toSystem = pool > 0 ? Math.min(rewardLeft, Math.floor((rewardLeft * ev.subsidyAmount) / pool)) : 0;
    }
    const toOwner = escrow.balance - toSystem;
    const owner = await tx.wallet.findUniqueOrThrow({ where: { userId: e.organizerId } });
    const entries = [{ walletId: e.escrowWalletId, delta: -escrow.balance }];
    if (toOwner > 0) entries.push({ walletId: owner.id, delta: toOwner });
    if (toSystem > 0) entries.push({ walletId: SYSTEM_WALLETS.MINT, delta: toSystem });
    await this.ledger.post(tx, {
      type: 'ESCROW_REFUND', idempotencyKey: `event:${e.id}:refund`, memo: bi(`Coin refund from event "${e.title}" (${pick(reason, 'en')})`, `คืนเหรียญจากกิจกรรม "${e.title}" (${pick(reason, 'th')})`),
      entries,
    });
    return toOwner;
  }

  /** แอดมินตัดสินคำขอสนับสนุนของกิจกรรม — ไม่อนุมัติ = ลดจำนวนคนที่ได้รางวัลลงตามเหรียญที่ผู้จัดลงไว้ */
  async reviewSupport(adminId: string, id: string, approve: boolean, note?: string, amount?: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('support-budget'))`;
      const e = await this.lock(tx, id);
      if (e.subsidyStatus !== 'PENDING') throw new ConflictException(bi('This event is not waiting for a support decision', 'กิจกรรมนี้ไม่ได้รอพิจารณาเงินสนับสนุน'));
      const give = approve ? Math.min(amount ?? e.subsidyAmount, e.subsidyAmount) : 0;
      if (approve && give <= 0) throw new BadRequestException(bi('Enter an amount greater than 0', 'ระบุจำนวนมากกว่า 0'));
      if (approve) {
        await this.policy.checkApprove(tx, give);
        await this.ledger.post(tx, {
          type: 'SUBSIDY', idempotencyKey: `event:${id}:subsidy`, memo: bi(`TEMBO support for event "${e.title}"`, `เงินสนับสนุนจาก TEMBO กิจกรรม "${e.title}"`),
          entries: [{ walletId: SYSTEM_WALLETS.MINT, delta: -give }, { walletId: e.escrowWalletId, delta: give }],
        });
      }
      // ยอดที่ขาด (ไม่อนุมัติ/อนุมัติบางส่วน) → ลดจำนวนคนที่ได้รางวัล
      const short = e.subsidyAmount - give;
      const slots = short > 0 && e.rewardPerCheckIn > 0 ? Math.max(0, e.rewardSlots - Math.ceil(short / e.rewardPerCheckIn)) : e.rewardSlots;
      await tx.event.update({ where: { id }, data: { subsidyStatus: approve ? 'APPROVED' : 'REJECTED', subsidyAmount: give, subsidyNote: note || null, rewardSlots: slots } });
      await this.notifications.notify(tx, [e.organizerId], approve
        ? { type: 'SUBSIDY_APPROVED', title: bi('Support approved', 'ได้รับเงินสนับสนุน'), body: bi(`TEMBO added ${give} Coin to the rewards of "${e.title}"`, `TEMBO สนับสนุน ${give} เหรียญเป็นรางวัลของ "${e.title}"`), link: `/events/${id}` }
        : { type: 'SUBSIDY_REJECTED', title: bi('Support not approved', 'ไม่ได้รับเงินสนับสนุน'), body: bi(`"${e.title}"${note ? ` — ${note}` : ''} · rewards now cover ${slots} people`, `"${e.title}"${note ? ` — ${note}` : ''} · รางวัลครอบคลุม ${slots} คน`), link: `/events/${id}` });
      this.log.log(`event support ${approve ? `approved ${give}` : 'rejected'} event=${id} by admin=${adminId}`);
    });
  }

  // ───────────── แอดมิน ─────────────

  async pendingReview() {
    const rows = await this.prisma.event.findMany({
      where: { status: 'PENDING_REVIEW' },
      orderBy: { createdAt: 'asc' },
      include: { organizer: { select: { displayName: true, email: true, cmuEmail: true, faculty: true } } },
    });
    return rows.map((e) => ({
      id: e.id, title: e.title, description: e.description, hostName: e.hostName, category: e.category, location: e.location,
      startsAt: e.startsAt, endsAt: e.endsAt, capacity: e.capacity, registrationUrl: e.registrationUrl, coverUrl: e.coverUrl,
      rewardPerCheckIn: e.rewardPerCheckIn, rewardSlots: e.rewardSlots, createdAt: e.createdAt, organizer: e.organizer,
    }));
  }

  async review(adminId: string, id: string, approve: boolean, note?: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.status !== 'PENDING_REVIEW') throw new ConflictException(bi('This event is not waiting for review', 'กิจกรรมนี้ไม่ได้รอการตรวจ'));
      if (approve) {
        if (e.endsAt <= new Date()) throw new BadRequestException(bi('This event has already ended and cannot be approved', 'กิจกรรมนี้จบไปแล้ว อนุมัติไม่ได้'));
        if (e.postFee > 0) await this.ledger.post(tx, {
          type: 'POST_FEE', idempotencyKey: `event:${id}:fee`, memo: bi(`Posting fee for event "${e.title}"`, `ค่าโพสต์กิจกรรม "${e.title}"`),
          entries: [{ walletId: e.escrowWalletId, delta: -e.postFee }, { walletId: SYSTEM_WALLETS.BURN, delta: e.postFee }],
        });
      } else {
        await this.refundEscrow(tx, e, bi('not approved by admin', 'แอดมินไม่อนุมัติ'));
      }
      await tx.event.update({
        where: { id },
        data: { status: approve ? 'PUBLISHED' : 'REJECTED', reviewNote: note || null, reviewedAt: new Date() },
      });
      await this.notifications.notify(tx, [e.organizerId], approve
        ? { type: 'EVENT_APPROVED', title: bi('Your event was approved', 'กิจกรรมผ่านการตรวจแล้ว'), body: bi(`"${e.title}" is now in the feed`, `"${e.title}" ขึ้นฟีดแล้ว`), link: `/events/${id}` }
        : { type: 'EVENT_REJECTED', title: bi('Your event was not approved', 'กิจกรรมไม่ผ่านการตรวจ'), body: bi(`"${e.title}"${note ? ` — ${note}` : ''} · all Coin refunded`, `"${e.title}"${note ? ` — ${note}` : ''} · คืนเหรียญทั้งหมดแล้ว`), link: `/events/${id}` });
      this.log.log(`event ${approve ? 'approved' : 'rejected'} event=${id} by admin=${adminId}`);
    });
  }

  // ───────────── ผู้จัดยกเลิก / จบงาน ─────────────

  async cancelByOrganizer(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can cancel this event', 'เฉพาะผู้จัดที่ยกเลิกกิจกรรมได้'));
      if (e.status !== 'PENDING_REVIEW' && e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event can no longer be cancelled', 'กิจกรรมนี้ยกเลิกไม่ได้แล้ว'));
      // ยกเลิกก่อนแอดมินตรวจ = ค่าโพสต์ยังอยู่ใน Escrow → คืนทั้งหมด / หลังอนุมัติ ค่าโพสต์ไม่คืน
      await this.refundEscrow(tx, e, bi('cancelled by organizer', 'ผู้จัดยกเลิก'));
      await tx.event.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      const regs = await tx.eventRegistration.findMany({ where: { eventId: id, status: { not: 'CANCELLED' } }, select: { userId: true } });
      await this.notifications.notify(tx, regs.map((r) => r.userId),
        { type: 'EVENT_CANCELLED', title: bi('Event cancelled', 'กิจกรรมถูกยกเลิก'), body: bi(`The organizer cancelled "${e.title}"`, `ผู้จัดยกเลิก "${e.title}" แล้ว`), link: `/events/${id}` });
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  /**
   * เรียกทุก 1 นาที:
   * - Event ที่พ้นช่วงเช็กอินแล้ว → ENDED + คืน Coin รางวัลที่เหลือ
   * - Event ที่ถึงเวลาเริ่มแต่แอดมินยังไม่ตรวจ → REJECTED + คืนทั้งหมด
   */
  async sweep(now = new Date()) {
    await this.remind(now);
    const closeBefore = new Date(now.getTime() - EVENT_RULES.CHECKIN_CLOSES_AFTER_MIN * MIN);
    const due = await this.prisma.event.findMany({
      where: { OR: [{ status: 'PUBLISHED', endsAt: { lte: closeBefore } }, { status: 'PENDING_REVIEW', startsAt: { lte: now } }] },
      select: { id: true }, take: 100,
    });
    for (const { id } of due) {
      await this.prisma.$transaction(async (tx) => {
        const e = await this.lock(tx, id);
        if (e.status === 'PUBLISHED' && e.endsAt <= closeBefore) {
          await this.refundEscrow(tx, e, bi('event ended', 'จบงาน'));
          await tx.event.update({ where: { id }, data: { status: 'ENDED', endedAt: now } });
        } else if (e.status === 'PENDING_REVIEW' && e.startsAt <= now) {
          await this.refundEscrow(tx, e, bi('started before admin review', 'ถึงเวลาเริ่มก่อนแอดมินตรวจ'));
          await tx.event.update({ where: { id }, data: { status: 'REJECTED', reviewNote: bi('The event started before an admin reviewed it', 'ถึงเวลาเริ่มงานก่อนแอดมินตรวจ'), reviewedAt: now } });
          await this.notifications.notify(tx, [e.organizerId],
            { type: 'EVENT_REJECTED', title: bi('Event expired before review', 'กิจกรรมหมดเวลาก่อนแอดมินตรวจ'), body: bi(`"${e.title}" · all Coin refunded`, `"${e.title}" · คืนเหรียญทั้งหมดแล้ว`), link: `/events/${id}` });
        }
      });
    }
    return due.length;
  }

  /** แจ้งเตือน "กิจกรรมใกล้เริ่ม" ให้ผู้ลงทะเบียน 1 ครั้ง ภายใน 24 ชม. ก่อนเริ่ม */
  async remind(now = new Date()) {
    const soon = await this.prisma.event.findMany({
      where: { status: 'PUBLISHED', remindedAt: null, startsAt: { gt: now, lte: new Date(now.getTime() + EVENT_RULES.REMIND_BEFORE_HOURS * 3_600_000) } },
      select: { id: true }, take: 100,
    });
    for (const { id } of soon) {
      await this.prisma.$transaction(async (tx) => {
        const e = await this.lock(tx, id);
        if (e.remindedAt || e.status !== 'PUBLISHED') return;
        await tx.event.update({ where: { id }, data: { remindedAt: now } });
        const regs = await tx.eventRegistration.findMany({ where: { eventId: id, status: 'REGISTERED' }, select: { userId: true } });
        await this.notifications.notify(tx, regs.map((r) => r.userId), {
          type: 'EVENT_REMINDER', title: bi('Your event is coming up', 'กิจกรรมใกล้เริ่มแล้ว'),
          body: bi(`"${e.title}" · ${fmtDMYTime(e.startsAt)} · ${e.location}`, `"${e.title}" · ${fmtDMYTime(e.startsAt)} · ${e.location}`), link: `/events/${id}`,
        });
      });
    }
    return soon.length;
  }

  // ───────────── ลงทะเบียน ─────────────

  private registerBlockedReason(
    e: { status: string; startsAt: Date; endsAt: Date; organizerId: string; registrationClosesAt: Date | null; eligibleFaculties: string[]; eligibleYears: number[] },
    userId: string, user: Viewer,
  ) {
    if (e.organizerId === userId) return bi('You are the organizer of this event', 'คุณเป็นผู้จัดกิจกรรมนี้');
    if (e.status === 'PENDING_REVIEW') return bi('This event is waiting for admin review', 'กิจกรรมนี้ยังรอแอดมินตรวจ');
    if (e.status === 'CANCELLED') return bi('This event was cancelled', 'กิจกรรมนี้ถูกยกเลิกแล้ว');
    if (e.status !== 'PUBLISHED' || e.endsAt <= new Date()) return bi('This event has ended', 'กิจกรรมนี้จบไปแล้ว');
    if (registrationClosed(e)) return bi('Registration has closed', 'ปิดรับสมัครแล้ว');
    if (e.eligibleFaculties.length && !(user.faculty && e.eligibleFaculties.includes(user.faculty))) {
      return bi(`Open only to the Faculty of ${e.eligibleFaculties.map((f) => FACULTY_EN[f as keyof typeof FACULTY_EN] ?? f).join(', ')}`, `เปิดให้เฉพาะคณะ${e.eligibleFaculties.join(', ')}`);
    }
    if (e.eligibleYears.length && !(user.studyYear && e.eligibleYears.includes(user.studyYear))) {
      return bi(`Open only to year ${e.eligibleYears.join(', ')} students`, `เปิดให้เฉพาะชั้นปีที่ ${e.eligibleYears.join(', ')}`);
    }
    return null;
  }

  private viewer(db: Tx | PrismaService, userId: string): Promise<Viewer> {
    return db.user.findUniqueOrThrow({ where: { id: userId }, select: { faculty: true, studyYear: true } });
  }

  async register(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      // Event ที่ยังไม่ผ่านการตรวจ คนอื่นมองไม่เห็น
      if ((e.status === 'PENDING_REVIEW' || e.status === 'REJECTED') && e.organizerId !== userId) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
      const existing = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
      if (existing && existing.status !== 'CANCELLED') throw new ConflictException(bi('You are already registered for this event', 'คุณลงทะเบียนกิจกรรมนี้แล้ว'));
      const blocked = this.registerBlockedReason(e, userId, await this.viewer(tx, userId));
      if (blocked) throw new BadRequestException(blocked);
      const full = e.capacity !== null && e.registeredCount >= e.capacity;
      const status = full ? 'WAITLISTED' : 'REGISTERED';
      if (existing) {
        // ลงใหม่หลังยกเลิก = ต่อท้ายคิว (createdAt ใหม่)
        await tx.eventRegistration.update({ where: { id: existing.id }, data: { status, createdAt: new Date() } });
      } else {
        await tx.eventRegistration.create({ data: { eventId: id, userId, status } });
      }
      if (!full) await tx.event.update({ where: { id }, data: { registeredCount: { increment: 1 } } });
      // ถ้าเคยซ่อนไว้ ให้กลับมาแสดง
      await tx.eventHide.deleteMany({ where: { eventId: id, userId } });
      const when = fmtDMYTime(e.startsAt);
      await this.notifications.notify(tx, [userId], full
        ? { type: 'EVENT_REGISTERED', title: bi('You joined the waitlist', 'เข้าคิวรอแล้ว'), body: bi(`"${e.title}" is full. We will tell you if a spot opens.`, `"${e.title}" เต็มแล้ว ถ้ามีที่ว่างจะแจ้งให้ทราบ`), link: `/events/${id}` }
        : { type: 'EVENT_REGISTERED', title: bi('You are registered', 'ลงทะเบียนสำเร็จ'), body: bi(`"${e.title}" · ${when}${e.registrationUrl ? ' · fill in the organizer’s form too' : ''}`, `"${e.title}" · ${when}${e.registrationUrl ? ' · อย่าลืมกรอกฟอร์มของผู้จัด' : ''}`), link: `/events/${id}` });
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  async unregister(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      const reg = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
      if (!reg || reg.status === 'CANCELLED') throw new BadRequestException(bi('You are not registered for this event', 'คุณยังไม่ได้ลงทะเบียนกิจกรรมนี้'));
      if (reg.checkedInAt) throw new BadRequestException(bi('You have checked in, so you cannot cancel your registration', 'เช็กอินแล้ว ยกเลิกการลงทะเบียนไม่ได้'));
      await tx.eventRegistration.update({ where: { id: reg.id }, data: { status: 'CANCELLED' } });
      if (reg.status !== 'REGISTERED') return;
      // ที่ว่าง 1 ที่ → เลื่อนคนแรกในคิวขึ้นมา (ถ้า Event ยังเปิดอยู่)
      const next = e.status === 'PUBLISHED' && e.endsAt > new Date()
        ? await tx.eventRegistration.findFirst({ where: { eventId: id, status: 'WAITLISTED' }, orderBy: { createdAt: 'asc' } })
        : null;
      if (next) {
        await tx.eventRegistration.update({ where: { id: next.id }, data: { status: 'REGISTERED' } });
        await this.notifications.notify(tx, [next.userId],
          { type: 'WAITLIST_PROMOTED', title: bi('You got a spot!', 'ได้ที่นั่งแล้ว!'), body: bi(`You moved from the waitlist to registered for "${e.title}"`, `คุณเลื่อนจากคิวรอเป็นผู้ลงทะเบียน "${e.title}"`), link: `/events/${id}` });
      }
      else await tx.event.update({ where: { id }, data: { registeredCount: { decrement: 1 } } });
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  /** "สนใจ" — บันทึกไว้ดูทีหลัง (ใช้ช่วยแนะนำในฟีดด้วย) */
  async save(userId: string, id: string, on: boolean) {
    const e = await this.prisma.event.findUnique({ where: { id }, select: { status: true, organizerId: true } });
    if (!e || ((e.status === 'PENDING_REVIEW' || e.status === 'REJECTED') && e.organizerId !== userId)) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    if (on) {
      await this.prisma.eventSave.upsert({ where: { eventId_userId: { eventId: id, userId } }, create: { eventId: id, userId }, update: {} });
      await this.prisma.eventHide.deleteMany({ where: { eventId: id, userId } });
    } else await this.prisma.eventSave.deleteMany({ where: { eventId: id, userId } });
    return { saved: on };
  }

  /**
   * แก้ไขกิจกรรม (ผู้จัด ก่อนกิจกรรมเริ่ม)
   * - จำนวนที่รับต้องไม่น้อยกว่าคนที่ลงทะเบียนแล้ว (และไม่น้อยกว่าจำนวนคนที่ได้รางวัล); เพิ่มแล้วเลื่อนคิวรอขึ้นมา
   * - เปลี่ยนวันเวลา/สถานที่หลังเผยแพร่ → แจ้งเตือนผู้ลงทะเบียนและคิวรอ และส่งแจ้งเตือนใกล้เริ่มใหม่ตามเวลาใหม่
   */
  async update(userId: string, id: string, input: UpdateEventInput): Promise<EventDetail> {
    if (input.category) await this.assertCategory(userId, input.category);
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can edit this event', 'แก้ไขได้เฉพาะผู้จัด'));
      if (e.status !== 'PENDING_REVIEW' && e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event can no longer be edited', 'กิจกรรมนี้แก้ไขไม่ได้แล้ว'));
      const now = Date.now();
      if (e.startsAt.getTime() <= now) throw new BadRequestException(bi('The event has started, so it can no longer be edited', 'กิจกรรมเริ่มแล้ว แก้ไขไม่ได้'));
      const startsAt = input.startsAt ?? e.startsAt;
      const endsAt = input.endsAt ?? e.endsAt;
      const timeChanged = startsAt.getTime() !== e.startsAt.getTime() || endsAt.getTime() !== e.endsAt.getTime();
      if (input.startsAt && timeChanged) {
        if (startsAt.getTime() < now + 60 * MIN) throw new BadRequestException(bi('The start time must be at least 1 hour from now', 'เวลาเริ่มต้องอยู่ในอนาคตอย่างน้อย 1 ชั่วโมง'));
        if (startsAt.getTime() > now + EVENT_RULES.MAX_DAYS_AHEAD * 86_400_000) throw new BadRequestException(bi(`Events can be up to ${EVENT_RULES.MAX_DAYS_AHEAD} days ahead`, `ล่วงหน้าได้ไม่เกิน ${EVENT_RULES.MAX_DAYS_AHEAD} วัน`));
      }
      if (endsAt <= startsAt) throw new BadRequestException(bi('The end time must be after the start time', 'เวลาจบต้องหลังเวลาเริ่ม'));
      if (endsAt.getTime() - startsAt.getTime() > EVENT_RULES.MAX_DURATION_HOURS * 3_600_000) throw new BadRequestException(bi(`Events can last up to ${EVENT_RULES.MAX_DURATION_HOURS} hours`, `งานยาวได้ไม่เกิน ${EVENT_RULES.MAX_DURATION_HOURS} ชั่วโมง`));
      const closes = input.registrationClosesAt === undefined ? e.registrationClosesAt : input.registrationClosesAt;
      if (closes && input.registrationClosesAt !== undefined && closes.getTime() <= now) throw new BadRequestException(bi('The registration deadline must be in the future', 'วันปิดรับสมัครต้องอยู่ในอนาคต'));
      if (closes && closes > startsAt) throw new BadRequestException(bi('Registration must close before the event starts', 'ต้องปิดรับสมัครก่อนกิจกรรมเริ่ม'));
      const capacity = input.capacity === undefined ? e.capacity : input.capacity;
      if (capacity !== null) {
        if (capacity < e.registeredCount) throw new BadRequestException(bi(`${e.registeredCount} people are already registered, so the capacity cannot be lower`, `มีผู้ลงทะเบียนแล้ว ${e.registeredCount} คน จำนวนที่รับต้องไม่น้อยกว่านี้`));
        if (capacity < e.rewardSlots) throw new BadRequestException(bi(`Capacity cannot be lower than the ${e.rewardSlots} reward slots`, `จำนวนที่รับต้องไม่น้อยกว่าจำนวนคนที่ได้รางวัล (${e.rewardSlots} คน)`));
      }
      const placeChanged = input.location !== undefined && input.location !== e.location;
      await tx.event.update({
        where: { id },
        data: {
          title: input.title, description: input.description, hostName: input.hostName, category: input.category,
          tags: input.tags ? [...new Set(input.tags)] : undefined,
          coverUrl: input.coverUrl === undefined ? undefined : input.coverUrl || null,
          location: input.location, startsAt: input.startsAt, endsAt: input.endsAt, capacity: input.capacity,
          registrationUrl: input.registrationUrl === undefined ? undefined : input.registrationUrl || null,
          registrationClosesAt: input.registrationClosesAt,
          eligibleFaculties: input.eligibleFaculties ? [...new Set(input.eligibleFaculties)] : undefined,
          eligibleYears: input.eligibleYears ? [...new Set(input.eligibleYears)].sort() : undefined,
          // เวลาเปลี่ยน → ส่งแจ้งเตือนใกล้เริ่มใหม่
          remindedAt: timeChanged ? null : undefined,
        },
      });
      // ที่นั่งเพิ่ม → เลื่อนคิวรอขึ้นมาตามลำดับ
      const free = capacity === null ? Infinity : capacity - e.registeredCount;
      if (e.status === 'PUBLISHED' && free > 0) {
        const next = await tx.eventRegistration.findMany({ where: { eventId: id, status: 'WAITLISTED' }, orderBy: { createdAt: 'asc' }, take: Number.isFinite(free) ? free : undefined });
        if (next.length) {
          await tx.eventRegistration.updateMany({ where: { id: { in: next.map((r) => r.id) } }, data: { status: 'REGISTERED' } });
          await tx.event.update({ where: { id }, data: { registeredCount: { increment: next.length } } });
          await this.notifications.notify(tx, next.map((r) => r.userId),
            { type: 'WAITLIST_PROMOTED', title: bi('You got a spot!', 'ได้ที่นั่งแล้ว!'), body: bi(`You moved from the waitlist to registered for "${input.title ?? e.title}"`, `คุณเลื่อนจากคิวรอเป็นผู้ลงทะเบียน "${input.title ?? e.title}"`), link: `/events/${id}` });
        }
      }
      if (e.status === 'PUBLISHED' && (timeChanged || placeChanged)) {
        const regs = await tx.eventRegistration.findMany({ where: { eventId: id, status: { not: 'CANCELLED' } }, select: { userId: true } });
        const what = [timeChanged ? fmtDMYTime(startsAt) : null, placeChanged ? input.location : null].filter(Boolean).join(' · ');
        await this.notifications.notify(tx, regs.map((r) => r.userId),
          { type: 'EVENT_UPDATED', title: bi('An event you joined was updated', 'กิจกรรมที่คุณลงทะเบียนมีการเปลี่ยนแปลง'), body: bi(`"${input.title ?? e.title}" · now ${what}`, `"${input.title ?? e.title}" · เปลี่ยนเป็น ${what}`), link: `/events/${id}` });
      }
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  async hide(userId: string, id: string) {
    const e = await this.prisma.event.findUnique({ where: { id }, select: { organizerId: true } });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
    if (reg && reg.status !== 'CANCELLED') throw new BadRequestException(bi('Cancel your registration before hiding this event', 'ยกเลิกการลงทะเบียนก่อน จึงจะซ่อนกิจกรรมนี้ได้'));
    await this.prisma.eventHide.upsert({ where: { eventId_userId: { eventId: id, userId } }, create: { eventId: id, userId }, update: {} });
    return { ok: true };
  }

  async unhide(userId: string, id: string) {
    await this.prisma.eventHide.deleteMany({ where: { eventId: id, userId } });
    return { ok: true };
  }

  // ───────────── เช็กอิน ─────────────

  private codeFor(secret: string, eventId: string, slot: number) {
    const mac = createHmac('sha256', secret).update(`${eventId}:${slot}`).digest();
    let code = '';
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[mac[i] % CODE_ALPHABET.length];
    return code;
  }

  private slot(now = Date.now()) { return Math.floor(now / (EVENT_RULES.CHECKIN_CODE_SECONDS * 1000)); }

  /** รหัสปัจจุบันสำหรับผู้จัดเปิดเป็น QR ที่หน้างาน */
  async checkInCode(userId: string, id: string): Promise<CheckInCodeResponse> {
    const e = await this.prisma.event.findUnique({ where: { id } });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can open the check-in code', 'เฉพาะผู้จัดที่เปิดรหัสเช็กอินได้'));
    if (e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
    const w = checkInWindow(e);
    const now = Date.now();
    if (now < w.opensAt.getTime()) throw new BadRequestException(bi(`Check-in opens ${EVENT_RULES.CHECKIN_OPENS_BEFORE_MIN} minutes before the event starts`, `เปิดเช็กอินได้ตั้งแต่ ${EVENT_RULES.CHECKIN_OPENS_BEFORE_MIN} นาทีก่อนเริ่มงาน`));
    if (now > w.closesAt.getTime()) throw new BadRequestException(bi('Check-in has closed', 'หมดช่วงเช็กอินแล้ว'));
    const s = this.slot(now);
    const code = this.codeFor(e.checkInSecret, e.id, s);
    const period = EVENT_RULES.CHECKIN_CODE_SECONDS;
    return {
      code,
      expiresInSec: period - Math.floor((now / 1000) % period),
      checkInUrl: `${config.webOrigin}/events/${e.id}/checkin?code=${code}`,
    };
  }

  private codeMatches(secret: string, eventId: string, input: string) {
    const s = this.slot();
    const given = Buffer.from(input);
    return [s, s - 1].some((slot) => {
      const expected = Buffer.from(this.codeFor(secret, eventId, slot));
      return expected.length === given.length && timingSafeEqual(expected, given);
    });
  }

  async checkIn(userId: string, id: string, code: string): Promise<CheckInResponse> {
    return this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      const w = checkInWindow(e);
      const now = new Date();
      if (now < w.opensAt) throw new BadRequestException(bi('Check-in has not opened yet', 'ยังไม่ถึงเวลาเช็กอิน'));
      if (now > w.closesAt) throw new BadRequestException(bi('Check-in has closed', 'หมดช่วงเช็กอินแล้ว'));
      if (!this.codeMatches(e.checkInSecret, e.id, code)) throw new BadRequestException(bi('The check-in code is invalid or expired. Please scan the QR again.', 'รหัสเช็กอินไม่ถูกต้องหรือหมดอายุ ให้สแกน QR ใหม่อีกครั้ง'));
      const reg = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
      if (!reg || reg.status === 'CANCELLED') throw new BadRequestException(bi('You are not registered for this event', 'คุณยังไม่ได้ลงทะเบียนกิจกรรมนี้'));
      if (reg.status === 'WAITLISTED') throw new BadRequestException(bi('You are still on the waitlist and cannot check in yet', 'คุณยังอยู่ในคิวรอ ยังเช็กอินไม่ได้'));
      if (reg.checkedInAt) throw new ConflictException(bi('You have already checked in', 'คุณเช็กอินไปแล้ว'));

      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      let reward = 0;
      let note: string | null = null;
      if (e.rewardPerCheckIn > 0) {
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { cmuVerifiedAt: true } });
        if (!user.cmuVerifiedAt) note = bi('Checked in, but no Coin because your @cmu.ac.th email is not verified yet', 'เช็กอินแล้ว แต่ยังไม่ได้รับเหรียญเพราะยังไม่ได้ยืนยันอีเมล @cmu.ac.th');
        else if (e.rewardedCount >= e.rewardSlots || e.escrowWallet.balance < e.rewardPerCheckIn) note = bi('Checked in, but this event has run out of reward Coin', 'เช็กอินแล้ว แต่เหรียญรางวัลของงานนี้หมดแล้ว');
        else {
          await this.ledger.post(tx, {
            type: 'EVENT_REWARD', idempotencyKey: `event:${id}:checkin:${userId}`, memo: bi(`Check-in reward for event "${e.title}"`, `รางวัลเช็กอินกิจกรรม "${e.title}"`),
            entries: [{ walletId: e.escrowWalletId, delta: -e.rewardPerCheckIn }, { walletId: wallet.id, delta: e.rewardPerCheckIn }],
          });
          reward = e.rewardPerCheckIn;
        }
      }
      const updated = await tx.eventRegistration.update({ where: { id: reg.id }, data: { checkedInAt: now, reward } });
      await tx.event.update({ where: { id }, data: { checkedInCount: { increment: 1 }, ...(reward ? { rewardedCount: { increment: 1 } } : {}) } });
      const after = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id }, select: { balance: true } });
      return { checkedInAt: updated.checkedInAt!.toISOString(), reward, balance: after.balance, note };
    });
  }

  // ───────────── อ่าน ─────────────

  private summary(e: EventRow, viewerId: string): EventSummary {
    const mine = e.registrations[0];
    const myStatus = mine?.status ?? null;
    return {
      id: e.id, title: e.title, hostName: e.hostName, category: e.category, tags: e.tags, coverUrl: e.coverUrl,
      location: e.location, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(),
      capacity: e.capacity, registeredCount: e.registeredCount,
      isFull: e.capacity !== null && e.registeredCount >= e.capacity,
      rewardPerCheckIn: e.rewardPerCheckIn,
      rewardsLeft: e.rewardPerCheckIn > 0 ? Math.max(0, Math.min(e.rewardSlots - e.rewardedCount, Math.floor(e.escrowWallet.balance / e.rewardPerCheckIn))) : 0,
      status: e.status,
      isOrganizer: e.organizerId === viewerId,
      myStatus: myStatus === 'CANCELLED' ? null : myStatus,
      myCheckedIn: !!mine?.checkedInAt,
      myCancelled: myStatus === 'CANCELLED',
      saved: e.saves.length > 0,
      createdAt: e.createdAt.toISOString(),
      registrationClosesAt: e.registrationClosesAt?.toISOString() ?? null,
      registrationClosed: registrationClosed(e),
      eligibleFaculties: e.eligibleFaculties,
      eligibleYears: e.eligibleYears,
    };
  }

  async list(viewerId: string, filter: EventFilter = 'all', q?: string): Promise<EventSummary[]> {
    const search: Prisma.EventWhereInput = q?.trim()
      ? { OR: ['title', 'hostName', 'location', 'description'].map((f) => ({ [f]: { contains: q.trim(), mode: 'insensitive' } })) }
      : {};
    let where: Prisma.EventWhereInput;
    let orderBy: Prisma.EventOrderByWithRelationInput = { startsAt: 'asc' };
    if (filter === 'mine') {
      // ทั้งที่จัดเอง และที่เคยลงทะเบียน (รวมที่ยกเลิก เพื่อแสดงในแท็บ "ยกเลิก")
      where = { AND: [search, { OR: [{ organizerId: viewerId }, { registrations: { some: { userId: viewerId } } }] }] };
      orderBy = { startsAt: 'desc' };
    } else if (filter === 'saved') {
      where = { AND: [search, { saves: { some: { userId: viewerId } } }, { status: { in: ['PUBLISHED', 'ENDED', 'CANCELLED'] } }] };
    } else {
      where = {
        AND: [search, {
          status: 'PUBLISHED',
          endsAt: { gt: new Date() },
          hides: { none: { userId: viewerId } },
          ...(filter !== 'all' ? { category: filter } : {}),
        }],
      };
    }
    const rows = await this.prisma.event.findMany({ where, orderBy, take: filter === 'mine' ? 100 : 50, include: eventInclude(viewerId) });
    // หน้ารวม: ซ่อนกิจกรรมที่จำกัดคณะ/ชั้นปีแล้วผู้ดูไม่อยู่ในกลุ่ม (ยกเว้นที่ลงทะเบียนไว้แล้ว)
    const me = filter === 'mine' || filter === 'saved' ? null : await this.viewer(this.prisma, viewerId);
    return rows.filter((e) => !me || e.registrations.some((r) => r.status !== 'CANCELLED') || eligible(e, me)).map((e) => this.summary(e, viewerId));
  }

  async detail(id: string, viewer: AuthUser): Promise<EventDetail> {
    const e = await this.prisma.event.findUnique({
      where: { id },
      include: { ...eventInclude(viewer.id), organizer: { select: { cmuVerifiedAt: true } } },
    });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    const isOrganizer = e.organizerId === viewer.id;
    if ((e.status === 'PENDING_REVIEW' || e.status === 'REJECTED') && !isOrganizer && viewer.role !== 'ADMIN') throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));

    const [recent, waitlistCount, hidden] = await Promise.all([
      this.prisma.eventRegistration.findMany({
        where: { eventId: id, status: 'REGISTERED' }, orderBy: { createdAt: 'desc' }, take: 3,
        include: { user: { select: { displayName: true } } },
      }),
      this.prisma.eventRegistration.count({ where: { eventId: id, status: 'WAITLISTED' } }),
      this.prisma.eventHide.findUnique({ where: { eventId_userId: { eventId: id, userId: viewer.id } } }),
    ]);
    const mine = e.registrations[0];
    const myWaitlistPosition = mine?.status === 'WAITLISTED'
      ? (await this.prisma.eventRegistration.count({ where: { eventId: id, status: 'WAITLISTED', createdAt: { lte: mine.createdAt } } }))
      : null;
    const w = checkInWindow(e);
    const now = new Date();
    return {
      ...this.summary(e, viewer.id),
      description: e.description,
      registrationUrl: e.registrationUrl,
      organizerId: e.organizerId,
      organizerVerified: !!e.organizer.cmuVerifiedAt,
      checkedInCount: e.checkedInCount,
      waitlistCount,
      participantInitials: recent.map((r) => initials(r.user.displayName)),
      myWaitlistPosition,
      myReward: mine?.reward ?? 0,
      hidden: !!hidden,
      checkInOpen: e.status === 'PUBLISHED' && now >= w.opensAt && now <= w.closesAt,
      checkInOpensAt: w.opensAt.toISOString(),
      checkInClosesAt: w.closesAt.toISOString(),
      registerBlockedReason: this.registerBlockedReason(e, viewer.id, await this.viewer(this.prisma, viewer.id)),
      postFee: e.postFee,
      subsidyStatus: e.subsidyStatus, subsidyAmount: e.subsidyAmount, subsidyNote: e.subsidyNote,
      escrowBalance: isOrganizer || viewer.role === 'ADMIN' ? e.escrowWallet.balance : null,
      rewardSlots: e.rewardSlots,
      rewardedCount: e.rewardedCount,
      reviewNote: isOrganizer || viewer.role === 'ADMIN' ? e.reviewNote : null,
    };
  }

  /** รายชื่อผู้ลงทะเบียน — เฉพาะผู้จัด/แอดมิน */
  async attendees(id: string, viewer: AuthUser): Promise<EventAttendee[]> {
    const e = await this.prisma.event.findUnique({ where: { id }, select: { organizerId: true } });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    if (e.organizerId !== viewer.id && viewer.role !== 'ADMIN') throw new ForbiddenException(bi('Only the organizer can see the attendee list', 'เฉพาะผู้จัดที่ดูรายชื่อได้'));
    const rows = await this.prisma.eventRegistration.findMany({
      where: { eventId: id, status: { not: 'CANCELLED' } },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      include: { user: { select: { displayName: true, faculty: true } } },
    });
    return rows.map((r) => ({
      name: r.user.displayName, faculty: r.user.faculty, status: r.status,
      checkedInAt: r.checkedInAt?.toISOString() ?? null, registeredAt: r.createdAt.toISOString(),
    }));
  }
}

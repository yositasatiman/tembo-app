import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger,
  NotFoundException, OnModuleDestroy, OnModuleInit,
} from '@nestjs/common';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Prisma, SYSTEM_WALLETS } from '@tembo/db';
import {
  CheckInCodeResponse, CheckInResponse, CheckInSettingsInput, CreateEventInput, EVENT_RULES, EventAttendee, EventDetail,
  EventFilter, EventPhase, EventSummary, quoteEvent, RegistrationDecisionInput, UpdateEventInput,
} from '@tembo/shared';
import { bi, EVENT_CATEGORIES, type EventCategory, FACULTY_EN, fmtDMYTime, pick } from '@tembo/shared';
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
  registrations: { where: { userId: viewerId }, select: { status: true, checkedInAt: true, reward: true, createdAt: true, rejectReason: true, completedAt: true, completionPaid: true } },
  saves: { where: { userId: viewerId }, select: { userId: true } },
}) satisfies Prisma.EventInclude;
type Viewer = { faculty: string | null; studyYear: number | null; cmuVerifiedAt: Date | null; memberType: string; email: string; cmuEmail: string | null };
type EligibilityRule = { eligibleFaculties: string[]; eligibleYears: number[]; verifiedOnly: boolean; eligibleMemberTypes: string[]; allowedEmails: string[] };
const inList = (e: { allowedEmails: string[] }, u: Viewer) => !e.allowedEmails.length || e.allowedEmails.includes(u.email.toLowerCase()) || (!!u.cmuEmail && e.allowedEmails.includes(u.cmuEmail.toLowerCase()));
/** ผู้ใช้อยู่ในกลุ่มที่กิจกรรมเปิดรับหรือไม่ (ว่าง = ทุกคน) — ใช้หลายเงื่อนไขร่วมกันได้ */
const eligible = (e: EligibilityRule, u: Viewer) =>
  (!e.eligibleFaculties.length || (!!u.faculty && e.eligibleFaculties.includes(u.faculty)))
  && (!e.eligibleYears.length || (!!u.studyYear && e.eligibleYears.includes(u.studyYear)))
  && (!e.verifiedOnly || !!u.cmuVerifiedAt)
  && (!e.eligibleMemberTypes.length || e.eligibleMemberTypes.includes(u.memberType))
  && inList(e, u);
const emailList = (list: string[]) => [...new Set(list.map((x) => x.trim().toLowerCase()).filter(Boolean))];
/** สถานะที่ยังถือว่า "สมัครอยู่" (ไม่รวมยกเลิก/ถูกปฏิเสธ) */
const ACTIVE = ['REGISTERED', 'WAITLISTED', 'PENDING'] as const;
/** หมดเวลารับสมัคร: เลยวันปิดรับ หรือกิจกรรมเริ่มแล้ว */
const registrationClosed = (e: { registrationClosesAt: Date | null; startsAt: Date }, now = new Date()) =>
  (!!e.registrationClosesAt && e.registrationClosesAt <= now) || e.startsAt <= now;
type EventRow = Prisma.EventGetPayload<{ include: ReturnType<typeof eventInclude> }>;

/** ช่วงเช็กอินเริ่มต้น = 60 นาทีก่อนเริ่ม ถึง 120 นาทีหลังจบ (ผู้จัดกำหนดเองได้ แต่ไม่เกินขอบเขตนี้ฝั่งปิด) */
const defaultWindow = (e: { startsAt: Date; endsAt: Date }) => ({
  opensAt: new Date(e.startsAt.getTime() - EVENT_RULES.CHECKIN_OPENS_BEFORE_MIN * MIN),
  closesAt: new Date(e.endsAt.getTime() + EVENT_RULES.CHECKIN_CLOSES_AFTER_MIN * MIN),
});
const checkInWindow = (e: { startsAt: Date; endsAt: Date; checkInOpensAt?: Date | null; checkInClosesAt?: Date | null }) => {
  const d = defaultWindow(e);
  return { opensAt: e.checkInOpensAt ?? d.opensAt, closesAt: e.checkInClosesAt ?? d.closesAt };
};
/** สถานะกิจกรรมที่แสดงผล */
function phaseOf(e: { status: string; startsAt: Date; endsAt: Date; registrationOpensAt: Date | null; registrationClosesAt: Date | null }, now = new Date()): EventPhase {
  if (e.status === 'PENDING_REVIEW' || e.status === 'REJECTED' || e.status === 'CANCELLED') return e.status;
  if (e.status === 'ENDED' || e.endsAt <= now) return 'COMPLETED';
  if (e.startsAt <= now) return 'ONGOING';
  if (registrationClosed(e, now)) return 'REGISTRATION_CLOSED';
  if (e.registrationOpensAt && e.registrationOpensAt > now) return 'UPCOMING';
  return 'PUBLISHED';
}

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
          categoryOther: input.category === 'OTHER' ? input.categoryOther || null : null,
          tags: input.tags,
          coverUrl: input.coverUrl || null,
          location: input.location,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          capacity: input.capacity,
          registrationUrl: input.registrationUrl || null,
          registrationClosesAt: input.registrationClosesAt,
          eligibleFaculties: [...new Set(input.eligibleFaculties)],
          eligibleYears: [...new Set(input.eligibleYears)].sort(),
          verifiedOnly: input.verifiedOnly,
          eligibleMemberTypes: [...new Set(input.eligibleMemberTypes ?? [])],
          allowedEmails: emailList(input.allowedEmails ?? []),
          completionReward: input.rewardPerCheckIn > 0 ? input.completionReward ?? 0 : 0,
          approvalMode: input.approvalMode,
          waitlistEnabled: input.waitlistEnabled,
          registrationOpensAt: input.registrationOpensAt,
          registrationMode: input.registrationMode ?? (input.registrationUrl ? 'BOTH' : 'TEMBO'),
          formRequired: input.formRequired,
          isOnline: input.isOnline,
          contactInfo: input.contactInfo || null,
          rewardPerCheckIn: input.rewardPerCheckIn,
          rewardSlots: input.rewardPerCheckIn > 0 ? input.rewardSlots : 0,
          rewardMode: input.rewardMode,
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
    const ev = await tx.event.findUniqueOrThrow({ where: { id: e.id }, select: { subsidyStatus: true, subsidyAmount: true, rewardPerCheckIn: true, completionReward: true, rewardSlots: true, postFee: true, status: true } });
    // เงินสนับสนุนจากแอดมินที่ยังไม่ได้แจก → คืนระบบตามสัดส่วนของยอดรางวัล (ส่วนที่เหลือคืนผู้จัด)
    let toSystem = 0;
    if (ev.subsidyStatus === 'APPROVED' && ev.subsidyAmount > 0) {
      const pool = (ev.rewardPerCheckIn + ev.completionReward) * ev.rewardSlots;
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
      const perPerson = e.rewardPerCheckIn + e.completionReward;
      const slots = short > 0 && perPerson > 0 ? Math.max(0, e.rewardSlots - Math.ceil(short / perPerson)) : e.rewardSlots;
      await tx.event.update({ where: { id }, data: { subsidyStatus: approve ? 'APPROVED' : 'REJECTED', subsidyAmount: give, subsidyNote: note || null, rewardSlots: slots } });
      await this.notifications.notify(tx, [e.organizerId], approve
        ? { type: 'SUBSIDY_APPROVED', title: bi('Support approved', 'ได้รับเงินสนับสนุน'), body: bi(`TEMBO added ${give} Coin to the rewards of "${e.title}"`, `TEMBO สนับสนุน ${give} เหรียญเป็นรางวัลของ "${e.title}"`), link: `/events/${id}` }
        : { type: 'SUBSIDY_REJECTED', title: bi('Support not approved', 'ไม่ได้รับเงินสนับสนุน'), body: bi(`"${e.title}"${note ? ` — ${note}` : ''} · rewards now cover ${slots} people`, `"${e.title}"${note ? ` — ${note}` : ''} · รางวัลครอบคลุม ${slots} คน`), link: `/events/${id}` });
      this.log.log(`event support ${approve ? `approved ${give}` : 'rejected'} event=${id} by admin=${adminId}`);
    });
  }

  // ───────────── แอดมิน ─────────────

  /** กิจกรรมสำหรับแอดมิน: รอตรวจ / อนุมัติแล้ว / ไม่อนุมัติ */
  async pendingReview(filter: 'PENDING' | 'APPROVED' | 'REJECTED' = 'PENDING') {
    const where: Prisma.EventWhereInput = filter === 'PENDING' ? { status: 'PENDING_REVIEW' }
      : filter === 'REJECTED' ? { status: 'REJECTED' }
        : { reviewedAt: { not: null }, status: { in: ['PUBLISHED', 'ENDED', 'CANCELLED'] } };
    const rows = await this.prisma.event.findMany({
      where, take: 200,
      orderBy: filter === 'PENDING' ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
      include: { organizer: { select: { displayName: true, email: true, cmuEmail: true, faculty: true } } },
    });
    return rows.map((e) => ({
      id: e.id, title: e.title, description: e.description, hostName: e.hostName, category: e.category, location: e.location,
      startsAt: e.startsAt, endsAt: e.endsAt, capacity: e.capacity, registrationUrl: e.registrationUrl, coverUrl: e.coverUrl,
      rewardPerCheckIn: e.rewardPerCheckIn, rewardSlots: e.rewardSlots, createdAt: e.createdAt, organizer: e.organizer,
      status: e.status, reviewNote: e.reviewNote, reviewedAt: e.reviewedAt,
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
      const regs = await tx.eventRegistration.findMany({ where: { eventId: id, status: { in: [...ACTIVE] } }, select: { userId: true } });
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
          await this.drawLocked(tx, e);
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
    e: EligibilityRule & { status: string; startsAt: Date; endsAt: Date; organizerId: string; registrationClosesAt: Date | null; registrationOpensAt: Date | null; registrationMode: string },
    userId: string, user: Viewer,
  ) {
    if (e.organizerId === userId) return bi('You are the organizer of this event', 'คุณเป็นผู้จัดกิจกรรมนี้');
    if (e.status === 'PENDING_REVIEW') return bi('This event is waiting for admin review', 'กิจกรรมนี้ยังรอแอดมินตรวจ');
    if (e.status === 'CANCELLED') return bi('This event was cancelled', 'กิจกรรมนี้ถูกยกเลิกแล้ว');
    if (e.status !== 'PUBLISHED' || e.endsAt <= new Date()) return bi('This event has ended', 'กิจกรรมนี้จบไปแล้ว');
    if (e.registrationMode === 'FORM') return bi('Register using the organizer’s form', 'ลงทะเบียนผ่านแบบฟอร์มของผู้จัด');
    if (registrationClosed(e)) return bi('Registration has closed', 'ปิดรับสมัครแล้ว');
    if (e.registrationOpensAt && e.registrationOpensAt > new Date()) return bi(`Registration opens ${fmtDMYTime(e.registrationOpensAt)}`, `เปิดรับสมัคร ${fmtDMYTime(e.registrationOpensAt)}`);
    if (e.verifiedOnly && !user.cmuVerifiedAt) return bi('Open only to students with a verified @cmu.ac.th email', 'เปิดให้เฉพาะผู้ที่ยืนยันอีเมล @cmu.ac.th แล้ว');
    if (e.eligibleMemberTypes.length && !e.eligibleMemberTypes.includes(user.memberType)) {
      return e.eligibleMemberTypes.includes('STAFF') ? bi('Open only to staff and faculty members', 'เปิดให้เฉพาะบุคลากร/อาจารย์') : bi('Open only to students', 'เปิดให้เฉพาะนักศึกษา');
    }
    if (!inList(e, user)) return bi('Open only to people on the organizer’s list', 'เปิดให้เฉพาะรายชื่อที่ผู้จัดกำหนด');
    if (e.eligibleFaculties.length && !(user.faculty && e.eligibleFaculties.includes(user.faculty))) {
      return bi(`Open only to the Faculty of ${e.eligibleFaculties.map((f) => FACULTY_EN[f as keyof typeof FACULTY_EN] ?? f).join(', ')}`, `เปิดให้เฉพาะคณะ${e.eligibleFaculties.join(', ')}`);
    }
    if (e.eligibleYears.length && !(user.studyYear && e.eligibleYears.includes(user.studyYear))) {
      return bi(`Open only to year ${e.eligibleYears.join(', ')} students`, `เปิดให้เฉพาะชั้นปีที่ ${e.eligibleYears.join(', ')}`);
    }
    return null;
  }

  private viewer(db: Tx | PrismaService, userId: string): Promise<Viewer> {
    return db.user.findUniqueOrThrow({ where: { id: userId }, select: { faculty: true, studyYear: true, cmuVerifiedAt: true, memberType: true, email: true, cmuEmail: true } });
  }

  async register(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      // Event ที่ยังไม่ผ่านการตรวจ คนอื่นมองไม่เห็น
      if ((e.status === 'PENDING_REVIEW' || e.status === 'REJECTED') && e.organizerId !== userId) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
      const existing = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
      if (existing?.status === 'REJECTED') throw new ForbiddenException(bi('The organizer declined your registration for this event', 'ผู้จัดปฏิเสธการสมัครกิจกรรมนี้ของคุณแล้ว'));
      if (existing && existing.status !== 'CANCELLED') throw new ConflictException(bi('You are already registered for this event', 'คุณลงทะเบียนกิจกรรมนี้แล้ว'));
      const blocked = this.registerBlockedReason(e, userId, await this.viewer(tx, userId));
      if (blocked) throw new BadRequestException(blocked);
      const full = e.capacity !== null && e.registeredCount >= e.capacity;
      // อนุมัติเอง → รอผู้จัด · อัตโนมัติ → มีที่ว่างได้เลย / เต็มแล้วเข้าคิว (ถ้าเปิดคิว) / ปิดรับ
      if (e.approvalMode === 'AUTO' && full && !e.waitlistEnabled) throw new BadRequestException(bi('This event is full', 'กิจกรรมนี้เต็มแล้ว'));
      const status = e.approvalMode === 'MANUAL' ? 'PENDING' : full ? 'WAITLISTED' : 'REGISTERED';
      const data = { status, createdAt: new Date(), rejectReason: null, decidedAt: null } as const;
      if (existing) {
        // ลงใหม่หลังยกเลิก = ต่อท้ายคิว (createdAt ใหม่)
        await tx.eventRegistration.update({ where: { id: existing.id }, data });
      } else {
        await tx.eventRegistration.create({ data: { eventId: id, userId, ...data } });
      }
      if (status === 'REGISTERED') await tx.event.update({ where: { id }, data: { registeredCount: { increment: 1 } } });
      // ถ้าเคยซ่อนไว้ ให้กลับมาแสดง
      await tx.eventHide.deleteMany({ where: { eventId: id, userId } });
      if (status === 'PENDING') {
        const link = `/events/${id}/manage#registrations`;
        const open = await tx.notification.findFirst({ where: { userId: e.organizerId, type: 'REGISTRATION_PENDING', link, readAt: null } });
        if (!open) {
          await this.notifications.notify(tx, [e.organizerId], { type: 'REGISTRATION_PENDING', title: bi('New registrations to review', 'มีผู้สมัครรออนุมัติ'), body: bi(`"${e.title}" · open Manage event to approve or decline`, `"${e.title}" · เปิดหน้าจัดการกิจกรรมเพื่ออนุมัติหรือปฏิเสธ`), link });
        }
      }
      const when = fmtDMYTime(e.startsAt);
      const form = e.registrationUrl && e.formRequired;
      await this.notifications.notify(tx, [userId], status === 'PENDING'
        ? { type: 'EVENT_REGISTERED', title: bi('Registration sent', 'ส่งคำขอเข้าร่วมแล้ว'), body: bi(`"${e.title}" · waiting for the organizer to approve`, `"${e.title}" · รอผู้จัดอนุมัติ`), link: `/events/${id}` }
        : status === 'WAITLISTED'
          ? { type: 'EVENT_REGISTERED', title: bi('You joined the waitlist', 'เข้าคิวรอแล้ว'), body: bi(`"${e.title}" is full. We will tell you if a spot opens.`, `"${e.title}" เต็มแล้ว ถ้ามีที่ว่างจะแจ้งให้ทราบ`), link: `/events/${id}` }
          : { type: 'EVENT_REGISTERED', title: bi('You are registered', 'ลงทะเบียนสำเร็จ'), body: bi(`"${e.title}" · ${when}${form ? ' · fill in the organizer’s form too' : ''}`, `"${e.title}" · ${when}${form ? ' · อย่าลืมกรอกฟอร์มของผู้จัด' : ''}`), link: `/events/${id}` });
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  async unregister(userId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      const reg = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
      if (!reg || reg.status === 'CANCELLED' || reg.status === 'REJECTED') throw new BadRequestException(bi('You are not registered for this event', 'คุณยังไม่ได้ลงทะเบียนกิจกรรมนี้'));
      if (reg.checkedInAt) throw new BadRequestException(bi('You have checked in, so you cannot cancel your registration', 'เช็กอินแล้ว ยกเลิกการลงทะเบียนไม่ได้'));
      await tx.eventRegistration.update({ where: { id: reg.id }, data: { status: 'CANCELLED' } });
      if (reg.status !== 'REGISTERED') return;
      await tx.event.update({ where: { id }, data: { registeredCount: { decrement: 1 } } });
      // ที่ว่าง 1 ที่ → เลื่อนคนแรกในคิวขึ้นมา (ถ้า Event ยังเปิดอยู่)
      await this.promoteWaitlist(tx, e, 1);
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
      if (capacity === null && e.rewardMode === 'FIXED' && e.rewardPerCheckIn > 0) throw new BadRequestException(bi('Everyone who checks in gets Coin, so the capacity must stay limited', 'กิจกรรมนี้แจกทุกคนที่เช็กอิน ต้องกำหนดจำนวนที่รับ'));
      const category = input.category ?? e.category;
      const categoryOther = category !== 'OTHER' ? null : (input.categoryOther ?? e.categoryOther ?? '').trim();
      if (category === 'OTHER' && (categoryOther ?? '').length < 2) throw new BadRequestException(bi('Name the event type', 'กรอกชื่อประเภทกิจกรรม'));
      if (capacity !== null) {
        if (capacity < e.registeredCount) throw new BadRequestException(bi(`${e.registeredCount} people are already registered, so the capacity cannot be lower`, `มีผู้ลงทะเบียนแล้ว ${e.registeredCount} คน จำนวนที่รับต้องไม่น้อยกว่านี้`));
        if (e.rewardMode === 'FIXED' && e.rewardPerCheckIn > 0 && capacity > e.rewardSlots) throw new BadRequestException(bi(`Everyone who checks in gets Coin, and Coin was set aside for ${e.rewardSlots} people, so capacity can’t go above that`, `กิจกรรมนี้แจกทุกคนที่เช็กอิน และพักเหรียญไว้สำหรับ ${e.rewardSlots} คน จึงเพิ่มจำนวนที่รับเกินนี้ไม่ได้`));
        if (capacity < e.rewardSlots) throw new BadRequestException(bi(`Capacity cannot be lower than the ${e.rewardSlots} reward slots`, `จำนวนที่รับต้องไม่น้อยกว่าจำนวนคนที่ได้รางวัล (${e.rewardSlots} คน)`));
      }
      const placeChanged = input.location !== undefined && input.location !== e.location;
      await tx.event.update({
        where: { id },
        data: {
          title: input.title, description: input.description, hostName: input.hostName, category: input.category, categoryOther,
          tags: input.tags,
          coverUrl: input.coverUrl === undefined ? undefined : input.coverUrl || null,
          location: input.location, startsAt: input.startsAt, endsAt: input.endsAt, capacity: input.capacity,
          registrationUrl: input.registrationUrl === undefined ? undefined : input.registrationUrl || null,
          registrationClosesAt: input.registrationClosesAt,
          eligibleFaculties: input.eligibleFaculties ? [...new Set(input.eligibleFaculties)] : undefined,
          eligibleYears: input.eligibleYears ? [...new Set(input.eligibleYears)].sort() : undefined,
          verifiedOnly: input.verifiedOnly, approvalMode: input.approvalMode, waitlistEnabled: input.waitlistEnabled,
          eligibleMemberTypes: input.eligibleMemberTypes ? [...new Set(input.eligibleMemberTypes)] : undefined,
          allowedEmails: input.allowedEmails ? emailList(input.allowedEmails) : undefined,
          registrationOpensAt: input.registrationOpensAt, registrationMode: input.registrationMode, formRequired: input.formRequired,
          isOnline: input.isOnline, contactInfo: input.contactInfo === undefined ? undefined : input.contactInfo || null,
          // เวลาเปลี่ยน → ส่งแจ้งเตือนใกล้เริ่มใหม่
          remindedAt: timeChanged ? null : undefined,
        },
      });
      // ที่นั่งเพิ่ม → เลื่อนคิวรอขึ้นมาตามลำดับ
      const free = capacity === null ? Infinity : capacity - e.registeredCount;
      if (free > 0) await this.promoteWaitlist(tx, { ...e, title: input.title ?? e.title }, free);
      const mode = input.registrationMode ?? e.registrationMode;
      const url = input.registrationUrl === undefined ? e.registrationUrl : input.registrationUrl || null;
      if (mode !== 'TEMBO' && !url) throw new BadRequestException(bi('Add the registration form link', 'ใส่ลิงก์ฟอร์มลงทะเบียน'));
      const opens = input.registrationOpensAt === undefined ? e.registrationOpensAt : input.registrationOpensAt;
      if (opens && opens >= startsAt) throw new BadRequestException(bi('Registration must open before the event starts', 'ต้องเปิดรับสมัครก่อนกิจกรรมเริ่ม'));
      if (opens && closes && opens >= closes) throw new BadRequestException(bi('Registration must open before it closes', 'วันเปิดรับสมัครต้องก่อนวันปิดรับ'));
      if (e.status === 'PUBLISHED' && (timeChanged || placeChanged)) {
        const regs = await tx.eventRegistration.findMany({ where: { eventId: id, status: { in: [...ACTIVE] } }, select: { userId: true } });
        const what = [timeChanged ? fmtDMYTime(startsAt) : null, placeChanged ? input.location : null].filter(Boolean).join(' · ');
        await this.notifications.notify(tx, regs.map((r) => r.userId),
          { type: 'EVENT_UPDATED', title: bi('An event you joined was updated', 'กิจกรรมที่คุณลงทะเบียนมีการเปลี่ยนแปลง'), body: bi(`"${input.title ?? e.title}" · now ${what}`, `"${input.title ?? e.title}" · เปลี่ยนเป็น ${what}`), link: `/events/${id}` });
      }
    });
    return this.detail(id, { id: userId, role: 'MEMBER' });
  }

  /** เลื่อนคิวรอขึ้นมาไม่เกิน n คน (ตามลำดับที่สมัคร) แล้วแจ้งเตือน — ต้องล็อกแถว Event แล้ว */
  private async promoteWaitlist(tx: Tx, e: { id: string; title: string; status: string; endsAt: Date }, n: number) {
    if (e.status !== 'PUBLISHED' || e.endsAt <= new Date() || n <= 0) return 0;
    const next = await tx.eventRegistration.findMany({ where: { eventId: e.id, status: 'WAITLISTED' }, orderBy: { createdAt: 'asc' }, take: Number.isFinite(n) ? n : undefined });
    if (!next.length) return 0;
    await tx.eventRegistration.updateMany({ where: { id: { in: next.map((r) => r.id) } }, data: { status: 'REGISTERED', decidedAt: new Date() } });
    await tx.event.update({ where: { id: e.id }, data: { registeredCount: { increment: next.length } } });
    await this.notifications.notify(tx, next.map((r) => r.userId),
      { type: 'WAITLIST_PROMOTED', title: bi('You got a spot!', 'ได้ที่นั่งแล้ว!'), body: bi(`You moved from the waitlist to registered for "${e.title}"`, `คุณเลื่อนจากคิวรอเป็นผู้ลงทะเบียน "${e.title}"`), link: `/events/${e.id}` });
    return next.length;
  }

  /** ผู้จัดตัดสินผู้สมัคร: อนุมัติ / ปฏิเสธ (พร้อมเหตุผล) / ย้ายเข้าคิวรอ — แจ้งผู้สมัครทุกครั้ง */
  async decide(userId: string, id: string, regId: string, input: RegistrationDecisionInput) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can manage registrations', 'เฉพาะผู้จัดที่จัดการผู้สมัครได้'));
      if (e.status !== 'PUBLISHED' || e.endsAt <= new Date()) throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      const reg = await tx.eventRegistration.findFirst({ where: { id: regId, eventId: id } });
      if (!reg || reg.status === 'CANCELLED') throw new NotFoundException(bi('Registration not found', 'ไม่พบผู้สมัคร'));
      if (reg.checkedInAt) throw new BadRequestException(bi('This person has already checked in', 'ผู้สมัครคนนี้เช็กอินแล้ว'));
      const target = input.action === 'approve' ? 'REGISTERED' : input.action === 'reject' ? 'REJECTED' : 'WAITLISTED';
      if (reg.status === target) return;
      if (target === 'REGISTERED' && e.capacity !== null && e.registeredCount >= e.capacity) {
        throw new BadRequestException(bi('The event is full. Move this person to the waitlist, or raise the capacity.', 'กิจกรรมเต็มแล้ว ย้ายเข้าคิวรอ หรือเพิ่มจำนวนที่รับก่อน'));
      }
      await tx.eventRegistration.update({
        where: { id: reg.id },
        data: { status: target, decidedAt: new Date(), rejectReason: target === 'REJECTED' ? input.reason || null : null },
      });
      const delta = (target === 'REGISTERED' ? 1 : 0) - (reg.status === 'REGISTERED' ? 1 : 0);
      if (delta) await tx.event.update({ where: { id }, data: { registeredCount: { increment: delta } } });
      const link = `/events/${id}`;
      await this.notifications.notify(tx, [reg.userId], target === 'REGISTERED'
        ? { type: 'REGISTRATION_APPROVED', title: bi('Registration approved', 'ผู้จัดอนุมัติการสมัครแล้ว'), body: bi(`See you at "${e.title}" · ${fmtDMYTime(e.startsAt)}`, `พบกันที่ "${e.title}" · ${fmtDMYTime(e.startsAt)}`), link }
        : target === 'REJECTED'
          ? { type: 'REGISTRATION_REJECTED', title: bi('Registration not approved', 'ผู้จัดไม่อนุมัติการสมัคร'), body: bi(`"${e.title}"${input.reason ? ` — ${input.reason}` : ''}`, `"${e.title}"${input.reason ? ` — ${input.reason}` : ''}`), link }
          : { type: 'REGISTRATION_WAITLISTED', title: bi('You are on the waitlist', 'คุณอยู่ในคิวรอ'), body: bi(`"${e.title}" · we will tell you if a spot opens`, `"${e.title}" · ถ้ามีที่ว่างจะแจ้งให้ทราบ`), link });
      // ที่ว่างเพิ่มจากการปฏิเสธ/ย้ายคนที่อนุมัติแล้ว → เลื่อนคิวรอคนอื่นขึ้นมา
      if (delta < 0) {
        const fresh = await tx.event.findUniqueOrThrow({ where: { id }, select: { registeredCount: true } });
        const free = e.capacity === null ? 0 : e.capacity - fresh.registeredCount;
        if (free > 0) {
          const next = await tx.eventRegistration.findFirst({ where: { eventId: id, status: 'WAITLISTED', id: { not: reg.id } }, orderBy: { createdAt: 'asc' } });
          if (next) {
            await tx.eventRegistration.update({ where: { id: next.id }, data: { status: 'REGISTERED', decidedAt: new Date() } });
            await tx.event.update({ where: { id }, data: { registeredCount: { increment: 1 } } });
            await this.notifications.notify(tx, [next.userId], { type: 'WAITLIST_PROMOTED', title: bi('You got a spot!', 'ได้ที่นั่งแล้ว!'), body: bi(`You moved from the waitlist to registered for "${e.title}"`, `คุณเลื่อนจากคิวรอเป็นผู้ลงทะเบียน "${e.title}"`), link });
          }
        }
      }
    });
    return this.attendees(id, { id: userId, role: 'MEMBER' });
  }

  /** ผู้จัดตั้งค่าเช็กอิน: เปิด/ปิด · ช่วงเวลา · QR แบบเปลี่ยนทุกนาที/คงที่ (แก้ได้ระหว่างงาน) */
  async checkInSettings(userId: string, id: string, input: CheckInSettingsInput) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can change check-in', 'เฉพาะผู้จัดที่ตั้งค่าเช็กอินได้'));
      if (e.status !== 'PUBLISHED' && e.status !== 'PENDING_REVIEW') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      const d = defaultWindow(e);
      const opensAt = input.opensAt === undefined ? e.checkInOpensAt : input.opensAt;
      const closesAt = input.closesAt === undefined ? e.checkInClosesAt : input.closesAt;
      const o = opensAt ?? d.opensAt;
      const c = closesAt ?? d.closesAt;
      if (c <= o) throw new BadRequestException(bi('Check-in must close after it opens', 'เวลาปิดเช็กอินต้องหลังเวลาเปิด'));
      if (o.getTime() < e.startsAt.getTime() - 24 * 60 * MIN) throw new BadRequestException(bi('Check-in can open at most 24 hours before the event', 'เปิดเช็กอินได้เร็วสุด 24 ชั่วโมงก่อนเริ่มงาน'));
      if (c > d.closesAt) throw new BadRequestException(bi(`Check-in must close within ${EVENT_RULES.CHECKIN_CLOSES_AFTER_MIN / 60} hours after the event ends`, `ต้องปิดเช็กอินภายใน ${EVENT_RULES.CHECKIN_CLOSES_AFTER_MIN / 60} ชั่วโมงหลังจบงาน`));
      await tx.event.update({ where: { id }, data: { checkInEnabled: input.enabled, checkInOpensAt: input.opensAt, checkInClosesAt: input.closesAt, checkInQrMode: input.qrMode } });
    });
    return this.checkInCode(userId, id);
  }

  async hide(userId: string, id: string) {
    const e = await this.prisma.event.findUnique({ where: { id }, select: { organizerId: true } });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: id, userId } } });
    if (reg && (ACTIVE as readonly string[]).includes(reg.status)) throw new BadRequestException(bi('Cancel your registration before hiding this event', 'ยกเลิกการลงทะเบียนก่อน จึงจะซ่อนกิจกรรมนี้ได้'));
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

  /** QR แบบคงที่: รหัส 8 ตัวของกิจกรรมนี้ (ใช้กับกิจกรรมอื่นไม่ได้ เพราะผูกกับ secret และ id ของกิจกรรม) */
  private staticCode(secret: string, eventId: string) {
    const mac = createHmac('sha256', secret).update(`${eventId}:static`).digest();
    let code = '';
    for (let i = 0; i < 8; i++) code += CODE_ALPHABET[mac[i] % CODE_ALPHABET.length];
    return code;
  }

  /** ผู้จัด: QR เช็กอิน — แบบเปลี่ยนทุกนาทีเปิดได้เฉพาะในช่วงเช็กอิน · แบบคงที่ดาวน์โหลดไปพิมพ์ล่วงหน้าได้ */
  async checkInCode(userId: string, id: string): Promise<CheckInCodeResponse> {
    const e = await this.prisma.event.findUnique({ where: { id } });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    if (e.organizerId !== userId) throw new ForbiddenException(bi('Only the organizer can open the check-in code', 'เฉพาะผู้จัดที่เปิดรหัสเช็กอินได้'));
    if (e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
    const w = checkInWindow(e);
    const now = Date.now();
    const windowOpen = e.checkInEnabled && now >= w.opensAt.getTime() && now <= w.closesAt.getTime();
    const base = { qrMode: e.checkInQrMode, windowOpen, enabled: e.checkInEnabled, opensAt: w.opensAt.toISOString(), closesAt: w.closesAt.toISOString() };
    if (e.checkInQrMode === 'STATIC') {
      const code = this.staticCode(e.checkInSecret, e.id);
      return { ...base, code, expiresInSec: null, checkInUrl: `${config.webOrigin}/events/${e.id}/checkin?code=${code}` };
    }
    // แบบเปลี่ยนทุกนาที: ไม่ออกรหัสนอกช่วงเช็กอิน
    if (!windowOpen) return { ...base, code: '', expiresInSec: null, checkInUrl: '' };
    const code = this.codeFor(e.checkInSecret, e.id, this.slot(now));
    const period = EVENT_RULES.CHECKIN_CODE_SECONDS;
    return { ...base, code, expiresInSec: period - Math.floor((now / 1000) % period), checkInUrl: `${config.webOrigin}/events/${e.id}/checkin?code=${code}` };
  }

  private codeMatches(e: { checkInSecret: string; id: string; checkInQrMode: string }, input: string) {
    const given = Buffer.from(input);
    const same = (code: string) => { const x = Buffer.from(code); return x.length === given.length && timingSafeEqual(x, given); };
    if (e.checkInQrMode === 'STATIC') return same(this.staticCode(e.checkInSecret, e.id));
    const s = this.slot();
    return [s, s - 1].some((slot) => same(this.codeFor(e.checkInSecret, e.id, slot)));
  }

  /**
   * เช็กอิน: ต้องล็อกอิน · ลงทะเบียนและได้รับอนุมัติ · QR ของกิจกรรมนี้ · อยู่ในช่วงเวลา · ยังไม่เคยเช็กอิน
   * รางวัลจ่ายจาก Escrow ครั้งเดียวต่อคน (idempotencyKey กันจ่ายซ้ำ) — ผู้ใช้เพิ่มเหรียญเองไม่ได้
   */
  /** ช่วงสแกนรอบสอง (อยู่จนจบงาน): ตั้งแต่ 30 นาทีก่อนจบ จนปิดช่วงเช็กอิน */
  private completionOpensAt(e: { endsAt: Date }) {
    return new Date(e.endsAt.getTime() - EVENT_RULES.COMPLETION_OPENS_BEFORE_END_MIN * MIN);
  }

  /**
   * เช็กอิน: ต้องล็อกอิน · ลงทะเบียนและได้รับอนุมัติ · QR ของกิจกรรมนี้ · อยู่ในช่วงเวลา · ยังไม่เคยเช็กอิน
   * รางวัลจ่ายจาก Escrow ครั้งเดียวต่อคน (idempotencyKey กันจ่ายซ้ำ) — ผู้ใช้เพิ่มเหรียญเองไม่ได้
   * กิจกรรมที่มีรางวัลอยู่จนจบงาน: สแกนอีกครั้งช่วงท้ายงาน → รับรางวัลส่วนที่สอง
   */
  async checkIn(userId: string, id: string, code: string): Promise<CheckInResponse> {
    return this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      if (!e.checkInEnabled) throw new BadRequestException(bi('The organizer has turned check-in off', 'ผู้จัดปิดการเช็กอินอยู่'));
      this.assertWindow(e);
      if (!this.codeMatches(e, code)) throw new BadRequestException(e.checkInQrMode === 'STATIC'
        ? bi('This QR code is not for this event', 'QR นี้ไม่ใช่ของกิจกรรมนี้')
        : bi('The check-in code is invalid or expired. Please scan the QR again.', 'รหัสเช็กอินไม่ถูกต้องหรือหมดอายุ ให้สแกน QR ใหม่อีกครั้ง'));
      const reg = await this.approvedReg(tx, id, userId, false);
      if (reg.checkedInAt) return this.complete(tx, e, reg);
      return this.markCheckedIn(tx, e, reg, null);
    });
  }

  /** ผู้จัดเช็กอินให้แทน (เช่น ผู้เข้าร่วมโทรศัพท์แบตหมด) — ได้รางวัลเหมือนสแกนเอง */
  async checkInByOrganizer(organizerId: string, id: string, regId: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== organizerId) throw new ForbiddenException(bi('Only the organizer can check people in', 'เฉพาะผู้จัดที่เช็กอินให้ได้'));
      if (e.status !== 'PUBLISHED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      this.assertWindow(e);
      const found = await tx.eventRegistration.findFirst({ where: { id: regId, eventId: id } });
      if (!found) throw new NotFoundException(bi('Registration not found', 'ไม่พบผู้สมัคร'));
      const reg = await this.approvedReg(tx, id, found.userId, true);
      if (reg.checkedInAt) throw new ConflictException(bi('This person has already checked in', 'ผู้เข้าร่วมคนนี้เช็กอินแล้ว'));
      await this.markCheckedIn(tx, e, reg, organizerId);
      await this.notifications.notify(tx, [reg.userId], {
        type: 'EVENT_REGISTERED', title: bi('Checked in by the organizer', 'ผู้จัดเช็กอินให้แล้ว'),
        body: bi(`"${e.title}"${e.rewardPerCheckIn > 0 ? ' · check your Coin' : ''}`, `"${e.title}"${e.rewardPerCheckIn > 0 ? ' · ดูเหรียญที่ได้รับในกระเป๋า' : ''}`), link: `/events/${id}`,
      });
    });
    return this.attendees(id, { id: organizerId, role: 'MEMBER' });
  }

  private assertWindow(e: { startsAt: Date; endsAt: Date; checkInOpensAt: Date | null; checkInClosesAt: Date | null }) {
    const w = checkInWindow(e);
    const now = new Date();
    if (now < w.opensAt) throw new BadRequestException(bi(`Check-in opens ${fmtDMYTime(w.opensAt)}`, `ยังไม่ถึงเวลาเช็กอิน (เปิด ${fmtDMYTime(w.opensAt)})`));
    if (now > w.closesAt) throw new BadRequestException(bi('Check-in has closed', 'หมดช่วงเช็กอินแล้ว'));
  }

  private async approvedReg(tx: Tx, eventId: string, userId: string, byOrganizer: boolean) {
    const reg = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId, userId } } });
    const you = (en: string, th: string, enO: string, thO: string) => byOrganizer ? bi(enO, thO) : bi(en, th);
    if (!reg || reg.status === 'CANCELLED') throw new BadRequestException(you('You are not registered for this event', 'คุณยังไม่ได้ลงทะเบียนกิจกรรมนี้', 'This person is not registered', 'ผู้สมัครคนนี้ไม่ได้ลงทะเบียนแล้ว'));
    if (reg.status === 'PENDING') throw new BadRequestException(you('Your registration is still waiting for the organizer’s approval', 'การสมัครของคุณยังรอผู้จัดอนุมัติ', 'Approve this person first', 'อนุมัติผู้สมัครคนนี้ก่อน'));
    if (reg.status === 'REJECTED') throw new BadRequestException(you('Your registration was not approved', 'การสมัครของคุณไม่ได้รับการอนุมัติ', 'This person was declined', 'ผู้สมัครคนนี้ถูกปฏิเสธแล้ว'));
    if (reg.status === 'WAITLISTED') throw new BadRequestException(you('You are still on the waitlist and cannot check in yet', 'คุณยังอยู่ในคิวรอ ยังเช็กอินไม่ได้', 'This person is on the waitlist', 'ผู้สมัครคนนี้ยังอยู่ในคิวรอ'));
    return reg;
  }

  private async markCheckedIn(tx: Tx, e: Awaited<ReturnType<EventsService['lock']>>, reg: { id: string; userId: string }, byId: string | null): Promise<CheckInResponse> {
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: reg.userId } });
    let reward = 0;
    let note: string | null = null;
    if (e.rewardPerCheckIn > 0 && e.rewardMode === 'RANDOM') {
      note = bi(`You’re in the lucky draw: ${e.rewardSlots} people will get +${e.rewardPerCheckIn} Coin after the event`, `คุณมีสิทธิ์ลุ้นรางวัลแล้ว · หลังงานจบจะสุ่ม ${e.rewardSlots} คน รับคนละ ${e.rewardPerCheckIn} เหรียญ`);
    } else if (e.rewardPerCheckIn > 0) {
      if (e.rewardedCount >= e.rewardSlots || e.escrowWallet.balance < e.rewardPerCheckIn) note = bi('Checked in, but this event has run out of reward Coin', 'เช็กอินแล้ว แต่เหรียญรางวัลของงานนี้หมดแล้ว');
      else {
        await this.ledger.post(tx, {
          type: 'EVENT_REWARD', idempotencyKey: `event:${e.id}:checkin:${reg.userId}`, memo: bi(`Check-in reward for event "${e.title}"`, `รางวัลเช็กอินกิจกรรม "${e.title}"`),
          entries: [{ walletId: e.escrowWalletId, delta: -e.rewardPerCheckIn }, { walletId: wallet.id, delta: e.rewardPerCheckIn }],
        });
        reward = e.rewardPerCheckIn;
        if (e.completionReward > 0) note = bi(`Scan the QR again from ${fmtDMYTime(this.completionOpensAt(e))} to get +${e.completionReward} Coin for staying to the end`, `สแกน QR อีกครั้งตั้งแต่ ${fmtDMYTime(this.completionOpensAt(e))} รับเพิ่ม ${e.completionReward} เหรียญ เมื่ออยู่จนจบงาน`);
      }
    }
    const updated = await tx.eventRegistration.update({ where: { id: reg.id }, data: { checkedInAt: new Date(), reward, checkedInById: byId } });
    await tx.event.update({ where: { id: e.id }, data: { checkedInCount: { increment: 1 }, ...(reward ? { rewardedCount: { increment: 1 } } : {}) } });
    const after = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id }, select: { balance: true } });
    return { checkedInAt: updated.checkedInAt!.toISOString(), reward, balance: after.balance, note };
  }

  /**
   * สุ่มผู้โชคดี (RANDOM): สุ่มจากผู้ที่ลงทะเบียนผ่านและเช็กอินสำเร็จเท่านั้น · ทำครั้งเดียว (rewardDrawnAt) · จ่ายจาก Escrow
   * ผู้จัดกดสุ่มเองได้หลังงานจบ หรือระบบสุ่มให้ตอนปิดงาน
   */
  async draw(organizerId: string, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const e = await this.lock(tx, id);
      if (e.organizerId !== organizerId) throw new ForbiddenException(bi('Only the organizer can draw winners', 'เฉพาะผู้จัดที่สุ่มผู้โชคดีได้'));
      if (e.rewardMode !== 'RANDOM' || e.rewardPerCheckIn <= 0) throw new BadRequestException(bi('This event doesn’t use a lucky draw', 'กิจกรรมนี้ไม่ได้แจกแบบสุ่ม'));
      if (e.rewardDrawnAt) throw new ConflictException(bi('Winners have already been drawn', 'สุ่มผู้โชคดีไปแล้ว'));
      if (e.status !== 'PUBLISHED' && e.status !== 'ENDED') throw new BadRequestException(bi('This event is not open', 'กิจกรรมนี้ไม่ได้เปิดอยู่'));
      if (e.endsAt > new Date()) throw new BadRequestException(bi(`You can draw after the event ends (${fmtDMYTime(e.endsAt)})`, `สุ่มได้หลังงานจบ (${fmtDMYTime(e.endsAt)})`));
      await this.drawLocked(tx, e);
    });
    return this.attendees(id, { id: organizerId, role: 'MEMBER' });
  }

  /** ต้องล็อกแถว Event แล้ว */
  private async drawLocked(tx: Tx, e: Awaited<ReturnType<EventsService['lock']>>) {
    if (e.rewardMode !== 'RANDOM' || e.rewardPerCheckIn <= 0 || e.rewardDrawnAt) return;
    const pool = await tx.eventRegistration.findMany({ where: { eventId: e.id, status: 'REGISTERED', checkedInAt: { not: null } }, select: { id: true, userId: true }, orderBy: { id: 'asc' } });
    // Fisher–Yates ด้วยตัวสุ่มเข้ารหัส
    for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const escrow = await tx.wallet.findUniqueOrThrow({ where: { id: e.escrowWalletId }, select: { balance: true } });
    const n = Math.min(e.rewardSlots, pool.length, Math.floor(escrow.balance / e.rewardPerCheckIn));
    const winners = pool.slice(0, n);
    for (const w of winners) {
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: w.userId } });
      await this.ledger.post(tx, {
        type: 'EVENT_REWARD', idempotencyKey: `event:${e.id}:draw:${w.userId}`, memo: bi(`Lucky draw winner: "${e.title}"`, `ได้รับรางวัลจากการสุ่ม กิจกรรม "${e.title}"`),
        entries: [{ walletId: e.escrowWalletId, delta: -e.rewardPerCheckIn }, { walletId: wallet.id, delta: e.rewardPerCheckIn }],
      });
      await tx.eventRegistration.update({ where: { id: w.id }, data: { reward: e.rewardPerCheckIn } });
    }
    await tx.event.update({ where: { id: e.id }, data: { rewardDrawnAt: new Date(), rewardedCount: winners.length } });
    const won = new Set(winners.map((w) => w.userId));
    await this.notifications.notify(tx, [...won], { type: 'EVENT_REGISTERED', title: bi('You won the lucky draw!', 'คุณได้รับรางวัลจากการสุ่ม!'), body: bi(`"${e.title}" · +${e.rewardPerCheckIn} Coin`, `"${e.title}" · +${e.rewardPerCheckIn} เหรียญ`), link: `/events/${e.id}` });
    const lost = pool.filter((p) => !won.has(p.userId)).map((p) => p.userId);
    if (lost.length) await this.notifications.notify(tx, lost, { type: 'EVENT_REGISTERED', title: bi('Lucky draw results are out', 'ประกาศผลสุ่มรางวัลแล้ว'), body: bi(`"${e.title}" · not this time, thanks for joining`, `"${e.title}" · ครั้งนี้ยังไม่ได้รับรางวัล ขอบคุณที่เข้าร่วม`), link: `/events/${e.id}` });
  }

  /** สแกนรอบสอง: รางวัลอยู่จนจบงาน (เฉพาะคนที่ได้รางวัลเช็กอิน — สำรองเหรียญไว้ให้แล้ว) */
  private async complete(tx: Tx, e: Awaited<ReturnType<EventsService['lock']>>, reg: { id: string; userId: string; checkedInAt: Date | null; reward: number; completedAt: Date | null }): Promise<CheckInResponse> {
    if (e.completionReward <= 0 || reg.reward <= 0) throw new ConflictException(bi('You have already checked in', 'คุณเช็กอินไปแล้ว'));
    if (reg.completedAt) throw new ConflictException(bi('You already got the reward for staying to the end', 'คุณรับรางวัลอยู่จนจบงานไปแล้ว'));
    const opens = this.completionOpensAt(e);
    if (new Date() < opens) throw new ConflictException(bi(`You have already checked in. Scan again from ${fmtDMYTime(opens)} to get the stay-to-the-end reward.`, `คุณเช็กอินแล้ว · สแกนอีกครั้งตั้งแต่ ${fmtDMYTime(opens)} เพื่อรับรางวัลอยู่จนจบงาน`));
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: reg.userId } });
    const pay = Math.min(e.completionReward, e.escrowWallet.balance);
    if (pay > 0) await this.ledger.post(tx, {
      type: 'EVENT_REWARD', idempotencyKey: `event:${e.id}:complete:${reg.userId}`, memo: bi(`Stayed to the end of "${e.title}"`, `อยู่ร่วมจนจบกิจกรรม "${e.title}"`),
      entries: [{ walletId: e.escrowWalletId, delta: -pay }, { walletId: wallet.id, delta: pay }],
    });
    await tx.eventRegistration.update({ where: { id: reg.id }, data: { completedAt: new Date(), completionPaid: pay } });
    const after = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id }, select: { balance: true } });
    return { checkedInAt: reg.checkedInAt!.toISOString(), reward: pay, balance: after.balance, note: pay ? null : bi('This event has run out of reward Coin', 'เหรียญรางวัลของงานนี้หมดแล้ว'), completion: true };
  }

  // ───────────── อ่าน ─────────────

  private summary(e: EventRow, viewerId: string): EventSummary {
    const mine = e.registrations[0];
    const myStatus = mine?.status ?? null;
    return {
      id: e.id, title: e.title, hostName: e.hostName, category: e.category, categoryOther: e.categoryOther, rewardMode: e.rewardMode, tags: e.tags, coverUrl: e.coverUrl,
      location: e.location, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(),
      capacity: e.capacity, registeredCount: e.registeredCount,
      isFull: e.capacity !== null && e.registeredCount >= e.capacity,
      rewardPerCheckIn: e.rewardPerCheckIn,
      rewardsLeft: e.rewardPerCheckIn > 0 ? Math.max(0, Math.min(e.rewardSlots - e.rewardedCount, Math.floor(e.escrowWallet.balance / (e.rewardPerCheckIn + e.completionReward)))) : 0,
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
      phase: phaseOf(e),
      verifiedOnly: e.verifiedOnly,
      eligibleMemberTypes: e.eligibleMemberTypes,
      restrictedToList: e.allowedEmails.length > 0,
      completionReward: e.completionReward,
      approvalMode: e.approvalMode,
      registrationMode: e.registrationMode,
      formRequired: e.formRequired,
      waitlistEnabled: e.waitlistEnabled,
      registrationOpensAt: e.registrationOpensAt?.toISOString() ?? null,
      isOnline: e.isOnline,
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
    return rows.filter((e) => !me || e.registrations.some((r) => (ACTIVE as readonly string[]).includes(r.status)) || eligible(e, me)).map((e) => this.summary(e, viewerId));
  }

  /**
   * หน้าค้นหา: ชื่อ/ผู้จัด/สถานที่/รายละเอียด/แท็ก · ประเภท · แท็ก · ช่วงวันที่ · สถานที่ · สถานะการลงทะเบียน
   * เฉพาะกิจกรรมที่เผยแพร่และยังไม่จบ ที่ผู้ดูมีสิทธิ์เห็น
   */
  async search(viewerId: string, o: { q?: string; category?: string; tag?: string; from?: Date; to?: Date; location?: string; reg?: string; sort?: string }): Promise<EventSummary[]> {
    const term = o.q?.trim().slice(0, 100);
    const where: Prisma.EventWhereInput = {
      status: 'PUBLISHED', endsAt: { gt: new Date() }, hides: { none: { userId: viewerId } },
      AND: [
        ...(term ? [{ OR: [...['title', 'hostName', 'location', 'description', 'categoryOther'].map((f) => ({ [f]: { contains: term, mode: 'insensitive' } })), { tags: { has: term } }] }] : []),
        ...(o.from ? [{ endsAt: { gte: o.from } }] : []),
        ...(o.to ? [{ startsAt: { lt: o.to } }] : []),
      ],
      ...((EVENT_CATEGORIES as readonly string[]).includes(o.category ?? '') ? { category: o.category as EventCategory } : {}),
      ...(o.tag ? { tags: { has: o.tag } } : {}),
      ...(o.location?.trim() ? { location: { contains: o.location.trim().slice(0, 100), mode: 'insensitive' } } : {}),
    };
    const orderBy: Prisma.EventOrderByWithRelationInput = o.sort === 'new' ? { createdAt: 'desc' } : o.sort === 'popular' ? { registeredCount: 'desc' } : { startsAt: 'asc' };
    const rows = await this.prisma.event.findMany({ where, orderBy, take: 80, include: eventInclude(viewerId) });
    const me = await this.viewer(this.prisma, viewerId);
    let list = rows.filter((e) => e.registrations.some((r) => (ACTIVE as readonly string[]).includes(r.status)) || eligible(e, me)).map((e) => this.summary(e, viewerId));
    if (o.reg === 'open') list = list.filter((e) => !e.isFull && !e.registrationClosed && (!e.registrationOpensAt || Date.parse(e.registrationOpensAt) <= Date.now()));
    else if (o.reg === 'full') list = list.filter((e) => e.isFull);
    else if (o.reg === 'closed') list = list.filter((e) => e.registrationClosed);
    else if (o.reg === 'upcoming') list = list.filter((e) => !!e.registrationOpensAt && Date.parse(e.registrationOpensAt) > Date.now());
    return list.slice(0, 60);
  }

  async detail(id: string, viewer: AuthUser): Promise<EventDetail> {
    const e = await this.prisma.event.findUnique({
      where: { id },
      include: { ...eventInclude(viewer.id), organizer: { select: { cmuVerifiedAt: true } } },
    });
    if (!e) throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));
    const isOrganizer = e.organizerId === viewer.id;
    if ((e.status === 'PENDING_REVIEW' || e.status === 'REJECTED') && !isOrganizer && viewer.role !== 'ADMIN') throw new NotFoundException(bi('Event not found', 'ไม่พบกิจกรรม'));

    const counts = isOrganizer || viewer.role === 'ADMIN'
      ? await this.prisma.eventRegistration.groupBy({ by: ['status'], where: { eventId: id, status: { in: ['PENDING', 'REJECTED'] } }, _count: true })
      : null;
    const countOf = (st: string) => counts ? counts.find((c) => c.status === st)?._count ?? 0 : null;
    const [recent, waitlistCount, hidden] = await Promise.all([
      this.prisma.eventRegistration.findMany({
        where: { eventId: id, status: 'REGISTERED' }, orderBy: { createdAt: 'desc' }, take: 3,
        include: { user: { select: { displayName: true } } },
      }),
      this.prisma.eventRegistration.count({ where: { eventId: id, status: 'WAITLISTED' } }),
      this.prisma.eventHide.findUnique({ where: { eventId_userId: { eventId: id, userId: viewer.id } } }),
    ]);
    const mine = e.registrations[0] as (typeof e.registrations)[number] | undefined;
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
      myReward: (mine?.reward ?? 0) + (mine?.completionPaid ?? 0),
      hidden: !!hidden,
      checkInOpen: e.status === 'PUBLISHED' && e.checkInEnabled && now >= w.opensAt && now <= w.closesAt,
      checkInOpensAt: w.opensAt.toISOString(),
      checkInClosesAt: w.closesAt.toISOString(),
      registerBlockedReason: this.registerBlockedReason(e, viewer.id, await this.viewer(this.prisma, viewer.id)),
      postFee: e.postFee,
      subsidyStatus: e.subsidyStatus, subsidyAmount: e.subsidyAmount, subsidyNote: e.subsidyNote,
      escrowBalance: isOrganizer || viewer.role === 'ADMIN' ? e.escrowWallet.balance : null,
      rewardSlots: e.rewardSlots,
      rewardedCount: e.rewardedCount,
      reviewNote: isOrganizer || viewer.role === 'ADMIN' ? e.reviewNote : null,
      contactInfo: e.contactInfo,
      myRejectReason: mine?.status === 'REJECTED' ? mine.rejectReason ?? null : null,
      checkInEnabled: e.checkInEnabled,
      checkInQrMode: e.checkInQrMode,
      checkInCustomWindow: !!(e.checkInOpensAt || e.checkInClosesAt),
      pendingCount: countOf('PENDING'),
      rejectedCount: countOf('REJECTED'),
      allowedEmails: isOrganizer || viewer.role === 'ADMIN' ? e.allowedEmails : [],
      completionOpensAt: this.completionOpensAt(e).toISOString(),
      myCompleted: !!mine?.completedAt,
      rewardDrawnAt: e.rewardDrawnAt?.toISOString() ?? null,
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
      include: { user: { select: { displayName: true, faculty: true, studyYear: true, email: true, cmuEmail: true, cmuVerifiedAt: true } } },
    });
    return rows.map((r) => ({
      id: r.id, name: r.user.displayName, email: r.user.cmuEmail ?? r.user.email, faculty: r.user.faculty, studyYear: r.user.studyYear,
      verified: !!r.user.cmuVerifiedAt, status: r.status,
      checkedInAt: r.checkedInAt?.toISOString() ?? null, registeredAt: r.createdAt.toISOString(),
      reward: r.reward + r.completionPaid, rejectReason: r.rejectReason, decidedAt: r.decidedAt?.toISOString() ?? null,
      checkedInByOrganizer: !!r.checkedInById, completedAt: r.completedAt?.toISOString() ?? null, completionPaid: r.completionPaid,
    }));
  }
}

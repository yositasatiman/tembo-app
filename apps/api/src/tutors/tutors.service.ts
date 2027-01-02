import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, SYSTEM_WALLETS } from '@tembo/db';
import {
  availabilitySchema, bi, BookingOutcome, pick, CreateBookingInput, CreateTutorPostInput, fmtDMYTime, REVIEW_TAGS, ReviewTag, TUTOR_RULES,
  TUTOR_SUBJECT_LABEL, inferTutorSubject, tutorBookingDeposit, tutorFee, type TutorPaymentLine, type TutorPaymentStatus, type AdminTutorPostItem, TutorBoard, TutorBookingItem, TutorPerson, TutorPostDetail, TutorPostSummary, tutorPrice,
  TutorReviewInput, TutorSlot, TutorSubject, UpdateTutorPostInput, type Availability, type BookingPhase,
} from '@tembo/shared';
import { LedgerService, Tx } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications';
import { PrismaService } from '../prisma/prisma.service';
import { PolicyService } from '../policy/policy';

const BKK = 7 * 3_600_000;
const HOUR = 3_600_000;
const NOT_FOUND = bi('Tutor post not found', 'ไม่พบโพสต์ติวเตอร์');
const BOOKING_NOT_FOUND = bi('Booking not found', 'ไม่พบการจอง');
const personSelect = { id: true, displayName: true, faculty: true, studyYear: true, cmuVerifiedAt: true } as const;
const postInclude = { tutor: { select: personSelect } } as const;
type PostRow = Prisma.TutorPostGetPayload<{ include: typeof postInclude }>;
const bookingInclude = { post: { select: { id: true, topic: true, subject: true, place: true } }, tutor: { select: personSelect }, learner: { select: personSelect }, review: { select: { id: true } } } as const;
type BookingRow = Prisma.TutorBookingGetPayload<{ include: typeof bookingInclude }>;
type Busy = { startsAt: Date; endsAt: Date }[];

export interface TutorListQuery { filter?: 'all' | 'mytutor' | 'board' | 'saved'; q?: string; subject?: string; mode?: string; maxPrice?: number; minPrice?: number; faculty?: string; minRating?: number; when?: string; part?: string; sort?: string }

/** วันที่ตามเวลาไทย → เวลาเริ่มวัน (UTC) */
const dayStart = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d) - BKK); };
const dayKeyOf = (d: Date) => new Date(d.getTime() + BKK).toISOString().slice(0, 10);
const minutesOf = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;
type SettleRow = { id: string; learnerId: string; tutorId: string; price: number; deposit: number; paidRemaining: number; feePercent: number; escrowWalletId: string; post: { topic: string } };
/** เหรียญที่อยู่ใน Escrow ของการจอง */
const held = (b: { deposit: number; paidRemaining: number }) => b.deposit + b.paidRemaining;
/** ยอดคงเหลือที่ผู้เรียนยังไม่ได้ชำระ */
const due = (b: { price: number; deposit: number; paidRemaining: number }) => Math.max(0, b.price - b.deposit - b.paidRemaining);
const LEDGER_KIND: Record<string, TutorPaymentLine['kind']> = { TUTOR_DEPOSIT: 'DEPOSIT', TUTOR_BALANCE: 'BALANCE', TUTOR_REFUND: 'REFUND', TUTOR_PAYOUT: 'PAYOUT', PLATFORM_FEE: 'FEE' };

/**
 * ติวเตอร์ + การจอง
 * - ค่าเรียน (บาท) จ่ายกันเองนอกแอป; TEMBO ถือ "มัดจำ" เป็นเหรียญใน Escrow ของแต่ละการจอง
 * - กันจองชนกัน: ล็อก (advisory lock) ตามติวเตอร์และผู้เรียนในธุรกรรม แล้วตรวจเวลาทับซ้อน
 * - สรุปผล: ทั้ง 2 ฝ่ายแจ้งผล → ตรงกันจบทันที / ไม่ตรง → แอดมิน / ไม่มีใครแจ้งใน 48 ชม. → ระบบสรุปให้
 */
@Injectable()
export class TutorsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(TutorsService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly notifications: NotificationsService, private readonly policy: PolicyService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.sweep().catch((e) => this.log.error('tutor sweep failed', e)); }, 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  // ───────────── เวลาว่าง ─────────────

  private person(u: { id: string; displayName: string | null; faculty: string | null; studyYear: number | null; cmuVerifiedAt: Date | null }): TutorPerson {
    return { id: u.id, name: u.displayName || bi('TEMBO member', 'สมาชิก TEMBO'), faculty: u.faculty, studyYear: u.studyYear, verified: !!u.cmuVerifiedAt };
  }

  private async busyOf(tutorIds: string[], now: Date): Promise<Map<string, Busy>> {
    const rows = tutorIds.length ? await this.prisma.tutorBooking.findMany({
      where: { tutorId: { in: tutorIds }, status: { in: ['CONFIRMED', 'DISPUTED'] }, endsAt: { gt: now } },
      select: { tutorId: true, startsAt: true, endsAt: true },
    }) : [];
    const m = new Map<string, Busy>();
    for (const r of rows) m.set(r.tutorId, [...(m.get(r.tutorId) ?? []), r]);
    return m;
  }

  /** ช่องเวลาของวันหนึ่ง (เริ่มทุก 30 นาที ภายในช่วงว่าง และคาบต้องจบในช่วงว่าง) */
  private slotsOn(availability: Availability, key: string, minutes: number, busy: Busy, now: Date): TutorSlot[] {
    const start = dayStart(key);
    const weekday = new Date(start.getTime() + BKK).getUTCDay();
    const earliest = now.getTime() + TUTOR_RULES.MIN_LEAD_HOURS * HOUR;
    const latest = now.getTime() + TUTOR_RULES.MAX_DAYS_AHEAD * 24 * HOUR;
    const seen = new Set<number>();
    const out: TutorSlot[] = [];
    for (const w of availability.filter((x) => x.day === weekday)) {
      for (let m = minutesOf(w.start); m + minutes <= minutesOf(w.end); m += TUTOR_RULES.SLOT_STEP_MINUTES) {
        const s = new Date(start.getTime() + m * 60_000);
        if (seen.has(s.getTime())) continue;
        seen.add(s.getTime());
        const slot = { startsAt: s, endsAt: new Date(s.getTime() + minutes * 60_000) };
        const ok = s.getTime() >= earliest && s.getTime() <= latest && !busy.some((b) => overlaps(b, slot));
        out.push({ startsAt: s.toISOString(), available: ok });
      }
    }
    return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  private nextSlots(post: { availability: unknown; durations: number[] }, busy: Busy, now: Date, count: number, untilDays = 14) {
    const av = this.av(post.availability);
    const minutes = Math.min(...post.durations);
    const out: string[] = [];
    for (let d = 0; d <= untilDays && out.length < count; d++) {
      for (const s of this.slotsOn(av, dayKeyOf(new Date(now.getTime() + d * 24 * HOUR)), minutes, busy, now)) {
        if (s.available) out.push(s.startsAt);
        if (out.length >= count) break;
      }
    }
    return out;
  }

  private av(v: unknown): Availability {
    const r = availabilitySchema.safeParse(v);
    return r.success ? r.data : [];
  }

  // ───────────── โพสต์ ─────────────

  private summary(p: PostRow, viewerId: string, busy: Busy, now: Date, saved = false, admin = false): TutorPostSummary {
    const live = p.open && !p.archivedAt;
    const owner = admin || p.tutorId === viewerId;
    return {
      id: p.id, tutor: this.person(p.tutor), subject: p.subject as TutorSubject, subjectName: p.subjectName ?? p.topic, topic: p.topic, flexibleDuration: p.flexibleDuration, description: p.description, tags: p.tags,
      pricePerHour: p.pricePerHour, mode: p.mode, place: p.place, coverUrl: p.coverUrl, durations: p.durations,
      rating: p.ratingCount ? Math.round((p.ratingSum / p.ratingCount) * 10) / 10 : null, ratingCount: p.ratingCount, bookingCount: p.bookingCount, saved,
      open: p.open && !p.archivedAt, nextSlot: live ? this.nextSlots(p, busy, now, 1)[0] ?? null : null,
      isMine: p.tutorId === viewerId, createdAt: p.createdAt.toISOString(),
      status: p.status, reviewNote: owner ? p.reviewNote : null,
      submittedAt: owner ? p.submittedAt?.toISOString() ?? null : null, reviewedAt: owner ? p.reviewedAt?.toISOString() ?? null : null,
    };
  }

  async list(viewerId: string, q: TutorListQuery, now = new Date()): Promise<TutorPostSummary[]> {
    const filter = q.filter ?? 'all';
    let where: Prisma.TutorPostWhereInput = { archivedAt: null, open: true, status: 'APPROVED' };
    if (filter === 'mytutor') {
      const mine = await this.prisma.tutorBooking.findMany({ where: { learnerId: viewerId }, select: { postId: true }, distinct: ['postId'] });
      where = { id: { in: mine.map((m) => m.postId) }, archivedAt: null, status: 'APPROVED' };
    } else if (filter === 'board') {
      where = { tutorId: viewerId, archivedAt: null };
    } else if (filter === 'saved') {
      const saved = await this.prisma.tutorSave.findMany({ where: { userId: viewerId }, select: { postId: true } });
      where = { id: { in: saved.map((x) => x.postId) }, archivedAt: null, status: 'APPROVED' };
    }
    if (q.subject) where.subject = q.subject;
    if (q.mode === 'ONLINE' || q.mode === 'ONSITE') where.mode = { in: [q.mode, 'BOTH'] };
    if ((q.maxPrice !== undefined && Number.isFinite(q.maxPrice)) || (q.minPrice !== undefined && Number.isFinite(q.minPrice))) {
      where.pricePerHour = { ...(q.maxPrice !== undefined && Number.isFinite(q.maxPrice) ? { lte: q.maxPrice } : {}), ...(q.minPrice !== undefined && Number.isFinite(q.minPrice) ? { gte: q.minPrice } : {}) };
    }
    if (q.faculty) where.tutor = { faculty: q.faculty };
    const term = q.q?.trim();
    if (term) {
      where.OR = [
        { topic: { contains: term, mode: 'insensitive' } }, { subjectName: { contains: term, mode: 'insensitive' } }, { description: { contains: term, mode: 'insensitive' } },
        { tags: { has: term } }, { tutor: { displayName: { contains: term, mode: 'insensitive' } } },
      ];
    }
    const rows = await this.prisma.tutorPost.findMany({ where, include: postInclude, orderBy: { createdAt: 'desc' }, take: 100 });
    const busy = await this.busyOf([...new Set(rows.map((r) => r.tutorId))], now);
    const savedIds = await this.savedIds(viewerId, rows.map((r) => r.id));
    let list = rows.map((p) => ({ p, s: this.summary(p, viewerId, busy.get(p.tutorId) ?? [], now, savedIds.has(p.id)) }));
    if (q.minRating) list = list.filter((x) => (x.s.rating ?? 0) >= q.minRating!);
    if (q.when === 'today' || q.when === 'week' || (q.part && q.part !== 'any')) {
      const days = q.when === 'today' ? 0 : q.when === 'week' ? 6 : 13;
      const inPart = (iso: string) => {
        const h = new Date(new Date(iso).getTime() + BKK).getUTCHours();
        return q.part === 'morning' ? h < 12 : q.part === 'afternoon' ? h >= 12 && h < 17 : q.part === 'evening' ? h >= 17 : true;
      };
      list = list.filter(({ p }) => {
        const b = busy.get(p.tutorId) ?? [];
        const minutes = Math.min(...p.durations);
        for (let d = 0; d <= days; d++) {
          if (this.slotsOn(this.av(p.availability), dayKeyOf(new Date(now.getTime() + d * 24 * HOUR)), minutes, b, now).some((s) => s.available && inPart(s.startsAt))) return true;
        }
        return false;
      });
    }
    const by: Record<string, (a: TutorPostSummary, b: TutorPostSummary) => number> = {
      rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.ratingCount - a.ratingCount,
      popular: (a, b) => b.bookingCount - a.bookingCount,
      price_low: (a, b) => a.pricePerHour - b.pricePerHour,
      price_high: (a, b) => b.pricePerHour - a.pricePerHour,
      soon: (a, b) => (a.nextSlot ?? '9').localeCompare(b.nextSlot ?? '9'),
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    };
    return list.map((x) => x.s).sort(by[q.sort ?? 'rating'] ?? by.rating);
  }

  async detail(viewerId: string, id: string, now = new Date(), admin = false): Promise<TutorPostDetail> {
    const p = await this.prisma.tutorPost.findUnique({ where: { id }, include: postInclude });
    // โพสต์ที่ยังไม่ผ่านการตรวจ / ไม่ผ่าน: เห็นได้เฉพาะเจ้าของโพสต์และแอดมิน
    if (!p || (p.tutorId !== viewerId && !admin && (p.archivedAt || p.status !== 'APPROVED'))) throw new NotFoundException(NOT_FOUND);
    const busy = (await this.busyOf([p.tutorId], now)).get(p.tutorId) ?? [];
    const reviews = await this.prisma.tutorReview.findMany({
      where: { postId: id, hiddenAt: null }, include: { author: { select: { displayName: true } } }, orderBy: { createdAt: 'desc' }, take: 50,
    });
    const counts = new Map<ReviewTag, number>();
    for (const r of reviews) for (const t of r.tags) counts.set(t as ReviewTag, (counts.get(t as ReviewTag) ?? 0) + 1);
    const open = p.open && !p.archivedAt;
    return {
      ...this.summary(p, viewerId, busy, now, (await this.savedIds(viewerId, [id])).has(id), admin),
      experience: p.experience, availability: this.av(p.availability), nextSlots: open ? this.nextSlots(p, busy, now, 3) : [],
      reviews: reviews.map((r) => ({ id: r.id, author: r.author.displayName ?? bi('Student', 'นักศึกษา'), rating: r.rating, tags: r.tags as ReviewTag[], comment: r.comment, createdAt: r.createdAt.toISOString(), mine: r.authorId === viewerId })),
      tagCounts: REVIEW_TAGS.map((tag) => ({ tag, count: counts.get(tag) ?? 0 })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count),
      bookBlocked: p.tutorId === viewerId ? bi('This is your post', 'นี่คือโพสต์ของคุณ')
        : p.status !== 'APPROVED' ? bi('This post is waiting for approval', 'โพสต์นี้ยังไม่ผ่านการตรวจสอบ')
        : !open ? bi('Not taking bookings right now', 'ยังไม่เปิดรับจองตอนนี้') : null,
    };
  }

  private async savedIds(userId: string, postIds: string[]) {
    if (!postIds.length) return new Set<string>();
    const rows = await this.prisma.tutorSave.findMany({ where: { userId, postId: { in: postIds } }, select: { postId: true } });
    return new Set(rows.map((r) => r.postId));
  }

  /** บันทึก / เลิกบันทึกโพสต์ติวเตอร์ */
  async save(userId: string, id: string, on: boolean) {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt || (on && p.status !== 'APPROVED' && p.tutorId !== userId)) throw new NotFoundException(NOT_FOUND);
    if (on) await this.prisma.tutorSave.createMany({ data: [{ postId: id, userId }], skipDuplicates: true });
    else await this.prisma.tutorSave.deleteMany({ where: { postId: id, userId } });
    return { saved: on };
  }

  /** โพสต์ที่บันทึกไว้ + เวลาที่บันทึก (ใช้ในหน้า All › Saved) */
  async savedWithTime(userId: string) {
    const rows = await this.prisma.tutorSave.findMany({ where: { userId, post: { archivedAt: null, status: 'APPROVED' } }, select: { postId: true, createdAt: true } });
    const list = await this.list(userId, { filter: 'saved', sort: 'newest' });
    return list.map((s) => ({ s, savedAt: rows.find((r) => r.postId === s.id)!.createdAt }));
  }

  async slots(viewerId: string, id: string, date: string, minutes: number, now = new Date()): Promise<TutorSlot[]> {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt || (p.status !== 'APPROVED' && p.tutorId !== viewerId)) throw new NotFoundException(NOT_FOUND);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException(bi('Pick a date', 'เลือกวันที่'));
    if (!p.durations.includes(minutes)) throw new BadRequestException(bi('Pick a lesson length', 'เลือกความยาวคาบ'));
    const busy = [...((await this.busyOf([p.tutorId], now)).get(p.tutorId) ?? []), ...(await this.learnerBusy(viewerId, now))];
    return this.slotsOn(this.av(p.availability), date, minutes, busy, now);
  }

  private async learnerBusy(userId: string, now: Date): Promise<Busy> {
    return this.prisma.tutorBooking.findMany({ where: { learnerId: userId, status: { in: ['CONFIRMED', 'DISPUTED'] }, endsAt: { gt: now } }, select: { startsAt: true, endsAt: true } });
  }

  async create(userId: string, input: CreateTutorPostInput, now = new Date()): Promise<TutorPostDetail> {
    await this.policy.assertCanPost(this.prisma, userId, 'tutor');
    const active = await this.prisma.tutorPost.count({ where: { tutorId: userId, archivedAt: null } });
    if (active >= 5) throw new BadRequestException(bi('You can have up to 5 tutor posts', 'มีโพสต์ติวเตอร์ได้ไม่เกิน 5 โพสต์'));
    const i = input as Required<CreateTutorPostInput>;
    const subjectName = (i.subjectName || i.topic).trim();
    const topic = (i.topic || subjectName).trim();
    const p = await this.prisma.tutorPost.create({
      data: {
        tutorId: userId, subject: i.subject ?? inferTutorSubject(`${subjectName} ${topic} ${i.tags.join(' ')}`), subjectName, topic,
        description: i.description, experience: i.experience ?? '', pricePerHour: i.pricePerHour,
        mode: i.mode, place: i.place || null, tags: [...new Set(i.tags)], coverUrl: i.coverUrl || null, flexibleDuration: !!i.flexibleDuration,
        durations: i.flexibleDuration ? [...TUTOR_RULES.DURATIONS] : [...new Set(i.durations)].sort((a, b) => a - b), availability: i.availability as Prisma.InputJsonValue,
        // ส่งตรวจสอบ: ยังไม่แสดงต่อสาธารณะจนกว่าแอดมินอนุมัติ
        status: 'PENDING', submittedAt: now,
      },
    });
    return this.detail(userId, p.id, now);
  }

  async update(userId: string, id: string, input: UpdateTutorPostInput): Promise<TutorPostDetail> {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt) throw new NotFoundException(NOT_FOUND);
    if (p.tutorId !== userId) throw new ForbiddenException(bi('Only the tutor can edit this post', 'แก้ไขได้เฉพาะเจ้าของโพสต์'));
    const subjectName = input.subjectName !== undefined ? (input.subjectName || input.topic || p.topic).trim() : p.subjectName ?? p.topic;
    const topicIn = input.topic !== undefined ? input.topic.trim() : undefined;
    const flexible = input.flexibleDuration ?? p.flexibleDuration;
    const tags = input.tags !== undefined ? [...new Set(input.tags)] : p.tags;
    const next = {
      subjectName, topic: topicIn !== undefined ? topicIn || subjectName : p.topic,
      description: input.description ?? p.description, experience: input.experience ?? p.experience,
      pricePerHour: input.pricePerHour ?? p.pricePerHour, mode: input.mode ?? p.mode, place: input.place !== undefined ? input.place || null : p.place,
      tags, coverUrl: input.coverUrl !== undefined ? input.coverUrl || null : p.coverUrl, flexibleDuration: flexible,
      durations: flexible ? [...TUTOR_RULES.DURATIONS] : input.durations !== undefined ? [...new Set(input.durations)].sort((a, b) => a - b) : p.durations,
      availability: input.availability !== undefined ? input.availability : p.availability,
    };
    const subject = input.subject ?? (input.subjectName !== undefined || input.topic !== undefined || input.tags !== undefined
      ? inferTutorSubject(`${next.subjectName} ${next.topic} ${tags.join(' ')}`) : p.subject);
    const before = { subjectName: p.subjectName ?? p.topic, topic: p.topic, description: p.description, experience: p.experience, pricePerHour: p.pricePerHour, mode: p.mode, place: p.place, tags: p.tags, coverUrl: p.coverUrl, flexibleDuration: p.flexibleDuration, durations: p.durations, availability: p.availability };
    // แก้เนื้อหาโพสต์ หรือบันทึกโพสต์ที่ไม่ผ่าน → ส่งตรวจสอบใหม่ (เปิด/ปิดรับจองอย่างเดียวไม่ต้องตรวจใหม่)
    const changed = JSON.stringify(next) !== JSON.stringify(before);
    const resubmit = changed || (p.status === 'REJECTED' && Object.keys(input).some((k) => k !== 'open'));
    const now = new Date();
    await this.prisma.tutorPost.update({
      where: { id },
      data: {
        ...(resubmit && { status: 'PENDING' as const, submittedAt: now, reviewNote: null, reviewedAt: null, reviewedById: null }),
        ...(changed && { ...next, subject, availability: next.availability as Prisma.InputJsonValue }),
        ...(input.open !== undefined && { open: input.open }),
      },
    });
    return this.detail(userId, id);
  }

  /** ลบโพสต์ (ซ่อน) — การจองที่ยังไม่ถึงเวลายังอยู่ตามเดิม */
  async archive(userId: string, id: string) {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt) throw new NotFoundException(NOT_FOUND);
    if (p.tutorId !== userId) throw new ForbiddenException(bi('Only the tutor can delete this post', 'ลบได้เฉพาะเจ้าของโพสต์'));
    await this.prisma.tutorPost.update({ where: { id }, data: { archivedAt: new Date(), open: false } });
    return { ok: true };
  }

  async board(userId: string, now = new Date()): Promise<TutorBoard> {
    const posts = await this.list(userId, { filter: 'board', sort: 'newest' }, now);
    const [upcoming, done] = await Promise.all([
      this.prisma.tutorBooking.count({ where: { tutorId: userId, status: 'CONFIRMED', startsAt: { gt: now } } }),
      this.prisma.tutorBooking.findMany({ where: { tutorId: userId, status: 'COMPLETED' }, select: { learnerId: true, price: true, tutorPayout: true } }),
    ]);
    const all = await this.prisma.tutorPost.findMany({ where: { tutorId: userId }, select: { ratingSum: true, ratingCount: true } });
    const sum = all.reduce((s, p) => s + p.ratingSum, 0); const cnt = all.reduce((s, p) => s + p.ratingCount, 0);
    return {
      posts,
      stats: { upcoming, completed: done.length, students: new Set(done.map((d) => d.learnerId)).size, earned: done.reduce((s, d) => s + d.tutorPayout, 0), rating: cnt ? Math.round((sum / cnt) * 10) / 10 : null, ratingCount: cnt },
    };
  }

  // ───────────── การจอง ─────────────

  private phase(b: { status: string; startsAt: Date; endsAt: Date }, now: Date): BookingPhase {
    if (b.status === 'CANCELLED') return 'CANCELLED';
    if (b.status === 'DISPUTED') return 'DISPUTED';
    if (b.status !== 'CONFIRMED') return 'SETTLED';
    return now < b.startsAt ? 'UPCOMING' : now < b.endsAt ? 'IN_PROGRESS' : 'AWAITING';
  }

  private cancelRefund(b: { status: string; startsAt: Date; deposit: number; learnerId: string }, userId: string, now: Date) {
    if (b.status !== 'CONFIRMED' || now >= b.startsAt) return null;
    if (b.learnerId !== userId) return b.deposit;
    return b.startsAt.getTime() - now.getTime() >= TUTOR_RULES.FREE_CANCEL_HOURS * HOUR ? b.deposit : Math.floor((b.deposit * TUTOR_RULES.LATE_CANCEL_REFUND_PERCENT) / 100);
  }

  private paymentStatus(b: { status: string; endsAt: Date; refunded: number; price: number; deposit: number; paidRemaining: number }, now: Date): TutorPaymentStatus {
    if (b.status === 'CANCELLED' || b.status === 'REFUNDED') return b.refunded > 0 ? 'REFUNDED' : 'CLOSED';
    if (b.status === 'NO_SHOW') return 'CLOSED';
    if (due(b) <= 0) return 'PAID';
    if (b.status === 'COMPLETED' || (b.status === 'CONFIRMED' && now >= b.endsAt)) return 'BALANCE_DUE';
    return 'DEPOSIT_PAID';
  }

  private item(b: BookingRow, userId: string, now = new Date(), payments: TutorPaymentLine[] = []): TutorBookingItem {
    const learner = b.learnerId === userId;
    const paymentStatus = this.paymentStatus(b, now);
    return {
      id: b.id, code: b.code, role: learner ? 'LEARNER' : 'TUTOR',
      post: { id: b.post.id, topic: b.post.topic, subject: b.post.subject as TutorSubject },
      tutor: this.person(b.tutor), learner: this.person(b.learner),
      startsAt: b.startsAt.toISOString(), endsAt: b.endsAt.toISOString(), minutes: b.minutes, price: b.price, mode: b.mode, place: b.post.place,
      deposit: b.deposit, refunded: b.refunded,
      remaining: Math.max(0, b.price - b.deposit), paidRemaining: b.paidRemaining,
      remainingDue: paymentStatus === 'DEPOSIT_PAID' || paymentStatus === 'BALANCE_DUE' ? due(b) : 0,
      paymentStatus, canPayRemaining: learner && paymentStatus === 'BALANCE_DUE', payments, forfeited: b.forfeited, feePercent: b.feePercent, platformFee: b.platformFee, tutorPayout: b.tutorPayout,
      feePreview: tutorFee(b.price, b.feePercent), status: b.status, phase: this.phase(b, now),
      note: b.note, cancelReason: b.cancelReason, cancelledByMe: b.cancelledById === userId,
      myReport: learner ? b.learnerReport : b.tutorReport, otherReport: learner ? b.tutorReport : b.learnerReport,
      myReportAt: (learner ? b.learnerAt : b.tutorAt)?.toISOString() ?? null,
      cancelRefund: this.cancelRefund(b, userId, now),
      canReport: b.status === 'CONFIRMED' && now >= b.startsAt && !(learner ? b.learnerReport : b.tutorReport),
      canReview: learner && b.status === 'COMPLETED' && !b.review, reviewed: !!b.review,
      autoSettleAt: new Date(b.endsAt.getTime() + TUTOR_RULES.SETTLE_AFTER_HOURS * HOUR).toISOString(),
      settledAt: b.settledAt?.toISOString() ?? null, createdAt: b.createdAt.toISOString(),
    };
  }

  private async booking(userId: string, id: string, admin = false) {
    const b = await this.prisma.tutorBooking.findUnique({ where: { id }, include: bookingInclude });
    if (!b || (!admin && b.learnerId !== userId && b.tutorId !== userId)) throw new NotFoundException(BOOKING_NOT_FOUND);
    return b;
  }

  async bookingDetail(userId: string, id: string) {
    const b = await this.booking(userId, id);
    return this.item(b, userId, new Date(), await this.paymentLines(b));
  }

  /** ประวัติเงินของการจองจาก ledger (ตรวจสอบย้อนหลังได้) */
  private async paymentLines(b: { id: string; escrowWalletId: string }): Promise<TutorPaymentLine[]> {
    const txs = await this.prisma.ledgerTx.findMany({ where: { idempotencyKey: { startsWith: `tutor:${b.id}:` } }, include: { entries: true }, orderBy: { createdAt: 'asc' } });
    return txs.filter((t) => LEDGER_KIND[t.type]).map((t) => ({
      kind: LEDGER_KIND[t.type], ref: t.id, at: t.createdAt.toISOString(),
      amount: Math.abs(t.entries.find((e) => e.walletId === b.escrowWalletId)?.delta ?? 0),
    }));
  }

  /**
   * ผู้เรียนชำระยอดคงเหลือผ่าน TEMBO หลังเรียนเสร็จ (ค่าเรียนรวม − มัดจำ)
   * - การจองยังไม่ปิด → เงินเข้า Escrow และถือว่าผู้เรียนยืนยันว่าได้เรียน (ปิดการจองถ้าอีกฝ่ายยืนยันแล้ว)
   * - การจองปิดแล้ว (เรียนเสร็จ) → จ่ายให้ติวเตอร์ทันทีหลังหักค่าธรรมเนียม
   * ยอดเงินคำนวณที่ backend เท่านั้น
   */
  async payRemaining(userId: string, id: string, now = new Date()) {
    const b = await this.booking(userId, id);
    if (b.learnerId !== userId) throw new ForbiddenException(bi('Only the student pays the balance', 'ชำระยอดคงเหลือได้เฉพาะผู้เรียน'));
    const amount = due(b);
    if (amount <= 0) throw new BadRequestException(bi('This booking is already paid in full', 'การจองนี้ชำระครบแล้ว'));
    if (this.paymentStatus(b, now) !== 'BALANCE_DUE') throw new BadRequestException(bi('You can pay the balance after the lesson ends', 'ชำระยอดคงเหลือได้หลังเรียนเสร็จ'));
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.tutorBooking.updateMany({
        where: { id, paidRemaining: b.paidRemaining, status: { in: ['CONFIRMED', 'COMPLETED'] } },
        data: { paidRemaining: { increment: amount }, remainingPaidAt: now },
      });
      if (!upd.count) throw new BadRequestException(bi('This booking changed. Refresh and try again.', 'ข้อมูลการจองเปลี่ยนไปแล้ว รีเฟรชแล้วลองใหม่'));
      const learnerWallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      await this.ledger.post(tx, {
        type: 'TUTOR_BALANCE', idempotencyKey: `tutor:${id}:balance`, memo: bi(`Lesson balance: ${b.post.topic}`, `ยอดคงเหลือค่าเรียน: ${b.post.topic}`),
        entries: [{ walletId: learnerWallet.id, delta: -amount }, { walletId: b.escrowWalletId, delta: amount }],
      });
      const paid = { ...b, paidRemaining: b.paidRemaining + amount };
      if (b.status === 'COMPLETED') {
        const { fee, net } = tutorFee(amount, b.feePercent);
        if (net > 0) {
          const tutorWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: b.tutorId } });
          await this.ledger.post(tx, {
            type: 'TUTOR_PAYOUT', idempotencyKey: `tutor:${id}:payout-balance`, memo: bi(`Tutoring income (balance): ${b.post.topic}`, `รายได้จากการสอน (ยอดคงเหลือ): ${b.post.topic}`),
            entries: [{ walletId: b.escrowWalletId, delta: -net }, { walletId: tutorWallet.id, delta: net }],
          });
        }
        if (fee > 0) await this.ledger.post(tx, {
          type: 'PLATFORM_FEE', idempotencyKey: `tutor:${id}:fee-balance`, memo: bi(`Platform fee ${b.feePercent}%: ${b.post.topic}`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}%: ${b.post.topic}`),
          entries: [{ walletId: b.escrowWalletId, delta: -fee }, { walletId: SYSTEM_WALLETS.BURN, delta: fee }],
        });
        await tx.tutorBooking.update({ where: { id }, data: { forfeited: { increment: amount }, platformFee: { increment: fee }, tutorPayout: { increment: net } } });
      } else {
        // ชำระยอดคงเหลือ = ยืนยันว่าได้เรียนแล้ว
        if (!b.learnerReport) await tx.tutorBooking.update({ where: { id }, data: { learnerReport: 'HAPPENED', learnerAt: now } });
        const r = await tx.tutorBooking.findUniqueOrThrow({ where: { id } });
        const d = this.decide(r.learnerReport, r.tutorReport, false);
        if (d === 'DISPUTED') await tx.tutorBooking.update({ where: { id }, data: { status: 'DISPUTED' } });
        else if (d) await this.settle(tx, paid, d, d === 'REFUNDED' ? held(paid) : 0);
      }
      await this.notifications.notify(tx, [b.tutorId], {
        type: 'TUTOR_PAYMENT', title: bi('Balance paid', 'ผู้เรียนชำระยอดคงเหลือแล้ว'),
        body: bi(`${b.learner.displayName ?? 'The student'} paid ${amount} Coin for "${b.post.topic}" via TEMBO`, `${b.learner.displayName ?? 'ผู้เรียน'} ชำระ ${amount} เหรียญ สำหรับ "${b.post.topic}" ผ่าน TEMBO`), link: `/bookings/${id}`,
      });
    });
    return this.bookingDetail(userId, id);
  }

  async myBookings(userId: string, role: 'learner' | 'tutor'): Promise<TutorBookingItem[]> {
    const rows = await this.prisma.tutorBooking.findMany({
      where: role === 'tutor' ? { tutorId: userId } : { learnerId: userId }, include: bookingInclude, orderBy: { startsAt: 'desc' }, take: 100,
    });
    const now = new Date();
    // กำลังจะมาก่อน (ใกล้สุดก่อน) แล้วตามด้วยที่ผ่านไปแล้ว
    const items = rows.map((r) => this.item(r, userId, now));
    const active = items.filter((i) => ['UPCOMING', 'IN_PROGRESS', 'AWAITING', 'DISPUTED'].includes(i.phase)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return [...active, ...items.filter((i) => !active.includes(i))];
  }

  private async newCode(tx: Tx, at: Date) {
    const b = new Date(at.getTime() + BKK);
    for (let i = 0; i < 10; i++) {
      const code = `TB-${String(b.getUTCMonth() + 1).padStart(2, '0')}${String(b.getUTCDate()).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!(await tx.tutorBooking.count({ where: { code } }))) return code;
    }
    throw new Error('could not allocate booking code');
  }

  async book(userId: string, postId: string, input: CreateBookingInput, now = new Date()): Promise<TutorBookingItem> {
    const p = await this.prisma.tutorPost.findUnique({ where: { id: postId }, include: postInclude });
    if (!p || p.archivedAt || (p.status !== 'APPROVED' && p.tutorId !== userId)) throw new NotFoundException(NOT_FOUND);
    if (p.tutorId === userId) throw new BadRequestException(bi('You can’t book your own post', 'จองโพสต์ของตัวเองไม่ได้'));
    if (!p.open) throw new BadRequestException(bi('Not taking bookings right now', 'ยังไม่เปิดรับจองตอนนี้'));
    const learner = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { wallet: true } });
    const blocked = await this.prisma.userBlock.count({ where: { OR: [{ blockerId: userId, blockedId: p.tutorId }, { blockerId: p.tutorId, blockedId: userId }] } });
    if (blocked) throw new ForbiddenException(bi('You can’t book this tutor', 'จองติวเตอร์คนนี้ไม่ได้'));
    const minutes = input.minutes;
    if (!p.durations.includes(minutes)) throw new BadRequestException(bi('This tutor doesn’t offer that lesson length', 'ติวเตอร์ไม่ได้รับคาบความยาวนี้'));
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(startsAt.getTime() + minutes * 60_000);
    // ค่าเรียนรวม (เหรียญ) — ผู้เรียนจ่าย "มัดจำ" ผ่าน TEMBO ตอนจอง พักไว้ใน Escrow · ยอดคงเหลือชำระหลังเรียนเสร็จ
    const price = tutorPrice(p.pricePerHour, minutes);
    const deposit = tutorBookingDeposit(price);
    const { tutorFeePercent } = await this.policy.settings();
    const taken = bi('That time was just booked. Pick another time.', 'เวลานี้เพิ่งมีคนจองไป เลือกเวลาอื่นนะ');

    const id = await this.prisma.$transaction(async (tx) => {
      // ล็อกตามติวเตอร์และผู้เรียน (เรียงลำดับกัน deadlock) → ตรวจเวลาทับซ้อนแบบไม่ชนกัน
      for (const k of [p.tutorId, userId].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tutor:${k}`}))`;
      const busy = await tx.tutorBooking.findMany({
        where: { status: { in: ['CONFIRMED', 'DISPUTED'] }, endsAt: { gt: now }, OR: [{ tutorId: p.tutorId }, { learnerId: userId }, { tutorId: userId }] },
        select: { startsAt: true, endsAt: true },
      });
      const slot = this.slotsOn(this.av(p.availability), dayKeyOf(startsAt), minutes, [], now).find((s) => s.startsAt === startsAt.toISOString());
      if (!slot) throw new BadRequestException(bi('Pick one of the tutor’s available times', 'เลือกเวลาที่ติวเตอร์ว่าง'));
      if (!slot.available) throw new BadRequestException(bi(`Book at least ${TUTOR_RULES.MIN_LEAD_HOURS} hours ahead`, `จองล่วงหน้าอย่างน้อย ${TUTOR_RULES.MIN_LEAD_HOURS} ชั่วโมง`));
      if (busy.some((b) => overlaps(b, { startsAt, endsAt }))) throw new BadRequestException(taken);
      const escrow = await tx.wallet.create({ data: { kind: 'ESCROW' } });
      const b = await tx.tutorBooking.create({
        data: {
          code: await this.newCode(tx, startsAt), postId, tutorId: p.tutorId, learnerId: userId, startsAt, endsAt, minutes,
          price, mode: p.mode, deposit, feePercent: tutorFeePercent, escrowWalletId: escrow.id, note: input.note || null,
        },
      });
      if (deposit > 0) await this.ledger.post(tx, {
        type: 'TUTOR_DEPOSIT', idempotencyKey: `tutor:${b.id}:deposit`, memo: bi(`Lesson deposit: ${p.topic}`, `มัดจำค่าเรียน: ${p.topic}`),
        entries: [{ walletId: learner.wallet!.id, delta: -deposit }, { walletId: escrow.id, delta: deposit }],
      });
      await tx.tutorPost.update({ where: { id: postId }, data: { bookingCount: { increment: 1 } } });
      await this.notifications.notify(tx, [p.tutorId], {
        type: 'TUTOR_BOOKED', title: bi('New booking', 'มีคนจองเรียน'),
        body: bi(`${learner.displayName ?? 'A student'} booked "${p.topic}" · ${fmtDMYTime(startsAt)} · deposit ${deposit} Coin paid`, `${learner.displayName ?? 'นักศึกษา'} จอง "${p.topic}" · ${fmtDMYTime(startsAt)} · ชำระมัดจำ ${deposit} เหรียญแล้ว`), link: `/bookings/${b.id}`,
      });
      await this.notifications.notify(tx, [userId], {
        type: 'TUTOR_BOOKED', title: bi('Booking confirmed', 'จองสำเร็จ'),
        body: bi(`"${p.topic}" · ${fmtDMYTime(startsAt)} · deposit ${deposit} Coin paid · ${price - deposit} Coin due after the lesson`, `"${p.topic}" · ${fmtDMYTime(startsAt)} · ชำระมัดจำ ${deposit} เหรียญแล้ว · คงเหลือ ${price - deposit} เหรียญ ชำระหลังเรียน`), link: `/bookings/${b.id}`,
      });
      // เปิดแชทระหว่างผู้เรียนกับติวเตอร์ให้อัตโนมัติ
      const pair = userId < p.tutorId ? { aId: userId, bId: p.tutorId } : { aId: p.tutorId, bId: userId };
      await tx.conversation.upsert({ where: { aId_bId: pair }, create: { ...pair, requestedById: userId, status: 'ACCEPTED' }, update: { status: 'ACCEPTED' } });
      return b.id;
    }).catch((e) => {
      // ธุรกรรมชนกัน (serialization) → แจ้งให้เลือกเวลาใหม่
      if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === 'P2034' || e.code === 'P2002')) throw new BadRequestException(taken);
      throw e;
    });
    return this.bookingDetail(userId, id);
  }

  /**
   * ปิดการจอง: refund = ส่วนที่คืนผู้เรียน, ที่เหลือจ่ายติวเตอร์หลังหักค่าธรรมเนียมแพลตฟอร์ม (feePercent ณ ตอนจอง)
   * - เรียนเสร็จ / ผู้เรียนไม่มา → ติวเตอร์ได้ค่าเรียน (หักค่าธรรมเนียม)
   * - ติวเตอร์ไม่มา / ติวเตอร์ยกเลิก → คืนผู้เรียนเต็มจำนวน
   * - ผู้เรียนยกเลิกก่อน 24 ชม. คืนเต็ม · กระชั้นชิดคืน 50% (อีก 50% เป็นค่าชดเชยติวเตอร์)
   */
  private async settle(tx: Tx, b: SettleRow, status: 'COMPLETED' | 'REFUNDED' | 'NO_SHOW' | 'CANCELLED', refund: number, extra: Prisma.TutorBookingUpdateInput = {}) {
    // เงินใน Escrow = มัดจำ + ยอดคงเหลือที่ผู้เรียนชำระแล้ว
    const toTutor = held(b) - refund;
    const { fee, net } = tutorFee(toTutor, b.feePercent);
    if (refund > 0) {
      const learnerWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: b.learnerId } });
      await this.ledger.post(tx, {
        type: 'TUTOR_REFUND', idempotencyKey: `tutor:${b.id}:refund`, memo: bi(`Lesson payment refunded: ${b.post.topic}`, `คืนค่าเรียน: ${b.post.topic}`),
        entries: [{ walletId: b.escrowWalletId, delta: -refund }, { walletId: learnerWallet.id, delta: refund }],
      });
    }
    if (net > 0) {
      const tutorWallet = await tx.wallet.findUniqueOrThrow({ where: { userId: b.tutorId } });
      await this.ledger.post(tx, {
        type: 'TUTOR_PAYOUT', idempotencyKey: `tutor:${b.id}:payout`, memo: bi(`Tutoring income: ${b.post.topic}`, `รายได้จากการสอน: ${b.post.topic}`),
        entries: [{ walletId: b.escrowWalletId, delta: -net }, { walletId: tutorWallet.id, delta: net }],
      });
    }
    if (fee > 0) {
      await this.ledger.post(tx, {
        type: 'PLATFORM_FEE', idempotencyKey: `tutor:${b.id}:fee`, memo: bi(`Platform fee ${b.feePercent}%: ${b.post.topic}`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}%: ${b.post.topic}`),
        entries: [{ walletId: b.escrowWalletId, delta: -fee }, { walletId: SYSTEM_WALLETS.BURN, delta: fee }],
      });
    }
    await tx.tutorBooking.update({ where: { id: b.id }, data: { status, refunded: refund, forfeited: toTutor, platformFee: fee, tutorPayout: net, settledAt: new Date(), ...extra } });
    if (status !== 'CANCELLED') {
      const text: Record<string, [string, string]> = {
        COMPLETED: due(b) > 0
          ? [`Lesson complete · tutor receives ${net} Coin now · ${due(b)} Coin balance due from the student via TEMBO`, `เรียนเสร็จแล้ว · ติวเตอร์ได้รับ ${net} เหรียญ · ผู้เรียนมียอดคงเหลือ ${due(b)} เหรียญ ชำระผ่าน TEMBO`]
          : [`Lesson complete · tutor receives ${net} Coin (platform fee ${fee})`, `เรียนเสร็จแล้ว · ติวเตอร์ได้รับ ${net} เหรียญ (ค่าธรรมเนียม ${fee})`],
        REFUNDED: [`Lesson didn’t happen · ${refund} Coin refunded to the student`, `ไม่ได้เรียน · คืนค่าเรียน ${refund} เหรียญให้ผู้เรียน`],
        NO_SHOW: [`Marked as student no-show · tutor receives ${net} Coin`, `บันทึกว่าผู้เรียนไม่มา · ติวเตอร์ได้รับ ${net} เหรียญ`],
      };
      await this.notifications.notify(tx, [b.learnerId, b.tutorId], { type: 'TUTOR_SETTLED', title: bi(`Booking: ${b.post.topic}`, `การจอง: ${b.post.topic}`), body: bi(...text[status]), link: `/bookings/${b.id}` });
    }
  }

  async cancel(userId: string, id: string, reason: string, now = new Date()) {
    const b = await this.booking(userId, id);
    const refund = this.cancelRefund(b, userId, now);
    if (refund === null) throw new BadRequestException(bi('This booking can’t be cancelled now', 'ยกเลิกการจองนี้ไม่ได้แล้ว'));
    await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.tutorBooking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status: 'CANCELLED' } });
      if (!fresh.count) throw new BadRequestException(bi('This booking can’t be cancelled now', 'ยกเลิกการจองนี้ไม่ได้แล้ว'));
      await this.settle(tx, b, 'CANCELLED', refund, { cancelledById: userId, cancelReason: reason || null });
      const other = userId === b.learnerId ? b.tutorId : b.learnerId;
      const who = userId === b.learnerId ? b.learner.displayName : b.tutor.displayName;
      await this.notifications.notify(tx, [other], {
        type: 'TUTOR_CANCELLED', title: bi('Booking cancelled', 'การจองถูกยกเลิก'),
        body: bi(`${who ?? 'They'} cancelled "${b.post.topic}" · ${fmtDMYTime(b.startsAt)}`, `${who ?? 'อีกฝ่าย'} ยกเลิก "${b.post.topic}" · ${fmtDMYTime(b.startsAt)}`), link: `/bookings/${id}`,
      });
    });
    return this.bookingDetail(userId, id);
  }

  /** ผลรวมของสิ่งที่ 2 ฝ่ายแจ้ง → สถานะสุดท้าย (null = รอ) */
  private decide(learner: string | null, tutor: string | null, final: boolean): 'COMPLETED' | 'REFUNDED' | 'NO_SHOW' | 'DISPUTED' | null {
    if (learner === 'LEARNER_NO_SHOW') return 'NO_SHOW';
    if (tutor === 'TUTOR_NO_SHOW') return 'REFUNDED';
    const map = { HAPPENED: 'COMPLETED', TUTOR_NO_SHOW: 'REFUNDED', LEARNER_NO_SHOW: 'NO_SHOW' } as const;
    if (learner && tutor) return learner === tutor ? map[learner as keyof typeof map] : 'DISPUTED';
    if (!final) return null;
    const one = learner ?? tutor;
    return one ? map[one as keyof typeof map] : 'COMPLETED';
  }

  async report(userId: string, id: string, outcome: BookingOutcome, now = new Date()) {
    const b = await this.booking(userId, id);
    const learner = b.learnerId === userId;
    if (b.status !== 'CONFIRMED') throw new BadRequestException(bi('This booking is already closed', 'การจองนี้ปิดไปแล้ว'));
    if (now < b.startsAt) throw new BadRequestException(bi('The lesson hasn’t started yet', 'ยังไม่ถึงเวลาเรียน'));
    if (learner ? b.learnerReport : b.tutorReport) throw new BadRequestException(bi('You already reported this lesson', 'คุณแจ้งผลการเรียนนี้แล้ว'));
    const value = outcome === 'HAPPENED' ? 'HAPPENED' : (outcome === 'OTHER_NO_SHOW') === learner ? 'TUTOR_NO_SHOW' : 'LEARNER_NO_SHOW';
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.tutorBooking.updateMany({
        where: { id, status: 'CONFIRMED', ...(learner ? { learnerReport: null } : { tutorReport: null }) },
        data: learner ? { learnerReport: value, learnerAt: now } : { tutorReport: value, tutorAt: now },
      });
      if (!upd.count) throw new BadRequestException(bi('You already reported this lesson', 'คุณแจ้งผลการเรียนนี้แล้ว'));
      const r = await tx.tutorBooking.findUniqueOrThrow({ where: { id } });
      const d = this.decide(r.learnerReport, r.tutorReport, false);
      if (d === 'DISPUTED') await tx.tutorBooking.update({ where: { id }, data: { status: 'DISPUTED' } });
      else if (d) await this.settle(tx, b, d, d === 'REFUNDED' ? held(b) : 0);
    });
    return this.bookingDetail(userId, id);
  }

  async review(userId: string, bookingId: string, input: TutorReviewInput) {
    const b = await this.booking(userId, bookingId);
    if (b.learnerId !== userId) throw new ForbiddenException(bi('Only the student can review this lesson', 'รีวิวได้เฉพาะผู้เรียน'));
    if (b.status !== 'COMPLETED') throw new BadRequestException(bi('You can review after the lesson is complete', 'รีวิวได้หลังเรียนเสร็จ'));
    if (b.review) throw new BadRequestException(bi('You already reviewed this lesson', 'คุณรีวิวคาบนี้แล้ว'));
    const tags = [...new Set(input.tags ?? [])];
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.tutorReview.create({ data: { bookingId, postId: b.postId, authorId: userId, rating: input.rating, tags, comment: input.comment ?? '' } });
        await tx.tutorPost.update({ where: { id: b.postId }, data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } } });
        const w = await tx.wallet.findUniqueOrThrow({ where: { userId } });
        await this.ledger.post(tx, {
          type: 'REVIEW_REWARD', idempotencyKey: `tutor:${bookingId}:review`, memo: bi(`Review: ${b.post.topic}`, `รีวิว: ${b.post.topic}`),
          entries: [{ walletId: SYSTEM_WALLETS.MINT, delta: -TUTOR_RULES.REVIEW_REWARD }, { walletId: w.id, delta: TUTOR_RULES.REVIEW_REWARD }],
        });
        await this.notifications.notify(tx, [b.tutorId], {
          type: 'TUTOR_REVIEWED', title: bi(`New ${input.rating}-star review`, `ได้รีวิว ${input.rating} ดาว`),
          body: bi(`${b.learner.displayName ?? 'A student'} reviewed "${b.post.topic}"`, `${b.learner.displayName ?? 'นักศึกษา'} รีวิว "${b.post.topic}"`), link: `/tutors/${b.postId}`,
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException(bi('You already reviewed this lesson', 'คุณรีวิวคาบนี้แล้ว'));
      throw e;
    }
    return { reward: TUTOR_RULES.REVIEW_REWARD, booking: await this.bookingDetail(userId, bookingId) };
  }

  async reportReview(userId: string, reviewId: string, reason: string, detail: string) {
    const r = await this.prisma.tutorReview.findUnique({ where: { id: reviewId } });
    if (!r || r.hiddenAt) throw new NotFoundException(bi('Review not found', 'ไม่พบรีวิว'));
    if (r.authorId === userId) throw new BadRequestException(bi('You can’t report your own review', 'รายงานรีวิวของตัวเองไม่ได้'));
    await this.prisma.userReport.create({ data: { reporterId: userId, reportedId: r.authorId, reviewId, reason, detail: detail || null } });
    return { ok: true };
  }

  // ───────────── แอดมิน ─────────────

  /** คิวตรวจโพสต์ติวเตอร์: PENDING เก่าสุดก่อน / อื่น ๆ ล่าสุดก่อน */
  async adminPosts(status: 'PENDING' | 'APPROVED' | 'REJECTED' = 'PENDING', now = new Date()): Promise<AdminTutorPostItem[]> {
    const rows = await this.prisma.tutorPost.findMany({
      where: { status, archivedAt: null }, include: { tutor: { select: { ...personSelect, email: true } } },
      orderBy: status === 'PENDING' ? { submittedAt: 'asc' } : { reviewedAt: 'desc' }, take: 100,
    });
    return Promise.all(rows.map(async (r) => ({ ...(await this.detail(r.tutorId, r.id, now, true)), tutorEmail: r.tutor.email })));
  }

  async adminPost(id: string): Promise<AdminTutorPostItem> {
    const r = await this.prisma.tutorPost.findUnique({ where: { id }, include: { tutor: { select: { email: true } } } });
    if (!r) throw new NotFoundException(NOT_FOUND);
    return { ...(await this.detail(r.tutorId, id, new Date(), true)), tutorEmail: r.tutor.email };
  }

  async approvePost(adminId: string, id: string) {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt) throw new NotFoundException(NOT_FOUND);
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.tutorPost.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', reviewNote: null, reviewedAt: new Date(), reviewedById: adminId } });
      if (!upd.count) throw new BadRequestException(bi('This post isn’t waiting for review', 'โพสต์นี้ไม่ได้รอตรวจสอบแล้ว'));
      await this.notifications.notify(tx, [p.tutorId], {
        type: 'TUTOR_POST_APPROVED', title: bi('Tutor post approved', 'โพสต์ติวเตอร์ผ่านการตรวจสอบแล้ว'),
        body: bi(`"${p.topic}" is now public and students can book it`, `"${p.topic}" แสดงต่อสาธารณะแล้ว ผู้เรียนจองได้ทันที`), link: `/tutors/${id}`,
      });
    });
    return this.adminPost(id);
  }

  async rejectPost(adminId: string, id: string, reason: string) {
    const p = await this.prisma.tutorPost.findUnique({ where: { id } });
    if (!p || p.archivedAt) throw new NotFoundException(NOT_FOUND);
    await this.prisma.$transaction(async (tx) => {
      const upd = await tx.tutorPost.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', reviewNote: reason, reviewedAt: new Date(), reviewedById: adminId } });
      if (!upd.count) throw new BadRequestException(bi('This post isn’t waiting for review', 'โพสต์นี้ไม่ได้รอตรวจสอบแล้ว'));
      await this.notifications.notify(tx, [p.tutorId], {
        type: 'TUTOR_POST_REJECTED', title: bi('Tutor post not approved', 'โพสต์ติวเตอร์ไม่ผ่านการตรวจสอบ'),
        body: bi(`"${p.topic}" · Reason: ${reason} · Edit and resubmit any time`, `"${p.topic}" · เหตุผล: ${reason} · แก้ไขแล้วส่งตรวจสอบใหม่ได้`), link: `/tutors/${id}/edit`,
      });
    });
    return this.adminPost(id);
  }

  /** ข้อพิพาท: รอตัดสิน / ตัดสินแล้ว (ล่าสุด 100 รายการ) */
  async disputes(decided = false) {
    const rows = await this.prisma.tutorBooking.findMany({
      where: decided ? { adminDecidedAt: { not: null } } : { status: 'DISPUTED' },
      include: bookingInclude, orderBy: decided ? { adminDecidedAt: 'desc' } : { endsAt: 'asc' }, take: 100,
    });
    return rows.map((r) => ({ ...this.item(r, r.learnerId), learnerReport: r.learnerReport, tutorReport: r.tutorReport, adminDecidedAt: r.adminDecidedAt?.toISOString() ?? null, adminNote: r.adminNote }));
  }

  async resolve(adminId: string, id: string, outcome: 'COMPLETED' | 'REFUNDED' | 'NO_SHOW', note = '') {
    const b = await this.booking(adminId, id, true);
    if (b.status !== 'DISPUTED' && !(b.status === 'CONFIRMED' && new Date() >= b.endsAt)) throw new BadRequestException(bi('This booking doesn’t need a decision', 'การจองนี้ไม่ต้องตัดสิน'));
    await this.prisma.$transaction((tx) => this.settle(tx, b, outcome, outcome === 'REFUNDED' ? held(b) : 0, { adminDecidedAt: new Date(), adminNote: note || null }));
    return { ok: true };
  }

  async hideReview(id: string) {
    const r = await this.prisma.tutorReview.findUnique({ where: { id } });
    if (!r) throw new NotFoundException(bi('Review not found', 'ไม่พบรีวิว'));
    if (r.hiddenAt) return { ok: true };
    await this.prisma.$transaction([
      this.prisma.tutorReview.update({ where: { id }, data: { hiddenAt: new Date() } }),
      this.prisma.tutorPost.update({ where: { id: r.postId }, data: { ratingSum: { decrement: r.rating }, ratingCount: { decrement: 1 } } }),
      this.prisma.userReport.updateMany({ where: { reviewId: id, resolvedAt: null }, data: { resolvedAt: new Date() } }),
    ]);
    return { ok: true };
  }

  // ───────────── งานเบื้องหลัง (ทุก 1 นาที) ─────────────

  async sweep(now = new Date()) {
    // เตือนก่อนเรียน
    const soon = await this.prisma.tutorBooking.findMany({
      where: { status: 'CONFIRMED', remindedAt: null, startsAt: { gt: now, lte: new Date(now.getTime() + TUTOR_RULES.REMIND_BEFORE_MINUTES * 60_000) } },
      include: { post: { select: { topic: true } } },
    });
    for (const b of soon) {
      const upd = await this.prisma.tutorBooking.updateMany({ where: { id: b.id, remindedAt: null }, data: { remindedAt: now } });
      if (upd.count) await this.notifications.notify(this.prisma, [b.learnerId, b.tutorId], { type: 'TUTOR_REMINDER', title: bi('Lesson starting soon', 'ใกล้ถึงเวลาเรียนแล้ว'), body: bi(`"${b.post.topic}" · ${fmtDMYTime(b.startsAt)}`, `"${b.post.topic}" · ${fmtDMYTime(b.startsAt)}`), link: `/bookings/${b.id}` });
    }
    // จบคาบ → ขอให้ยืนยันผล
    const ended = await this.prisma.tutorBooking.findMany({ where: { status: 'CONFIRMED', endedNoticeAt: null, endsAt: { lte: now } }, include: { post: { select: { topic: true } } } });
    for (const b of ended) {
      const upd = await this.prisma.tutorBooking.updateMany({ where: { id: b.id, endedNoticeAt: null }, data: { endedNoticeAt: now } });
      const who = [b.learnerReport ? null : b.learnerId, b.tutorReport ? null : b.tutorId].filter((x): x is string => !!x);
      if (upd.count && who.length) await this.notifications.notify(this.prisma, who, { type: 'TUTOR_ENDED', title: bi('How did the lesson go?', 'เรียนเป็นอย่างไรบ้าง?'), body: bi(`Confirm "${b.post.topic}" so the payment can be settled`, `ยืนยันผล "${b.post.topic}" เพื่อปิดการชำระเงิน`), link: `/bookings/${b.id}` });
      if (upd.count && due(b) > 0) await this.notifications.notify(this.prisma, [b.learnerId], { type: 'TUTOR_PAYMENT', title: bi('Pay the remaining balance', 'ชำระยอดคงเหลือ'), body: bi(`"${b.post.topic}" · ${due(b)} Coin left to pay via TEMBO`, `"${b.post.topic}" · คงเหลือ ${due(b)} เหรียญ ชำระผ่านระบบ TEMBO`), link: `/bookings/${b.id}` });
    }
    // ครบ 48 ชม. หลังจบ → ระบบสรุปจากที่มีคนแจ้ง (ไม่มีใครแจ้ง = เรียนเสร็จ)
    const dueRows = await this.prisma.tutorBooking.findMany({
      where: { status: 'CONFIRMED', endsAt: { lte: new Date(now.getTime() - TUTOR_RULES.SETTLE_AFTER_HOURS * HOUR) } }, include: bookingInclude,
    });
    for (const b of dueRows) {
      const d = this.decide(b.learnerReport, b.tutorReport, true)!;
      await this.prisma.$transaction(async (tx) => {
        const fresh = await tx.tutorBooking.findUniqueOrThrow({ where: { id: b.id } });
        if (fresh.status !== 'CONFIRMED') return;
        if (d === 'DISPUTED') await tx.tutorBooking.update({ where: { id: b.id }, data: { status: 'DISPUTED' } });
        else await this.settle(tx, b, d, d === 'REFUNDED' ? held(b) : 0);
      }).catch((e) => this.log.error(`settle ${b.id} failed`, e));
    }
  }

  /** การ์ดแชร์ติวเตอร์ในแชท */
  async cards(ids: string[]) {
    const rows = ids.length ? await this.prisma.tutorPost.findMany({ where: { id: { in: ids } }, include: { tutor: { select: { displayName: true } } } }) : [];
    return rows.map((p) => ({
      type: 'TUTOR' as const, id: p.id, title: p.topic, available: p.open && !p.archivedAt && p.status === 'APPROVED',
      meta: bi(
        `${p.tutor.displayName ?? ''} · ${pick(TUTOR_SUBJECT_LABEL[p.subject as TutorSubject] ?? p.subject, 'en')} · ฿${p.pricePerHour}/hr`,
        `${p.tutor.displayName ?? ''} · ${pick(TUTOR_SUBJECT_LABEL[p.subject as TutorSubject] ?? p.subject, 'th')} · ฿${p.pricePerHour}/ชม.`,
      ),
    }));
  }
}

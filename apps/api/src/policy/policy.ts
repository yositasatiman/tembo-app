import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  AdminOverview, bi, PLATFORM_DEFAULTS, PlatformSettings, PostingAllowance, SupportBudget,
  SupportHistoryItem, SupportRequestItem,
} from '@tembo/shared';
import type { Prisma } from '@tembo/db';
import type { z } from 'zod';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;
const BKK = 7 * 3600_000;

/** วันแรกของเดือน (เวลาไทย) ที่ now อยู่ */
export function monthStart(now = new Date()) {
  const b = new Date(now.getTime() + BKK);
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 1) - BKK);
}

/**
 * นโยบายรางวัลและรายได้ — ค่าตั้งที่แอดมินปรับได้, สิทธิ์โพสต์รายเดือน, งบสนับสนุน
 * (docs/coin-rules.md › นโยบายใหม่)
 */
@Injectable()
export class PolicyService {
  constructor(private readonly prisma: PrismaService) {}

  async settings(db: Db = this.prisma): Promise<PlatformSettings> {
    const row = await db.platformSetting.findUnique({ where: { id: 'default' } });
    const data = (row?.data ?? {}) as Partial<PlatformSettings>;
    return { ...PLATFORM_DEFAULTS, ...data, unverifiedCanPost: { ...PLATFORM_DEFAULTS.unverifiedCanPost, ...(data.unverifiedCanPost ?? {}) }, quests: data.quests ?? {} };
  }

  async saveSettings(adminId: string, input: PlatformSettings) {
    await this.prisma.platformSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', data: input as unknown as Prisma.InputJsonValue, updatedBy: adminId },
      update: { data: input as unknown as Prisma.InputJsonValue, updatedBy: adminId },
    });
    return this.settings();
  }

  /** สิทธิ์โพสต์เดือนนี้ — นับแบบสอบถาม + กิจกรรมรวมกัน (กิจกรรมที่แอดมินไม่อนุมัติไม่นับ) */
  async allowance(db: Db, userId: string, now = new Date()): Promise<PostingAllowance> {
    const s = await this.settings(db);
    const since = monthStart(now);
    const [user, surveys, events] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: userId }, select: { cmuVerifiedAt: true } }),
      db.survey.count({ where: { ownerId: userId, createdAt: { gte: since } } }),
      db.event.count({ where: { organizerId: userId, createdAt: { gte: since }, status: { not: 'REJECTED' } } }),
    ]);
    const verified = !!user.cmuVerifiedAt;
    const used = surveys + events;
    const freeLeft = verified ? Math.max(0, s.freePostsPerMonth - used) : 0;
    return { verified, freePerMonth: s.freePostsPerMonth, usedThisMonth: used, freeLeft, nextFee: freeLeft > 0 ? 0 : s.postFee, minReward: s.minReward, maxReward: s.maxReward };
  }

  /** ตรวจสิทธิ์สร้างเนื้อหาตามประเภท + รางวัลต่ำสุด/สูงสุด แล้วคืนค่าโพสต์ของโพสต์นี้ */
  async assertCanPost(db: Db, userId: string, kind: 'survey' | 'event' | 'tutor', reward?: number) {
    const s = await this.settings(db);
    const a = await this.allowance(db, userId);
    if (!a.verified && !s.unverifiedCanPost[kind]) {
      throw new ForbiddenException(bi('Verify your @cmu.ac.th email to create this type of post', 'ยืนยันอีเมล @cmu.ac.th ก่อนจึงจะสร้างโพสต์ประเภทนี้ได้'));
    }
    if (reward !== undefined && reward > 0 && (reward < s.minReward || reward > s.maxReward)) {
      throw new BadRequestException(bi(`Reward per person must be between ${s.minReward} and ${s.maxReward} Coin (or 0 for no reward)`, `รางวัลต่อคนต้องอยู่ระหว่าง ${s.minReward}–${s.maxReward} เหรียญ (หรือ 0 = ไม่มีรางวัล)`));
    }
    if (reward === 0 && s.minReward > 0) {
      throw new BadRequestException(bi(`Reward per person must be at least ${s.minReward} Coin`, `รางวัลต่อคนต้องอย่างน้อย ${s.minReward} เหรียญ`));
    }
    return a.nextFee;
  }

  /** งบสนับสนุน: ใช้ไป = ที่อนุมัติแล้ว, รอ = คำขอที่ยังไม่ตัดสิน */
  async budget(db: Db = this.prisma): Promise<SupportBudget> {
    const s = await this.settings(db);
    const [sa, sp, ea, ep] = await Promise.all([
      db.survey.aggregate({ where: { subsidyStatus: 'APPROVED' }, _sum: { subsidyAmount: true } }),
      db.survey.aggregate({ where: { subsidyStatus: 'PENDING' }, _sum: { subsidyAmount: true } }),
      db.event.aggregate({ where: { subsidyStatus: 'APPROVED' }, _sum: { subsidyAmount: true } }),
      db.event.aggregate({ where: { subsidyStatus: 'PENDING' }, _sum: { subsidyAmount: true } }),
    ]);
    const used = (sa._sum.subsidyAmount ?? 0) + (ea._sum.subsidyAmount ?? 0);
    const pending = (sp._sum.subsidyAmount ?? 0) + (ep._sum.subsidyAmount ?? 0);
    return { total: s.supportTotalBudget, used, pending, remaining: Math.max(0, s.supportTotalBudget - used), maxPerPost: s.supportMaxPerPost, maxPerParticipant: s.supportMaxPerParticipant };
  }

  /** ตรวจคำขอสนับสนุนตอนโพสต์ (ไม่ได้แปลว่าจะได้ — แอดมินตัดสิน) */
  async checkSupportRequest(db: Db, userId: string, amount: number, participants: number, pool: number) {
    if (amount <= 0) return;
    const b = await this.budget(db);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { cmuVerifiedAt: true } });
    if (!user.cmuVerifiedAt) throw new BadRequestException(bi('Verify your @cmu.ac.th email to request support', 'ต้องยืนยันอีเมล @cmu.ac.th ก่อนจึงจะขอสนับสนุนได้'));
    if (amount > pool) throw new BadRequestException(bi('Support cannot exceed the reward pool', 'ขอสนับสนุนได้ไม่เกินยอดรางวัลรวม'));
    const cap = Math.min(b.maxPerPost, b.maxPerParticipant * Math.max(1, participants));
    if (amount > cap) throw new BadRequestException(bi(`You can request up to ${cap} Coin for this post`, `โพสต์นี้ขอสนับสนุนได้สูงสุด ${cap} เหรียญ`));
    if (amount > b.remaining - b.pending) throw new BadRequestException(bi(`The support budget has only ${Math.max(0, b.remaining - b.pending)} Coin left`, `งบสนับสนุนเหลือ ${Math.max(0, b.remaining - b.pending)} เหรียญ`));
  }

  /** ตอนแอดมินอนุมัติ: จำนวนที่อนุมัติได้จริง */
  async checkApprove(db: Db, amount: number) {
    const b = await this.budget(db);
    if (amount > b.maxPerPost) throw new BadRequestException(bi(`Max per post is ${b.maxPerPost} Coin`, `สนับสนุนได้สูงสุด ${b.maxPerPost} เหรียญต่อโพสต์`));
    if (amount > b.remaining) throw new BadRequestException(bi(`Only ${b.remaining} Coin left in the support budget`, `งบสนับสนุนเหลือ ${b.remaining} เหรียญ`));
  }

  async supportQueue(): Promise<SupportRequestItem[]> {
    const owner = { select: { displayName: true, email: true, cmuEmail: true, faculty: true, cmuVerifiedAt: true } } as const;
    const [surveys, events] = await Promise.all([
      this.prisma.survey.findMany({ where: { subsidyStatus: 'PENDING' }, include: { owner }, orderBy: { createdAt: 'asc' } }),
      this.prisma.event.findMany({ where: { subsidyStatus: 'PENDING' }, include: { organizer: owner }, orderBy: { createdAt: 'asc' } }),
    ]);
    const who = (u: { displayName: string | null; email: string; cmuEmail: string | null; faculty: string | null; cmuVerifiedAt: Date | null }) => ({ name: u.displayName, email: u.cmuEmail ?? u.email, faculty: u.faculty, verified: !!u.cmuVerifiedAt });
    return [
      ...surveys.map((s) => ({ id: s.id, kind: 'SURVEY' as const, title: s.title, description: s.description, reason: s.supportReason, owner: who(s.owner), participants: s.quota, rewardPerParticipant: s.rewardPerResponse, requested: s.subsidyAmount, responses: s.responsesCount, createdAt: s.createdAt.toISOString() })),
      ...events.map((e) => ({ id: e.id, kind: 'EVENT' as const, title: e.title, description: e.description, reason: e.supportReason, owner: who(e.organizer), participants: e.rewardSlots, rewardPerParticipant: e.rewardPerCheckIn, requested: e.subsidyAmount, responses: e.checkedInCount, createdAt: e.createdAt.toISOString() })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async overview(): Promise<AdminOverview> {
    const [surveys, events, fees, tutor] = await Promise.all([
      this.prisma.survey.findMany({ where: { subsidyStatus: { in: ['APPROVED', 'REJECTED', 'PENDING'] } }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.event.findMany({ where: { subsidyStatus: { in: ['APPROVED', 'REJECTED', 'PENDING'] } }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.ledgerTx.findMany({ where: { type: 'POST_FEE' }, select: { entries: { where: { walletId: 'wallet_system_burn' }, select: { delta: true } } } }),
      this.prisma.tutorBooking.aggregate({ _sum: { platformFee: true } }),
    ]);
    const history: SupportHistoryItem[] = [
      ...surveys.map((s) => ({ id: s.id, kind: 'SURVEY' as const, title: s.title, status: s.subsidyStatus, requested: s.subsidyAmount, approved: s.subsidyStatus === 'APPROVED' ? s.subsidyAmount : 0, participants: s.quota, reached: s.responsesCount, createdAt: s.createdAt.toISOString() })),
      ...events.map((e) => ({ id: e.id, kind: 'EVENT' as const, title: e.title, status: e.subsidyStatus, requested: e.subsidyAmount, approved: e.subsidyStatus === 'APPROVED' ? e.subsidyAmount : 0, participants: e.rewardSlots, reached: e.rewardedCount, createdAt: e.createdAt.toISOString() })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
    const postFees = fees.reduce((n, t) => n + t.entries.reduce((m, e) => m + e.delta, 0), 0);
    const tutorFees = tutor._sum.platformFee ?? 0;
    return { budget: await this.budget(), history, revenue: { postFees, tutorFees, total: postFees + tutorFees } };
  }
}


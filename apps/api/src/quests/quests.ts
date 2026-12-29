import { createHash } from 'node:crypto';
import { BadRequestException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { Prisma, SYSTEM_WALLETS } from '@tembo/db';
import {
  bi, bkkDay, levelOf, pick, QUEST_METRIC_LABEL, QUEST_METRIC_LINK, QUEST_RULES, QUESTS, questWindow, semesterLabel,
  type QuestClaimResult, type QuestDef, type QuestHistoryItem, type QuestMetric, type QuestOverview, type QuestView,
} from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications';
import { PrismaService } from '../prisma/prisma.service';
import { PolicyService } from '../policy/policy';

type Window = { key: string; start: Date; end: Date };

/**
 * ภารกิจ (Quest)
 * - ความคืบหน้าคำนวณจากข้อมูลจริงในช่วงเวลาของรอบ (วัน / สัปดาห์ จันทร์–อาทิตย์ / ภาคการศึกษา) ตามเวลาไทย
 * - รับรางวัล: QuestClaim (unique ต่อผู้ใช้ + ภารกิจ + รอบ) + Coin จาก SYSTEM_MINT ในธุรกรรมเดียว → รับซ้ำไม่ได้
 * - ภารกิจภาคการศึกษาเป็นด่านต่อกัน ต้องรับรางวัลด่านก่อนหน้าก่อน
 */
@Injectable()
export class QuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    private readonly policy: PolicyService,
  ) {}

  /** ภารกิจทั้งหมดหลังปรับค่าโดยแอดมิน + ภารกิจที่แอดมินเพิ่ม (พร้อมธง "รวมในการสุ่ม") */
  private async allDefs(): Promise<(QuestDef & { random: boolean })[]> {
    const { quests, customQuests } = await this.policy.settings();
    const base = QUESTS.filter((q) => quests[q.id]?.enabled !== false)
      .map((q) => ({ ...q, reward: quests[q.id]?.reward ?? q.reward, target: quests[q.id]?.target ?? q.target, random: q.period !== 'SEMESTER' && quests[q.id]?.random !== false }));
    const custom = (customQuests ?? []).filter((c) => c.enabled).map((c) => ({
      id: c.id, period: c.period, metric: c.metric, target: c.target, reward: c.reward,
      title: bi(c.title, c.title), description: QUEST_METRIC_LABEL[c.metric], link: QUEST_METRIC_LINK[c.metric], random: c.random,
    }));
    return [...base, ...custom];
  }

  /**
   * ภารกิจของผู้ใช้คนนี้ในรอบนี้: ถ้าแอดมินตั้งการสุ่ม (เช่น วันละ 3 ภารกิจ) → สุ่มจากภารกิจที่ "รวมในการสุ่ม"
   * แบบคงที่ต่อคนต่อรอบ (เปิดกี่ครั้งก็ได้ชุดเดิม) · ภารกิจที่ไม่รวมในการสุ่มแสดงเสมอ · ภารกิจภาคการศึกษาไม่สุ่ม
   */
  private async defs(userId?: string, now = new Date()): Promise<QuestDef[]> {
    const all = await this.allDefs();
    const { questRandom } = await this.policy.settings();
    if (!userId) return all;
    const out: QuestDef[] = [];
    for (const q of all) {
      if (q.period === 'SEMESTER' || !q.random || !(questRandom?.[q.period] > 0)) { out.push(q); continue; }
    }
    for (const period of ['DAILY', 'WEEKLY'] as const) {
      const n = questRandom?.[period] ?? 0;
      if (n <= 0) continue;
      const key = questWindow(period, now).key;
      const pool = all.filter((q) => q.period === period && q.random)
        .map((q) => ({ q, h: createHash('sha256').update(`${userId}:${key}:${q.id}`).digest().readUInt32BE(0) }))
        .sort((a, b) => a.h - b.h).slice(0, n).map((x) => x.q);
      out.push(...pool);
    }
    // คงลำดับเดิม
    return all.filter((q) => out.includes(q));
  }

  /** บันทึกว่าผู้ใช้เปิดแอปวันนี้ + เวลาออนไลน์ล่าสุด (เรียกตอนโหลดหน้า /me) */
  async touch(userId: string, now = new Date()) {
    await this.prisma.userActiveDay.createMany({ data: [{ userId, day: bkkDay(now) }], skipDuplicates: true });
    await this.prisma.user.updateMany({
      where: { id: userId, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now.getTime() - 60_000) } }] },
      data: { lastSeenAt: now },
    });
  }

  private async count(userId: string, metric: QuestMetric, w: Window): Promise<number> {
    const inW = { gte: w.start, lt: w.end };
    const db = this.prisma;
    switch (metric) {
      case 'ACTIVE_TODAY':
        return db.userActiveDay.count({ where: { userId, day: bkkDay(w.start) } });
      case 'ACTIVE_DAYS':
        return db.userActiveDay.count({ where: { userId, day: { gte: bkkDay(w.start), lt: bkkDay(w.end) } } });
      case 'SURVEY_ANSWERED':
        return db.surveyResponse.count({ where: { userId, createdAt: inW } });
      case 'EVENT_REGISTERED':
        return db.eventRegistration.count({ where: { userId, createdAt: inW, OR: [{ status: { notIn: ['CANCELLED', 'REJECTED'] } }, { checkedInAt: { not: null } }] } });
      case 'EVENT_ATTENDED':
        return db.eventRegistration.count({ where: { userId, checkedInAt: inW } });
      case 'PROFILE_DONE': {
        const u = await db.user.findUnique({ where: { id: userId }, select: { cmuVerifiedAt: true, interests: true } });
        return u?.cmuVerifiedAt && u.interests.length > 0 ? 1 : 0;
      }
      case 'CHAT_CONNECTED':
        return db.conversation.count({ where: { status: 'ACCEPTED', createdAt: inW, OR: [{ aId: userId }, { bId: userId }] } });
      case 'POSTED': {
        const [s, e] = await Promise.all([
          db.survey.count({ where: { ownerId: userId, createdAt: inW } }),
          db.event.count({ where: { organizerId: userId, createdAt: inW, status: { not: 'REJECTED' } } }),
        ]);
        return s + e;
      }
      case 'RESPONSES_RECEIVED':
        return db.surveyResponse.count({ where: { survey: { ownerId: userId }, createdAt: inW } });
      case 'SAVED': {
        const [s, e] = await Promise.all([
          db.surveySave.count({ where: { userId, createdAt: inW } }),
          db.eventSave.count({ where: { userId, createdAt: inW } }),
        ]);
        return s + e;
      }
    }
  }

  private async streak(userId: string, now: Date) {
    const since = bkkDay(new Date(now.getTime() - 400 * 86_400_000));
    const days = new Set((await this.prisma.userActiveDay.findMany({ where: { userId, day: { gte: since } }, select: { day: true } })).map((d) => d.day));
    let n = 0;
    let cur = new Date(now);
    if (!days.has(bkkDay(cur))) cur = new Date(cur.getTime() - 86_400_000); // ยังไม่เข้าวันนี้ → นับถึงเมื่อวาน
    while (days.has(bkkDay(cur))) { n++; cur = new Date(cur.getTime() - 86_400_000); }
    return n;
  }

  async overview(userId: string, now = new Date()): Promise<QuestOverview> {
    const windows = { DAILY: questWindow('DAILY', now), WEEKLY: questWindow('WEEKLY', now), SEMESTER: questWindow('SEMESTER', now) };
    const claims = await this.prisma.questClaim.findMany({
      where: { userId, OR: Object.values(windows).map((w) => ({ periodKey: w.key })) },
    });
    const claimOf = (q: QuestDef) => claims.find((c) => c.questId === q.id && c.periodKey === windows[q.period].key);
    // นับครั้งเดียวต่อ metric + รอบ
    const cache = new Map<string, Promise<number>>();
    const progressOf = (q: QuestDef) => {
      const k = `${q.metric}:${q.period}`;
      if (!cache.has(k)) cache.set(k, this.count(userId, q.metric, windows[q.period]));
      return cache.get(k)!;
    };
    let prevClaimed = true;
    let stage = 0;
    const quests: QuestView[] = [];
    for (const q of await this.defs(userId, now)) {
      const c = claimOf(q);
      const progress = Math.min(q.target, await progressOf(q));
      const isMap = q.period === 'SEMESTER';
      if (isMap) stage++;
      const locked = isMap && !prevClaimed;
      const status = c ? 'CLAIMED' : locked ? 'LOCKED' : progress >= q.target ? 'READY' : 'IN_PROGRESS';
      if (isMap) prevClaimed = !!c;
      quests.push({
        id: q.id, period: q.period, title: q.title, description: q.description, link: q.link,
        target: q.target, progress: locked ? 0 : progress, reward: q.reward, status,
        stage: isMap ? stage : null, endsAt: windows[q.period].end.toISOString(), claimedAt: c?.createdAt.toISOString() ?? null,
      });
    }
    const sem = windows.SEMESTER;
    const [totalClaimed, semClaimed, streak, activeToday] = await Promise.all([
      this.prisma.questClaim.count({ where: { userId } }),
      this.prisma.questClaim.count({ where: { userId, createdAt: { gte: sem.start, lt: sem.end } } }),
      this.streak(userId, now),
      this.prisma.userActiveDay.count({ where: { userId, day: bkkDay(now) } }),
    ]);
    const lv = levelOf(totalClaimed);
    return {
      streak, activeToday: activeToday > 0,
      level: lv.level, levelName: lv.name, nextLevelAt: lv.nextLevelAt, totalClaimed,
      semester: { key: sem.key, label: semesterLabel(sem.key), claimed: semClaimed, goal: QUEST_RULES.SEMESTER_GOAL },
      quests, ready: quests.filter((q) => q.status === 'READY').length,
    };
  }

  async claim(userId: string, questId: string, now = new Date()): Promise<QuestClaimResult> {
    const def = (await this.defs(userId, now)).find((q) => q.id === questId);
    if (!def) throw new NotFoundException(bi('Quest not found', 'ไม่พบภารกิจ'));
    const before = await this.overview(userId, now);
    const view = before.quests.find((q) => q.id === questId)!;
    if (view.status === 'CLAIMED') throw new BadRequestException(bi('You already got this reward', 'รับรางวัลภารกิจนี้ไปแล้ว'));
    if (view.status === 'LOCKED') throw new BadRequestException(bi('Finish the previous quest first', 'ต้องทำภารกิจก่อนหน้าให้เสร็จก่อน'));
    if (view.status !== 'READY') throw new BadRequestException(bi(`Not finished yet (${view.progress}/${view.target})`, `ยังทำไม่ครบ (${view.progress}/${view.target})`));
    const w = questWindow(def.period, now);
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new NotFoundException(bi('Wallet not found', 'ไม่พบกระเป๋าเหรียญ'));
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.questClaim.create({ data: { userId, questId, periodKey: w.key, reward: def.reward, createdAt: now } });
        await this.ledger.post(tx, {
          type: 'QUEST_REWARD', idempotencyKey: `quest:${userId}:${questId}:${w.key}`,
          memo: bi(`Quest: ${pick(def.title, 'en')}`, `ภารกิจ: ${pick(def.title, 'th')}`),
          entries: [{ walletId: SYSTEM_WALLETS.MINT, delta: -def.reward }, { walletId: wallet.id, delta: def.reward }],
        });
        await this.notifications.notify(tx, [userId], {
          type: 'QUEST_COMPLETED', title: bi('Quest complete!', 'ภารกิจสำเร็จ!'),
          body: bi(`You earned ${def.reward} Coin`, `ได้รับ ${def.reward} เหรียญ`), link: '/quests',
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException(bi('You already got this reward', 'รับรางวัลภารกิจนี้ไปแล้ว'));
      throw e;
    }
    const overview = await this.overview(userId, now);
    const balance = (await this.prisma.wallet.findUnique({ where: { userId } }))!.balance;
    return { quest: overview.quests.find((q) => q.id === questId)!, reward: def.reward, balance, overview };
  }

  async history(userId: string): Promise<QuestHistoryItem[]> {
    const rows = await this.prisma.questClaim.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 });
    const { customQuests } = await this.policy.settings();
    const custom = (customQuests ?? []).map((c) => ({ id: c.id, title: bi(c.title, c.title), period: c.period }));
    return rows.map((r) => {
      const d = QUESTS.find((q) => q.id === r.questId) ?? custom.find((q) => q.id === r.questId);
      return { id: r.id, questId: r.questId, title: d?.title ?? r.questId, period: d?.period ?? 'DAILY', periodKey: r.periodKey, reward: r.reward, createdAt: r.createdAt.toISOString() };
    });
  }
}

@Controller('quests')
@UseGuards(AuthGuard)
export class QuestsController {
  constructor(private readonly quests: QuestsService) {}

  @Get()
  overview(@CurrentUser() u: AuthUser) { return this.quests.overview(u.id); }

  @Get('history')
  history(@CurrentUser() u: AuthUser) { return this.quests.history(u.id); }

  @Post(':id/claim')
  @HttpCode(200)
  claim(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.quests.claim(u.id, id); }
}

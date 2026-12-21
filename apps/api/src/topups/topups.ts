import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { SYSTEM_WALLETS } from '@tembo/db';
import type { CoinTopup } from '@tembo/db';
import { AdminTopupItem, bi, coinsToBaht, createTopupSchema, CreateTopupInput, reviewTopupSchema, ReviewTopupInput, TOPUP_RULES, TopupItem } from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications';
import { PrismaService } from '../prisma/prisma.service';

const NOT_FOUND = bi('Top-up request not found', 'ไม่พบคำขอเติมเหรียญ');
const baht = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/**
 * เติมเหรียญ: 10 เหรียญ = 1 บาท · ผู้ใช้สแกน QR พร้อมเพย์ของ TEMBO โอนเงิน → แนบสลิป + วันเวลาที่โอน
 * → แอดมินตรวจสลิปแล้วอนุมัติ (ใส่จำนวนเหรียญที่ได้จริง) หรือปฏิเสธพร้อมเหตุผล · เหรียญที่ซื้อแลกคืนเป็นเงินไม่ได้
 */
@Injectable()
export class TopupsService {
  constructor(private readonly prisma: PrismaService, private readonly ledger: LedgerService, private readonly notifications: NotificationsService) {}

  private item(t: CoinTopup): TopupItem {
    return {
      id: t.id, coins: t.coins, amountBaht: t.amountBaht, paidAt: t.paidAt.toISOString(), slipUrl: `/api/images/${t.slipImageId}`,
      status: t.status, creditedCoins: t.creditedCoins, note: t.note, reviewedAt: t.reviewedAt?.toISOString() ?? null, createdAt: t.createdAt.toISOString(),
    };
  }

  async mine(userId: string): Promise<TopupItem[]> {
    const rows = await this.prisma.coinTopup.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 30 });
    return rows.map((r) => this.item(r));
  }

  async create(userId: string, input: CreateTopupInput, now = new Date()): Promise<TopupItem> {
    if (input.paidAt.getTime() > now.getTime() + 5 * 60_000) throw new BadRequestException(bi('The transfer time can’t be in the future', 'วันเวลาที่โอนต้องไม่เป็นเวลาในอนาคต'));
    if (input.paidAt.getTime() < now.getTime() - TOPUP_RULES.MAX_PAID_DAYS_AGO * 86_400_000) {
      throw new BadRequestException(bi(`Transfers older than ${TOPUP_RULES.MAX_PAID_DAYS_AGO} days can’t be submitted. Please contact an admin.`, `แจ้งโอนย้อนหลังได้ไม่เกิน ${TOPUP_RULES.MAX_PAID_DAYS_AGO} วัน กรุณาติดต่อแอดมิน`));
    }
    const slip = await this.prisma.image.findUnique({ where: { id: input.slipImageId }, select: { ownerId: true, kind: true } });
    if (!slip || slip.ownerId !== userId || slip.kind !== 'SLIP') throw new BadRequestException(bi('Attach your transfer slip', 'แนบสลิปการโอนเงิน'));
    if (await this.prisma.coinTopup.count({ where: { slipImageId: input.slipImageId } })) throw new BadRequestException(bi('This slip has already been submitted', 'สลิปนี้ถูกส่งไปแล้ว'));
    if ((await this.prisma.coinTopup.count({ where: { userId, status: 'PENDING' } })) >= TOPUP_RULES.MAX_PENDING) {
      throw new BadRequestException(bi(`You already have ${TOPUP_RULES.MAX_PENDING} requests waiting for review`, `มีคำขอรอตรวจอยู่ ${TOPUP_RULES.MAX_PENDING} รายการแล้ว รอแอดมินตรวจก่อนนะ`));
    }
    const amountBaht = coinsToBaht(input.coins);
    const t = await this.prisma.$transaction(async (tx) => {
      const row = await tx.coinTopup.create({ data: { userId, coins: input.coins, amountBaht, paidAt: input.paidAt, slipImageId: input.slipImageId } });
      const [me, admins] = await Promise.all([
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { displayName: true, email: true } }),
        tx.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } }),
      ]);
      await this.notifications.notify(tx, admins.map((a) => a.id), {
        type: 'TOPUP_REQUESTED', title: bi('New top-up to review', 'มีคำขอเติมเหรียญใหม่'),
        body: bi(`${me.displayName ?? me.email} sent ${baht(amountBaht)} THB for ${input.coins.toLocaleString()} Coin`, `${me.displayName ?? me.email} โอน ${baht(amountBaht)} บาท ขอ ${input.coins.toLocaleString()} เหรียญ`),
        link: '/admin#topups',
      });
      return row;
    });
    return this.item(t);
  }

  async adminList(status?: string): Promise<AdminTopupItem[]> {
    const where = status === 'PENDING' || status === 'APPROVED' || status === 'REJECTED' ? { status } as const : {};
    const rows = await this.prisma.coinTopup.findMany({
      where, orderBy: status === 'PENDING' ? { createdAt: 'asc' } : { createdAt: 'desc' }, take: 100,
      include: { user: { select: { id: true, displayName: true, email: true, cmuVerifiedAt: true } }, reviewedBy: { select: { displayName: true, email: true } } },
    });
    return rows.map((r) => ({
      ...this.item(r),
      user: { id: r.user.id, name: r.user.displayName, email: r.user.email, verified: !!r.user.cmuVerifiedAt },
      reviewer: r.reviewedBy ? r.reviewedBy.displayName ?? r.reviewedBy.email : null,
    }));
  }

  async review(admin: AuthUser, id: string, input: ReviewTopupInput): Promise<TopupItem> {
    const out = await this.prisma.$transaction(async (tx) => {
      // ล็อกแถวกันแอดมินสองคนกดพร้อมกัน (เติมซ้ำ)
      await tx.$queryRaw`SELECT id FROM "CoinTopup" WHERE id = ${id} FOR UPDATE`;
      const t = await tx.coinTopup.findUnique({ where: { id } });
      if (!t) throw new NotFoundException(NOT_FOUND);
      if (t.status !== 'PENDING') throw new BadRequestException(bi('This request has already been reviewed', 'คำขอนี้ตรวจไปแล้ว'));
      if (!input.approve) {
        if (!input.note) throw new BadRequestException(bi('Give a reason so the member knows what to fix', 'กรุณาใส่เหตุผล เพื่อให้ผู้ใช้รู้ว่าต้องแก้อะไร'));
        const row = await tx.coinTopup.update({ where: { id }, data: { status: 'REJECTED', note: input.note, reviewedById: admin.id, reviewedAt: new Date() } });
        await this.notifications.notify(tx, [t.userId], {
          type: 'TOPUP_REJECTED', title: bi('Top-up not approved', 'คำขอเติมเหรียญไม่ผ่าน'),
          body: bi(`${t.coins.toLocaleString()} Coin (${baht(t.amountBaht)} THB): ${input.note}`, `${t.coins.toLocaleString()} เหรียญ (${baht(t.amountBaht)} บาท): ${input.note}`), link: '/coin/topup',
        });
        return row;
      }
      const credited = input.creditedCoins ?? t.coins;
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId: t.userId } });
      await this.ledger.post(tx, {
        type: 'COIN_PURCHASE', idempotencyKey: `topup:${t.id}`,
        memo: bi(`Top-up ${baht(t.amountBaht)} THB`, `เติมเหรียญ ${baht(t.amountBaht)} บาท`),
        entries: [{ walletId: SYSTEM_WALLETS.MINT, delta: -credited }, { walletId: wallet.id, delta: credited }],
      });
      const row = await tx.coinTopup.update({ where: { id }, data: { status: 'APPROVED', creditedCoins: credited, note: input.note || null, reviewedById: admin.id, reviewedAt: new Date() } });
      await this.notifications.notify(tx, [t.userId], {
        type: 'TOPUP_APPROVED', title: bi(`+${credited.toLocaleString()} Coin added`, `เติมเหรียญสำเร็จ +${credited.toLocaleString()} เหรียญ`),
        body: credited === t.coins
          ? bi(`Your ${baht(t.amountBaht)} THB transfer was confirmed.`, `ตรวจสลิป ${baht(t.amountBaht)} บาทเรียบร้อย`)
          : bi(`You asked for ${t.coins.toLocaleString()} Coin; the admin added ${credited.toLocaleString()}.${input.note ? ` ${input.note}` : ''}`, `ขอ ${t.coins.toLocaleString()} เหรียญ แอดมินเติมให้ ${credited.toLocaleString()} เหรียญ${input.note ? ` · ${input.note}` : ''}`),
        link: '/coin',
      });
      return row;
    });
    return this.item(out);
  }
}

@Controller('topups')
@UseGuards(AuthGuard)
export class TopupsController {
  constructor(private readonly topups: TopupsService) {}
  @Get() mine(@CurrentUser() u: AuthUser) { return this.topups.mine(u.id); }
  @Post() @HttpCode(201)
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createTopupSchema)) body: CreateTopupInput) { return this.topups.create(u.id, body); }
}

@Controller('admin/topups')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminTopupsController {
  constructor(private readonly topups: TopupsService) {}
  @Get() list(@Query('status') status?: string) { return this.topups.adminList(status); }
  @Post(':id/review') @HttpCode(200)
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(reviewTopupSchema)) body: ReviewTopupInput) { return this.topups.review(u, id, body); }
}


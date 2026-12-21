import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AdminSummary } from '@tembo/shared';
import { AuthGuard, Roles, RolesGuard } from './common/auth';
import { PrismaService } from './prisma/prisma.service';

/** ตัวเลขงานค้างของแอดมิน (แสดงเป็นป้ายในเมนูหน้าแอดมิน) */
@Controller('admin/summary')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminSummaryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async summary(): Promise<AdminSummary> {
    const p = this.prisma;
    const [topups, events, supportSurveys, supportEvents, redemptions, disputes, reports] = await Promise.all([
      p.coinTopup.count({ where: { status: 'PENDING' } }),
      p.event.count({ where: { status: 'PENDING_REVIEW' } }),
      p.survey.count({ where: { subsidyStatus: 'PENDING' } }),
      p.event.count({ where: { subsidyStatus: 'PENDING' } }),
      p.rewardRedemption.count({ where: { status: 'PENDING' } }),
      p.tutorBooking.count({ where: { status: 'DISPUTED' } }),
      p.userReport.count({ where: { resolvedAt: null } }),
    ]);
    return { topups, events, support: supportSurveys + supportEvents, redemptions, disputes, reports };
  }
}

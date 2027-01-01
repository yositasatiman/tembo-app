import { Controller, Get, UseGuards } from '@nestjs/common';
import { bi, type AdminActivityItem, type AdminStats, type AdminSummary } from '@tembo/shared';
import { AuthGuard, Roles, RolesGuard } from './common/auth';
import { PrismaService } from './prisma/prisma.service';

/** ตัวเลขงานค้าง / ตัวเลขแยกสถานะ / กิจกรรมล่าสุด ของหน้าแอดมิน */
@Controller('admin/summary')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminSummaryController {
  constructor(private readonly prisma: PrismaService) {}

  /** งานค้าง (ป้ายตัวเลขในเมนู) */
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
    const tutorPosts = await p.tutorPost.count({ where: { status: 'PENDING', archivedAt: null } });
    return { topups, events, tutorPosts, support: supportSurveys + supportEvents, redemptions, disputes, reports };
  }

  /** ตัวเลขแยกสถานะ สำหรับการ์ดสรุปของแต่ละหน้า */
  @Get('stats')
  async stats(): Promise<AdminStats> {
    const p = this.prisma;
    const [tp, ta, tr, ep, ea, er, rn, rv, rr, dp, dd] = await Promise.all([
      p.coinTopup.count({ where: { status: 'PENDING' } }),
      p.coinTopup.count({ where: { status: 'APPROVED' } }),
      p.coinTopup.count({ where: { status: 'REJECTED' } }),
      p.event.count({ where: { status: 'PENDING_REVIEW' } }),
      p.event.count({ where: { reviewedAt: { not: null }, status: { in: ['PUBLISHED', 'ENDED', 'CANCELLED'] } } }),
      p.event.count({ where: { status: 'REJECTED' } }),
      p.userReport.count({ where: { resolvedAt: null, reviewingAt: null } }),
      p.userReport.count({ where: { resolvedAt: null, reviewingAt: { not: null } } }),
      p.userReport.count({ where: { resolvedAt: { not: null } } }),
      p.tutorBooking.count({ where: { status: 'DISPUTED' } }),
      p.tutorBooking.count({ where: { adminDecidedAt: { not: null } } }),
    ]);
    const [tpp, tpa, tpr] = await Promise.all((['PENDING', 'APPROVED', 'REJECTED'] as const).map((status) => p.tutorPost.count({ where: { status, archivedAt: null } })));
    return {
      tutorPosts: { pending: tpp, approved: tpa, rejected: tpr },
      topups: { pending: tp, approved: ta, rejected: tr },
      events: { pending: ep, approved: ea, rejected: er, reviewed: ea + er },
      reports: { new: rn, reviewing: rv, resolved: rr },
      disputes: { pending: dp, decided: dd },
    };
  }

  /** งานที่แอดมินตัดสินล่าสุด (รวมทุกหมวด) */
  @Get('activity')
  async activity(): Promise<AdminActivityItem[]> {
    const p = this.prisma;
    const take = 8;
    const [topups, events, surveys, subEvents, redemptions, disputes, reports] = await Promise.all([
      p.coinTopup.findMany({ where: { reviewedAt: { not: null } }, orderBy: { reviewedAt: 'desc' }, take, include: { user: { select: { displayName: true, email: true } } } }),
      p.event.findMany({ where: { reviewedAt: { not: null } }, orderBy: { reviewedAt: 'desc' }, take, select: { id: true, title: true, status: true, reviewedAt: true } }),
      p.survey.findMany({ where: { subsidyStatus: { in: ['APPROVED', 'REJECTED'] } }, orderBy: { updatedAt: 'desc' }, take, select: { id: true, title: true, subsidyStatus: true, updatedAt: true } }),
      p.event.findMany({ where: { subsidyStatus: { in: ['APPROVED', 'REJECTED'] } }, orderBy: { updatedAt: 'desc' }, take, select: { id: true, title: true, subsidyStatus: true, updatedAt: true } }),
      p.rewardRedemption.findMany({ where: { decidedAt: { not: null } }, orderBy: { decidedAt: 'desc' }, take, include: { reward: { select: { title: true } } } }),
      p.tutorBooking.findMany({ where: { adminDecidedAt: { not: null } }, orderBy: { adminDecidedAt: 'desc' }, take, select: { id: true, code: true, status: true, adminDecidedAt: true } }),
      p.userReport.findMany({ where: { resolvedAt: { not: null } }, orderBy: { resolvedAt: 'desc' }, take, include: { reported: { select: { displayName: true } } } }),
    ]);
    const ok = bi('Approved', 'อนุมัติ');
    const no = bi('Rejected', 'ไม่อนุมัติ');
    const items: AdminActivityItem[] = [
      ...topups.map((r) => ({ id: `t-${r.id}`, kind: 'TOPUP' as const, title: r.user.displayName ?? r.user.email, result: r.status === 'APPROVED' ? ok : no, at: r.reviewedAt!.toISOString(), link: '/admin/topups' })),
      ...events.map((r) => ({ id: `e-${r.id}`, kind: 'EVENT' as const, title: r.title, result: r.status === 'REJECTED' ? no : ok, at: r.reviewedAt!.toISOString(), link: `/events/${r.id}` })),
      ...[...surveys, ...subEvents].map((r) => ({ id: `s-${r.id}`, kind: 'SUPPORT' as const, title: r.title, result: r.subsidyStatus === 'APPROVED' ? ok : no, at: r.updatedAt.toISOString(), link: '/admin/support' })),
      ...redemptions.map((r) => ({ id: `r-${r.id}`, kind: 'REDEMPTION' as const, title: r.reward.title, result: r.status === 'FULFILLED' ? bi('Handed over', 'ส่งมอบแล้ว') : bi('Cancelled', 'ยกเลิก'), at: r.decidedAt!.toISOString(), link: '/admin/rewards' })),
      ...disputes.map((r) => ({ id: `d-${r.id}`, kind: 'DISPUTE' as const, title: r.code, result: { COMPLETED: bi('Lesson happened', 'เรียนแล้ว'), REFUNDED: bi('Refunded', 'คืนเงิน'), NO_SHOW: bi('Student no-show', 'ผู้เรียนไม่มา') }[r.status as string] ?? r.status, at: r.adminDecidedAt!.toISOString(), link: '/admin/disputes' })),
      ...reports.map((r) => ({ id: `u-${r.id}`, kind: 'REPORT' as const, title: r.reported.displayName ?? '—', result: bi('Reviewed', 'ตรวจแล้ว'), at: r.resolvedAt!.toISOString(), link: '/admin/reports' })),
    ];
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  }
}

import { Body, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ActiveAds, AD_PLACEMENT_LABEL, adInquirySchema, AdInput, adInputSchema, AdItem, bi, FeedItem, pick } from '@tembo/shared';
import { ChatService } from '../chat/chat';
import type { Ad } from '@tembo/db';
import type { z } from 'zod';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { SurveysService } from '../surveys/surveys.service';
import { TutorsService } from '../tutors/tutors.service';

const toItem = (a: Ad): AdItem => ({
  id: a.id, kind: a.kind, title: a.title, body: a.body, advertiser: a.advertiser, imageUrl: a.imageUrl, linkUrl: a.linkUrl,
  targetType: a.targetType as AdItem['targetType'], targetId: a.targetId, startsAt: a.startsAt.toISOString(), endsAt: a.endsAt.toISOString(),
  active: a.active, priceNote: a.priceNote, impressions: a.impressions, clicks: a.clicks,
  slot: a.slot === 'SIDE' ? 'SIDE' : 'TOP', paymentStatus: (['UNPAID', 'PAID'].includes(a.paymentStatus) ? a.paymentStatus : 'FREE') as AdItem['paymentStatus'],
});
type AdData = z.output<typeof adInputSchema>;
const data = (i: AdData) => ({
  kind: i.kind, title: i.title, body: i.body || null, advertiser: i.advertiser, imageUrl: i.imageUrl || null, linkUrl: i.linkUrl || null,
  targetType: i.kind === 'FEATURED' ? i.targetType ?? null : null, targetId: i.kind === 'FEATURED' ? i.targetId ?? null : null,
  startsAt: i.startsAt, endsAt: i.endsAt, active: i.active, priceNote: i.priceNote || null, slot: i.kind === 'BANNER' ? i.slot : 'TOP', paymentStatus: i.paymentStatus,
});

/**
 * โฆษณาและประชาสัมพันธ์ (แอดมินจัดการ) — Banner บนหน้า All / Feed และ Featured Post ที่ปักหมุดบนสุด
 * ผู้ลงโฆษณาติดต่อแอดมินนอกระบบ แอดมินกำหนดราคา/รูปแบบ/ช่วงเวลา แล้วเปิดใช้งาน · ทุกชิ้นแสดงป้าย "ได้รับการสนับสนุน"
 */
@Injectable()
export class AdsService {
  constructor(private readonly prisma: PrismaService, private readonly surveys: SurveysService, private readonly events: EventsService, private readonly tutors: TutorsService) {}

  async active(viewer: AuthUser, now = new Date()): Promise<ActiveAds> {
    const rows = await this.prisma.ad.findMany({ where: { active: true, startsAt: { lte: now }, endsAt: { gt: now } }, orderBy: { startsAt: 'desc' }, take: 20 });
    if (rows.length) await this.prisma.ad.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { impressions: { increment: 1 } } });
    const featured: ActiveAds['featured'] = [];
    for (const a of rows.filter((r) => r.kind === 'FEATURED' && r.targetId)) {
      const reasons = [bi('Sponsored', 'ได้รับการสนับสนุน')];
      try {
        let it: FeedItem | null = null;
        if (a.targetType === 'SURVEY') {
          const s = await this.surveys.detail(a.targetId!, viewer.id);
          if (s.status === 'OPEN' && !s.isMine) it = { kind: 'survey', id: s.id, score: 0, reasons, survey: s };
        } else if (a.targetType === 'EVENT') {
          const e = await this.events.detail(a.targetId!, viewer);
          if (e.status === 'PUBLISHED' && !e.isOrganizer) it = { kind: 'event', id: e.id, score: 0, reasons, event: e };
        } else if (a.targetType === 'TUTOR') {
          const t = await this.tutors.detail(viewer.id, a.targetId!);
          if (!t.isMine) it = { kind: 'tutor', id: t.id, score: 0, reasons, tutor: t };
        }
        if (it) featured.push({ ...it, adId: a.id });
      } catch { /* โพสต์ถูกลบ/เข้าถึงไม่ได้ → ข้าม */ }
    }
    const banners = rows.filter((r) => r.kind === 'BANNER');
    const side = banners.find((r) => r.slot === 'SIDE');
    return { banners: banners.filter((r) => r.slot !== 'SIDE').map(toItem), featured: featured.slice(0, 3), side: side ? toItem(side) : null };
  }

  click(id: string) { return this.prisma.ad.updateMany({ where: { id }, data: { clicks: { increment: 1 } } }); }

  async list() { return (await this.prisma.ad.findMany({ orderBy: [{ active: 'desc' }, { startsAt: 'desc' }] })).map(toItem); }
  async create(adminId: string, i: AdData) { return toItem(await this.prisma.ad.create({ data: { ...data(i), createdById: adminId } })); }
  async update(id: string, i: AdData) {
    if (!(await this.prisma.ad.findUnique({ where: { id } }))) throw new NotFoundException(bi('Ad not found', 'ไม่พบโฆษณา'));
    return toItem(await this.prisma.ad.update({ where: { id }, data: data(i) }));
  }
  async remove(id: string) { await this.prisma.ad.deleteMany({ where: { id } }); return { ok: true }; }
}

@Controller('ads')
@UseGuards(AuthGuard)
export class AdsController {
  constructor(private readonly ads: AdsService, private readonly chat: ChatService) {}

  /** ปุ่ม "สนใจลงโฆษณา": ส่งข้อความหาแอดมินในแชท แล้วเปิดห้องแชทนั้น */
  @Post('inquiry')
  @HttpCode(200)
  inquiry(@CurrentUser() u: AuthUser, @Body(new ZodPipe(adInquirySchema)) b: z.output<typeof adInquirySchema>) {
    const lines = [
      '📣 สนใจลงโฆษณากับ TEMBO',
      `ตำแหน่งที่สนใจ: ${pick(AD_PLACEMENT_LABEL[b.placement], 'th')}`,
      b.organization ? `หน่วยงาน/ร้าน: ${b.organization}` : null,
      b.note ? `รายละเอียด: ${b.note}` : null,
      'รบกวนแจ้งราคาและรูปแบบที่ลงได้ด้วยครับ/ค่ะ',
    ].filter(Boolean);
    return this.chat.contactAdmin(u.id, lines.join('\n'));
  }
  @Get('active') active(@CurrentUser() u: AuthUser) { return this.ads.active(u); }
  @Post(':id/click') @HttpCode(200) async click(@Param('id') id: string) { await this.ads.click(id); return { ok: true }; }
}

@Controller('admin/ads')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminAdsController {
  constructor(private readonly ads: AdsService) {}
  @Get() list() { return this.ads.list(); }
  @Post() create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(adInputSchema)) b: AdData) { return this.ads.create(u.id, b); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(adInputSchema)) b: AdData) { return this.ads.update(id, b); }
  @Delete(':id') remove(@Param('id') id: string) { return this.ads.remove(id); }
}
export type { AdInput };

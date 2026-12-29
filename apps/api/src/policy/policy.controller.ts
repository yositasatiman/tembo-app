import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { LoginSlidesResponse, PlatformSettings, platformSettingsSchema, reviewSupportSchema } from '@tembo/shared';
import type { z } from 'zod';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { SurveysService } from '../surveys/surveys.service';
import { PolicyService } from './policy';

/** ผู้ใช้: ดูสิทธิ์โพสต์เดือนนี้ + ค่าตั้งสาธารณะ */
@Controller('policy')
@UseGuards(AuthGuard)
export class PolicyController {
  constructor(private readonly policy: PolicyService, private readonly prisma: PrismaService) {}

  @Get()
  async mine(@CurrentUser() u: AuthUser) {
    const [allowance, s, budget] = await Promise.all([this.policy.allowance(this.prisma, u.id), this.policy.settings(), this.policy.budget()]);
    return { allowance, tutorFeePercent: s.tutorFeePercent, unverifiedCanPost: s.unverifiedCanPost, support: { ...budget, remaining: Math.max(0, budget.remaining - budget.pending) } };
  }
}

/** สาธารณะ (ไม่ต้องเข้าสู่ระบบ): สไลด์โปสเตอร์ของหน้าเข้าสู่ระบบ */
@Controller('public')
export class PublicPolicyController {
  constructor(private readonly policy: PolicyService) {}

  @Get('login-slides')
  async loginSlides(): Promise<LoginSlidesResponse> {
    const s = await this.policy.settings();
    return { slides: s.loginSlides, seconds: s.loginSlideSeconds };
  }
}

/** แอดมิน: ตั้งค่าแพลตฟอร์ม / คำขอสนับสนุน / งบและรายได้ */
@Controller('admin/policy')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminPolicyController {
  constructor(private readonly policy: PolicyService, private readonly surveys: SurveysService, private readonly events: EventsService) {}

  @Get('settings') settings() { return this.policy.settings(); }

  @Put('settings')
  save(@CurrentUser() u: AuthUser, @Body(new ZodPipe(platformSettingsSchema)) body: z.output<typeof platformSettingsSchema>) {
    return this.policy.saveSettings(u.id, body as PlatformSettings);
  }

  @Get('support') queue() { return this.policy.supportQueue(); }
  @Get('overview') overview() { return this.policy.overview(); }

  @Post('support/:kind/:id')
  @HttpCode(200)
  async review(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Param('id') id: string, @Body(new ZodPipe(reviewSupportSchema)) body: z.output<typeof reviewSupportSchema>) {
    if (kind === 'survey') await this.surveys.reviewSubsidy(u.id, id, body.approve, body.note, body.amount);
    else if (kind === 'event') await this.events.reviewSupport(u.id, id, body.approve, body.note, body.amount);
    else throw new BadRequestException('kind');
    return { ok: true };
  }
}

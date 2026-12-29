import type { z } from 'zod';
import { Body, Controller, Query, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import {
  acceptTermsSchema, RequestCmuEmailInput, requestCmuEmailSchema, UpdateProfileInput, updateProfileSchema, preferencesSchema,
  VerifyCmuEmailInput, verifyCmuEmailSchema,
  COIN_PERIODS, type CoinPeriod,
} from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { UsersService } from './users.service';
import { QuestsService } from '../quests/quests';

@Controller('me')
@UseGuards(AuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService, private readonly quests: QuestsService) {}

  @Get()
  async me(@CurrentUser() u: AuthUser) {
    // นับวันที่เข้าแอป (streak / ภารกิจรายวัน) + สถานะออนไลน์ในแชท — ล้มเหลวก็ไม่กระทบหน้าเว็บ
    await this.quests.touch(u.id).catch(() => undefined);
    return this.users.me(u.id);
  }

  /** ยอมรับข้อกำหนด/นโยบาย — ต้องส่งเลขฉบับที่อ่าน (กันยอมรับฉบับเก่าจากหน้าที่เปิดค้างไว้) */
  @Post('terms')
  @HttpCode(200)
  acceptTerms(@CurrentUser() u: AuthUser, @Body(new ZodPipe(acceptTermsSchema)) _body: unknown) {
    return this.users.acceptTerms(u.id);
  }

  @Patch('profile')
  updateProfile(@CurrentUser() u: AuthUser, @Body(new ZodPipe(updateProfileSchema)) body: UpdateProfileInput) {
    return this.users.updateProfile(u.id, body);
  }

  @Patch('preferences')
  updatePreferences(@CurrentUser() u: AuthUser, @Body(new ZodPipe(preferencesSchema)) body: z.output<typeof preferencesSchema>) {
    return this.users.updatePreferences(u.id, body);
  }

  @Post('cmu-email/request')
  @HttpCode(200)
  async requestCmu(@CurrentUser() u: AuthUser, @Body(new ZodPipe(requestCmuEmailSchema)) body: RequestCmuEmailInput) {
    await this.users.requestCmuVerification(u.id, body.cmuEmail);
    return { ok: true };
  }

  @Post('cmu-email/verify')
  @HttpCode(200)
  verifyCmu(@CurrentUser() u: AuthUser, @Body(new ZodPipe(verifyCmuEmailSchema)) body: VerifyCmuEmailInput) {
    return this.users.confirmCmuVerification(u.id, body.code);
  }

  @Get('wallet')
  wallet(@CurrentUser() u: AuthUser, @Query('limit') limit?: string, @Query('before') before?: string, @Query('period') period?: string) {
    const b = before ? new Date(before) : undefined;
    const p = (COIN_PERIODS as readonly string[]).includes(period ?? '') ? (period as CoinPeriod) : 'all';
    return this.users.wallet(u.id, Number(limit) || 20, b && !Number.isNaN(b.getTime()) ? b : undefined, p);
  }
}

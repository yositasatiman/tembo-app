import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { z } from 'zod';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { RequestOtpInput, requestOtpSchema, setPasswordSchema, VerifyOtpInput, verifyOtpSchema } from '@tembo/shared';
import { ACCESS_COOKIE, AuthGuard, AuthUser, CurrentUser, REFRESH_COOKIE } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { config } from '../config';
import { UsersService } from '../users/users.service';
import { AuthService, IssuedTokens } from './auth.service';

function cookieBase(): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };
}

export function setAuthCookies(res: Response, t: IssuedTokens) {
  res.cookie(ACCESS_COOKIE, t.accessToken, { ...cookieBase(), maxAge: config.accessTokenTtlSec * 1000 });
  res.cookie(REFRESH_COOKIE, t.refreshToken, { ...cookieBase(), maxAge: config.refreshTokenTtlDays * 86_400_000 });
}

@Controller('auth')
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly users: UsersService) {}

  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body(new ZodPipe(requestOtpSchema)) body: RequestOtpInput) {
    return this.auth.requestLoginOtp(body.email, body.password, body.reset, body.mode);
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(
    @Body(new ZodPipe(verifyOtpSchema)) body: VerifyOtpInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, isNew, tokens } = await this.auth.login(body.email, body.code, body.referralCode, req.headers['user-agent'], { ticket: body.ticket, reset: body.reset, mode: body.mode });
    setAuthCookies(res, tokens);
    return { isNew, me: await this.users.me(user.id) };
  }

  /** ตั้ง/เปลี่ยนรหัสผ่าน (ต้องล็อกอินอยู่) */
  @Post('password')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async setPassword(@CurrentUser() u: AuthUser, @Req() req: Request, @Body(new ZodPipe(setPasswordSchema)) body: z.output<typeof setPasswordSchema>) {
    // เปลี่ยนรหัสผ่าน: ออกจากระบบเครื่องอื่นทั้งหมด เครื่องนี้ใช้ต่อได้
    await this.auth.setPassword(u.id, body.password, body.currentPassword, await this.auth.familyOf(req.cookies?.[ACCESS_COOKIE]));
    return this.users.me(u.id);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tokens = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE], req.headers['user-agent']);
    setAuthCookies(res, tokens);
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE], await this.auth.familyOf(req.cookies?.[ACCESS_COOKIE]));
    res.clearCookie(ACCESS_COOKIE, cookieBase());
    res.clearCookie(REFRESH_COOKIE, cookieBase());
    return { ok: true };
  }
}

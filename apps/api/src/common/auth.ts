import { bi } from '@tembo/shared';
import {
  CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable,
  SetMetadata, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';

export const ACCESS_COOKIE = 'tembo_at';
export const REFRESH_COOKIE = 'tembo_rt';

export interface AuthUser { id: string; role: 'MEMBER' | 'ADMIN' }
/** payload ของ access token: fid = familyId ของเซสชันที่ออก token นี้ */
export interface AccessPayload { sub: string; role: AuthUser['role']; fid?: string }

/**
 * ตรวจ access token: ลายเซ็นถูก + ยังไม่หมดอายุ + เซสชัน (family) ยังไม่ถูกยกเลิก
 * — ออกจากระบบ / เปลี่ยนหรือรีเซ็ตรหัสผ่าน / ตรวจพบ refresh token ถูกใช้ซ้ำ → token ที่ออกไปแล้วใช้ไม่ได้ทันที
 * คืน null ถ้าใช้ไม่ได้
 */
export async function verifyAccessToken(jwt: JwtService, prisma: PrismaService, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const p = await jwt.verifyAsync<AccessPayload & { typ?: string }>(token).catch(() => null);
  if (!p || typeof p.sub !== 'string' || p.typ || typeof p.fid !== 'string') return null;
  const live = await prisma.session.findFirst({
    where: { familyId: p.fid, userId: p.sub, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return live ? { id: p.sub, role: p.role } : null;
}

/** ต้องล็อกอิน: ตรวจ access token จาก HttpOnly cookie และสถานะเซสชันในฐานข้อมูล */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedException(bi('Please log in', 'กรุณาเข้าสู่ระบบ'));
    const user = await verifyAccessToken(this.jwt, this.prisma, token);
    if (!user) throw new UnauthorizedException(bi('Your session has expired', 'เซสชันหมดอายุ'));
    req.user = user;
    return true;
  }
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: AuthUser['role'][]) => SetMetadata(ROLES_KEY, roles);

/** ใช้คู่กับ AuthGuard: @UseGuards(AuthGuard, RolesGuard) @Roles('ADMIN') */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<AuthUser['role'][]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user || !roles.includes(user.role)) throw new ForbiddenException(bi('You do not have permission', 'ไม่มีสิทธิ์'));
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});

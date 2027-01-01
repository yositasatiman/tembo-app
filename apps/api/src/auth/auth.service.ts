import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomInt } from 'crypto';
import { Prisma, SYSTEM_WALLETS, User } from '@tembo/db';
import { AuthMode, COIN_RULES, bi, PASSWORD_RULES, RequestOtpResponse } from '@tembo/shared';
import { hashPassword, verifyPassword } from './password';
import { config } from '../config';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { OtpService } from './otp.service';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ไม่มี 0/O/1/I เพื่อลดการอ่านผิด
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface IssuedTokens { accessToken: string; refreshToken: string }

const REFRESH_REUSE_GRACE_MS = 30_000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly ledger: LedgerService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * ขั้นแรกของการล็อกอิน
   * - บัญชีที่ตั้งรหัสผ่านแล้ว: ต้องส่งรหัสผ่านที่ถูกต้องก่อน จึงจะส่ง OTP + ออก ticket (ใช้คู่กับ OTP ภายใน 10 นาที)
   * - บัญชีใหม่ / ยังไม่มีรหัสผ่าน / ลืมรหัสผ่าน (reset): ส่ง OTP เลย แล้วบังคับตั้งรหัสผ่านหลังเข้าสู่ระบบ
   */
  async requestLoginOtp(email: string, password?: string, reset?: boolean, mode?: AuthMode): Promise<RequestOtpResponse> {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true, passwordFails: true, passwordLockedUntil: true } });
    const sent = { otpSent: true, expiresInMin: config.otp.ttlMin, resendInSec: config.otp.resendCooldownSec };
    // ไม่ระบุโหมด (API รุ่นเก่า — หน้าเว็บส่งโหมดเสมอ): ตอบเหมือนกันทุกกรณีเพื่อไม่ให้เดาได้ว่าอีเมลไหนมีบัญชี
    // อีเมลใหม่/บัญชีที่ยังไม่มีรหัสผ่าน ยังได้รหัสทางอีเมลตามเดิม แต่คำตอบไม่บอก · ใส่รหัสผ่านกับอีเมลที่ไม่มีบัญชี = "อีเมลหรือรหัสผ่านไม่ถูกต้อง"
    if (!mode && !reset) {
      if (!password) {
        if (!user?.passwordHash) await this.otp.issue('LOGIN', email);
        return { needsPassword: true, otpSent: false };
      }
      if (!user) throw new UnauthorizedException(bi('Wrong email or password', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'));
    }
    // สมัครใหม่: อีเมลที่มีบัญชีแล้วสมัครซ้ำไม่ได้
    if (mode === 'signup') {
      if (user) throw new ConflictException(bi('This email already has an account. Please sign in instead.', 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบแทน'));
      await this.otp.issue('LOGIN', email);
      return { needsPassword: false, ...sent };
    }
    // เข้าสู่ระบบ: อีเมลที่ไม่มีบัญชี ตอบเหมือน "รหัสผ่านผิด" ไม่บอกว่ามีบัญชีหรือไม่ และไม่ส่ง OTP / ไม่สร้างบัญชี
    if (mode === 'signin' && !user) {
      if (reset) return { needsPassword: false, ...sent };
      if (!password) return { needsPassword: true, otpSent: false };
      throw new UnauthorizedException(bi('Wrong email or password', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'));
    }
    if (!user?.passwordHash || reset) {
      await this.otp.issue('LOGIN', email);
      return { needsPassword: false, ...sent };
    }
    if (!password) return { needsPassword: true, otpSent: false };
    await this.checkPassword(user, password);
    await this.otp.issue('LOGIN', email);
    const ticket = await this.jwt.signAsync({ sub: user.id, typ: 'pw', email }, { expiresIn: 600 });
    return { needsPassword: true, ...sent, ticket };
  }

  /** ตรวจรหัสผ่าน + ล็อก 15 นาทีเมื่อผิดติดกัน 5 ครั้ง */
  async checkPassword(user: { id: string; passwordHash: string | null; passwordFails: number; passwordLockedUntil: Date | null }, password: string) {
    if (user.passwordLockedUntil && user.passwordLockedUntil > new Date()) {
      const min = Math.ceil((user.passwordLockedUntil.getTime() - Date.now()) / 60_000);
      throw new HttpException(bi(`Too many wrong passwords. Try again in ${min} min or reset your password.`, `ใส่รหัสผ่านผิดหลายครั้ง ลองใหม่ใน ${min} นาที หรือกด "ลืมรหัสผ่าน"`), HttpStatus.TOO_MANY_REQUESTS);
    }
    if (await verifyPassword(password, user.passwordHash)) {
      if (user.passwordFails) await this.prisma.user.update({ where: { id: user.id }, data: { passwordFails: 0, passwordLockedUntil: null } });
      return;
    }
    const fails = user.passwordFails + 1;
    const lock = fails >= PASSWORD_RULES.MAX_FAILS;
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordFails: lock ? 0 : fails, passwordLockedUntil: lock ? new Date(Date.now() + PASSWORD_RULES.LOCK_MINUTES * 60_000) : null } });
    throw new UnauthorizedException(bi('Wrong email or password', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'));
  }

  /** ตั้ง/เปลี่ยนรหัสผ่าน — ถ้ามีรหัสเดิมต้องยืนยันรหัสเดิม */
  async setPassword(userId: string, password: string, currentPassword?: string, keepFamily?: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, passwordHash: true, passwordFails: true, passwordLockedUntil: true } });
    if (u.passwordHash) {
      if (!currentPassword) throw new BadRequestException(bi('Enter your current password', 'กรอกรหัสผ่านปัจจุบัน'));
      await this.checkPassword(u, currentPassword);
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(password), passwordSetAt: new Date(), passwordFails: 0, passwordLockedUntil: null } });
    // เปลี่ยนรหัสผ่าน (ไม่ใช่ตั้งครั้งแรก): ออกจากระบบทุกเครื่อง ยกเว้นเครื่องที่กำลังใช้อยู่ (ถ้าระบุ)
    if (u.passwordHash) await this.revokeAll(userId, keepFamily);
  }

  /** ยกเลิกทุกเซสชันของผู้ใช้ (ยกเว้น family ที่ระบุ) → refresh token และ access token เดิมใช้ไม่ได้ทันที */
  async revokeAll(userId: string, keepFamily?: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(keepFamily ? { NOT: { familyId: keepFamily } } : {}) },
      data: { revokedAt: new Date() },
    });
  }

  /** ยืนยัน OTP → หาผู้ใช้หรือสร้างบัญชีใหม่ (พร้อมกระเป๋าและโบนัสสมัคร) → ออก token */
  async login(email: string, code: string, referralCode: string | undefined, userAgent?: string, opts: { ticket?: string; reset?: boolean; mode?: AuthMode } = {}) {
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
    if (opts.mode === 'signin' && !existing) throw new BadRequestException(bi('The code is incorrect or has expired', 'รหัสไม่ถูกต้องหรือหมดอายุ'));
    if (opts.mode === 'signup' && existing) throw new ConflictException(bi('This email already has an account. Please sign in instead.', 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบแทน'));
    // บัญชีที่มีรหัสผ่าน: OTP อย่างเดียวไม่พอ ต้องผ่านขั้นรหัสผ่านมาแล้ว (หรือกำลังรีเซ็ตรหัสผ่าน)
    if (existing?.passwordHash && !opts.reset) {
      const ok = opts.ticket && await this.jwt.verifyAsync<{ sub: string; typ: string; email: string }>(opts.ticket).then((t) => t.typ === 'pw' && t.sub === existing.id && t.email === email).catch(() => false);
      if (!ok) throw new ForbiddenException(bi('Please enter your password again', 'กรุณากรอกรหัสผ่านอีกครั้ง'));
    }
    await this.otp.consume('LOGIN', code, { email });
    // ลืมรหัสผ่าน: ยืนยันอีเมลแล้ว → ล้างรหัสเดิม และบังคับตั้งรหัสใหม่หลังเข้าสู่ระบบ
    if (existing?.passwordHash && opts.reset) {
      await this.prisma.user.update({ where: { id: existing.id }, data: { passwordHash: null, passwordSetAt: null, passwordFails: 0, passwordLockedUntil: null } });
      // รีเซ็ตรหัสผ่าน = อาจถูกขโมยบัญชี → ออกจากระบบทุกเครื่อง
      await this.revokeAll(existing.id);
    }
    let user = await this.prisma.user.findUnique({ where: { email } });
    let isNew = false;
    if (!user) {
      try {
        user = await this.createUser(email, referralCode);
        isNew = true;
      } catch (e) {
        // ล็อกอินพร้อมกันสองครั้ง: อีกคำขอสร้างบัญชีไปแล้ว
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          user = await this.prisma.user.findUniqueOrThrow({ where: { email } });
        } else throw e;
      }
    }
    // อีเมลใน ADMIN_EMAILS ได้สิทธิ์แอดมินอัตโนมัติ (ใช้ตั้งแอดมินบนเซิร์ฟเวอร์โดยไม่ต้องรันสคริปต์)
    if (user.role !== 'ADMIN' && config.adminEmails.includes(user.email)) {
      user = await this.prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    }
    // บัญชีที่สมัครช่วงที่โบนัสย้ายไปให้ตอนยืนยัน มช. (21 ธ.ค. 2569): ได้โบนัสย้อนหลังตอนล็อกอิน (ไม่ซ้ำ เพราะใช้ key เดิม)
    if (!isNew && !(await this.prisma.ledgerTx.count({ where: { idempotencyKey: `signup:${user.id}` } }))) {
      const wallet = await this.prisma.wallet.findUnique({ where: { userId: user.id } });
      if (wallet) await this.prisma.$transaction((tx) => this.grantSignupBonus(tx, user!.id, wallet.id));
    }
    const tokens = await this.issueSession(user, userAgent);
    return { user, isNew, tokens };
  }

  /** โบนัสสมัครสมาชิก 100 เหรียญ (ครั้งเดียวต่อบัญชี — idempotencyKey เดิม) */
  private grantSignupBonus(tx: Prisma.TransactionClient, userId: string, walletId: string) {
    return this.ledger.post(tx, {
      type: 'SIGNUP_BONUS', idempotencyKey: `signup:${userId}`, memo: bi('Sign-up bonus', 'โบนัสสมัครสมาชิก'),
      entries: [{ walletId: SYSTEM_WALLETS.MINT, delta: -COIN_RULES.SIGNUP_BONUS }, { walletId, delta: COIN_RULES.SIGNUP_BONUS }],
    });
  }

  private async createUser(email: string, referralCode?: string): Promise<User> {
    const referrer = referralCode
      ? await this.prisma.user.findUnique({ where: { referralCode }, select: { id: true } })
      : null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      try {
        return await this.prisma.$transaction(async (tx) => {
          const user = await tx.user.create({ data: { email, referralCode: code, referredById: referrer?.id } });
          const wallet = await tx.wallet.create({ data: { kind: 'USER', userId: user.id } });
          await this.grantSignupBonus(tx, user.id, wallet.id);
          return user;
        });
      } catch (e) {
        const target = (e as Prisma.PrismaClientKnownRequestError).meta?.target;
        const isCodeClash = e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
          && String(target).includes('referralCode');
        if (!isCodeClash) throw e;
      }
    }
    throw new Error('Could not generate referral code');
  }

  async issueSession(user: Pick<User, 'id' | 'role'>, userAgent?: string, familyId?: string, db: Prisma.TransactionClient = this.prisma): Promise<IssuedTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const fid = familyId ?? randomBytes(16).toString('base64url');
    await db.session.create({
      data: {
        userId: user.id,
        familyId: fid,
        refreshTokenHash: sha256(refreshToken),
        userAgent: userAgent?.slice(0, 255),
        expiresAt: new Date(Date.now() + config.refreshTokenTtlDays * 86_400_000),
      },
    });
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role, fid }, { expiresIn: config.accessTokenTtlSec });
    return { accessToken, refreshToken };
  }

  /** หมุน refresh token: ใช้ได้ครั้งเดียว ถ้าเจอ token เก่าถูกใช้ซ้ำ = ยกเลิกทุกเซสชันของผู้ใช้นั้น */
  async refresh(refreshToken: string | undefined, userAgent?: string): Promise<IssuedTokens> {
    if (!refreshToken) throw new UnauthorizedException(bi('Please log in', 'กรุณาเข้าสู่ระบบ'));
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: sha256(refreshToken) }, include: { user: true } });
    if (!session) throw new UnauthorizedException(bi('Please log in', 'กรุณาเข้าสู่ระบบ'));
    if (session.revokedAt) {
      // เพิ่งหมุนไปไม่ถึง 30 วินาที = น่าจะเป็นหลายแท็บ refresh พร้อมกัน ไม่ใช่ token ถูกขโมย
      if (Date.now() - session.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS) throw new UnauthorizedException(bi('Please try again', 'กรุณาลองใหม่'));
      await this.prisma.session.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException(bi('Please log in again', 'กรุณาเข้าสู่ระบบใหม่'));
    }
    if (session.expiresAt.getTime() < Date.now()) throw new UnauthorizedException(bi('Your session has expired', 'เซสชันหมดอายุ'));
    // หมุน token: ยกเลิกอันเดิม + ออกอันใหม่ใน family เดิมในธุรกรรมเดียว (access token ที่ใช้อยู่ไม่หลุดระหว่างหมุน)
    return this.prisma.$transaction(async (tx) => {
      const revoked = await tx.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
      if (revoked.count !== 1) throw new UnauthorizedException(bi('Please log in again', 'กรุณาเข้าสู่ระบบใหม่'));
      return this.issueSession(session.user, userAgent, session.familyId ?? session.id, tx);
    });
  }

  /** ออกจากระบบ: ยกเลิกเซสชันนี้ทั้ง family (ใช้ refresh token หรือ familyId จาก access token) */
  async logout(refreshToken: string | undefined, familyId?: string) {
    const fromRt = refreshToken ? await this.prisma.session.findUnique({ where: { refreshTokenHash: sha256(refreshToken) }, select: { id: true, familyId: true, userId: true } }) : null;
    const fid = fromRt ? fromRt.familyId ?? fromRt.id : familyId;
    const or: Prisma.SessionWhereInput[] = [];
    if (fromRt) or.push({ id: fromRt.id });
    if (fid) or.push({ familyId: fid });
    if (!or.length) return;
    await this.prisma.session.updateMany({ where: { OR: or, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** familyId จาก access token (ใช้ตอนออกจากระบบ/เปลี่ยนรหัสผ่าน) — ไม่ตรวจว่ายังใช้ได้ */
  async familyOf(accessToken: string | undefined): Promise<string | undefined> {
    if (!accessToken) return undefined;
    const p = await this.jwt.verifyAsync<{ fid?: string }>(accessToken).catch(() => null);
    return typeof p?.fid === 'string' ? p.fid : undefined;
  }
}

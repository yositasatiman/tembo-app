import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';
import { bi } from '@tembo/shared';
import { ACCESS_COOKIE } from './auth';

/**
 * นับโควตาต่อผู้ใช้ (จาก access token) ถ้าล็อกอินอยู่ ไม่อย่างนั้นนับต่อ IP
 * — บนเซิร์ฟเวอร์จริงคำขอทุกอันผ่าน proxy ของ Vercel ถ้านับต่อ IP อย่างเดียวผู้ใช้ทุกคนจะใช้โควตาร่วมกัน
 * ตรวจลายเซ็น token ก่อนใช้ sub เป็นกุญแจนับ — token ปลอม/หมดอายุ นับตาม IP (กันการปลอม sub เพื่อเลี่ยงโควตา)
 */
@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  @Inject(JwtService) private readonly jwt!: JwtService;

  protected async getTracker(req: Record<string, any>): Promise<string> {
    const token: string | undefined = req.cookies?.[ACCESS_COOKIE];
    if (token) {
      const p = await this.jwt.verifyAsync<{ sub?: string; typ?: string }>(token).catch(() => null);
      if (p && !p.typ && typeof p.sub === 'string') return `u:${p.sub}`;
    }
    return `ip:${req.ip}`;
  }

  protected async throwThrottlingException(): Promise<void> {
    throw new ThrottlerException(bi('Too many requests. Please wait a moment and try again.', 'ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'));
  }
}

'use client';
import { useT } from '@/lib/i18n';

/** ขั้นตอนของการเข้าสู่ระบบ / สมัครสมาชิก */
export const SIGNIN_STEPS = [['Email', 'อีเมล'], ['Password', 'รหัสผ่าน'], ['Verification code', 'รหัส OTP']] as const;
export const SIGNUP_STEPS = [['Email', 'อีเมล'], ['Verification code', 'รหัส OTP'], ['Terms', 'ยอมรับข้อกำหนด'], ['Profile', 'ข้อมูลบัญชี'], ['Password', 'ตั้งรหัสผ่าน']] as const;

/**
 * "ขั้นตอนที่ X จาก Y" + ชื่อขั้นตอนปัจจุบัน + แถบความคืบหน้า
 * แสดงเฉพาะขั้นตอนปัจจุบัน (ไม่ไล่ชื่อทุกขั้น) · ข้อความตัดบรรทัดได้ ไม่ตัดเป็น "…"
 */
export function AuthProgress({ step, mode }: { step: number; mode: 'signin' | 'signup' }) {
  const { t } = useT();
  const steps = mode === 'signup' ? SIGNUP_STEPS : SIGNIN_STEPS;
  const total = steps.length;
  const i = Math.min(Math.max(step, 1), total);
  const [en, th] = steps[i - 1];
  const pct = Math.round((i / total) * 100);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-xs font-bold text-muted-foreground">{t(`Step ${i} of ${total}`, `ขั้นตอนที่ ${i} จาก ${total}`)}</p>
        <p className="text-sm font-extrabold break-words text-indigo">{t(en, th)}</p>
      </div>
      <div role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={i} aria-valuetext={t(`Step ${i} of ${total}: ${en}`, `ขั้นตอนที่ ${i} จาก ${total}: ${th}`)}
        className="h-2 w-full overflow-hidden rounded-full bg-lavender">
        <div className="h-full rounded-full bg-gradient-to-r from-primary to-[#9b6cff] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

import type { MeResponse } from '@tembo/shared';
/**
 * ขั้นตอนตั้งค่าบัญชี (ข้อที่ยังไม่เสร็จข้อแรก)
 * ยอมรับข้อกำหนด (/terms) → ข้อมูลบัญชี (/onboarding) → ตั้งรหัสผ่าน (/set-password) → ความชอบ (/preferences) → เริ่มใช้งาน
 * บัญชีเดิมที่ยังไม่ยอมรับข้อกำหนดฉบับปัจจุบัน ต้องกดยอมรับย้อนหลังก่อนใช้งานต่อ
 */
export const setupPath = (me: MeResponse) =>
  !me.termsAccepted ? '/terms'
    : !me.profileDone ? '/onboarding'
      : !me.hasPassword ? '/set-password'
        : !me.onboarded ? '/preferences?welcome=1'
          : null;

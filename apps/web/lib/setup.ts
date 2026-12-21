import type { MeResponse } from '@tembo/shared';
/** ผู้ใช้ใหม่: ตั้งรหัสผ่าน (/set-password) → โปรไฟล์ (/onboarding) → ความชอบ (/preferences) → เริ่มใช้งาน */
export const setupPath = (me: MeResponse) => (!me.hasPassword ? '/set-password' : me.onboarded ? null : me.profileDone ? '/preferences?welcome=1' : '/onboarding');

import type { MeResponse } from '@tembo/shared';
/** ผู้ใช้ใหม่: โปรไฟล์ (/onboarding) → ความชอบ (/preferences) → เริ่มใช้งาน */
export const setupPath = (me: MeResponse) => (me.onboarded ? null : me.profileDone ? '/preferences?welcome=1' : '/onboarding');

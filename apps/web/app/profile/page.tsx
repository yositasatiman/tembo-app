'use client';
import { AppShell } from '@/components/shell';
import { ProfileForm } from '@/components/profile-form';
import { ChangePassword } from '@/components/change-password';

/** ตั้งค่าโปรไฟล์ (ชื่อ คณะ ชั้นปี ภาษา เกี่ยวกับฉัน) */
export default function ProfilePage() {
  return <AppShell><div className="space-y-4"><ProfileForm mode="edit" /><ChangePassword /></div></AppShell>;
}

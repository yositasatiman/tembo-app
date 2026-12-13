'use client';
import { AppShell } from '@/components/shell';
import { ProfileForm } from '@/components/profile-form';

/** ตั้งค่าโปรไฟล์ (ชื่อ คณะ ชั้นปี ภาษา เกี่ยวกับฉัน) */
export default function ProfilePage() {
  return <AppShell><ProfileForm mode="edit" /></AppShell>;
}

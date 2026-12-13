'use client';
import { ProfileForm } from '@/components/profile-form';

/** ผู้ใช้ใหม่ ขั้นที่ 1: โปรไฟล์ → ขั้นที่ 2: /preferences */
export default function OnboardingPage() {
  return <ProfileForm mode="setup" />;
}

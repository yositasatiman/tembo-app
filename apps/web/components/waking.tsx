'use client';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useT } from '@/lib/i18n';

/** แถบแจ้ง "กำลังเปิดระบบ" ตอนเซิร์ฟเวอร์ตื่นจากการหลับ (ดู fetchAwake ใน lib/api) */
export function WakingBanner() {
  const { t } = useT();
  const [on, setOn] = useState(false);
  useEffect(() => {
    const h = (e: Event) => setOn((e as CustomEvent<boolean>).detail);
    window.addEventListener('tembo:waking', h);
    return () => window.removeEventListener('tembo:waking', h);
  }, []);
  if (!on) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-3 z-[100] flex justify-center px-4">
      <span className="flex items-center gap-2 rounded-full bg-indigo px-4 py-2.5 text-sm font-bold text-white shadow-float">
        <Loader2 className="size-4 animate-spin" />
        {t('Starting up the system, please wait a moment…', 'กำลังเปิดระบบ รอสักครู่…')}
      </span>
    </div>
  );
}

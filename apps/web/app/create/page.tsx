'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronRight, ClipboardList, GraduationCap } from 'lucide-react';
import { AppShell } from '@/components/shell';
import { cx } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function CreatePage() {
  return <AppShell><CreateMenu /></AppShell>;
}

/** Create Menu — เลือกประเภทเนื้อหาก่อนเข้าสู่หน้าสร้าง (Survey / Event / Tutor) */
function CreateMenu() {
  const { t } = useT();
  const router = useRouter();
  const options = [
    { href: '/surveys/new', icon: ClipboardList, tone: 'bg-lavender text-primary', tag: 'bg-lavender text-primary', title: t('Survey', 'แบบสอบถาม'), text: t('Create a survey and reward participants with Coins.', 'สร้างแบบสอบถามและให้เหรียญเป็นรางวัลกับผู้ตอบ'), cta: t('Create Survey', 'สร้างแบบสอบถาม') },
    { href: '/events/new', icon: CalendarDays, tone: 'bg-sky-100 text-sky-700', tag: 'bg-sky-100 text-sky-700', title: t('Event', 'กิจกรรม'), text: t('Create an event and invite people to join.', 'สร้างกิจกรรมและชวนคนมาเข้าร่วม'), cta: t('Create Event', 'สร้างกิจกรรม') },
    { href: '/tutors/new', icon: GraduationCap, tone: 'bg-emerald-100 text-emerald-700', tag: 'bg-emerald-100 text-emerald-700', title: t('Tutor', 'ติวเตอร์'), text: t('Offer tutoring services or create a class.', 'เปิดรับสอนพิเศษหรือสร้างคลาสเรียน'), cta: t('Create Tutor / Class', 'สร้างติวเตอร์ / คลาส') },
  ];
  return (
    <div className="mx-auto max-w-md space-y-3">
      <div className="leading-tight">
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Create', 'สร้าง')}</h1>
        <p className="text-lg font-extrabold text-indigo">{t('What would you like to create?', 'อยากสร้างอะไร?')}</p>
        <p className="text-xs text-muted-foreground">{t('Choose a category to get started.', 'เลือกประเภทเพื่อเริ่มต้น')}</p>
      </div>
      {options.map((o) => (
        <Link key={o.href} href={o.href} className="flex items-center gap-3 rounded-[20px] bg-card p-4 shadow-card transition hover:ring-2 hover:ring-primary/30">
          <span className={cx('flex size-12 shrink-0 items-center justify-center rounded-2xl', o.tone)}><o.icon className="size-6" /></span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-base font-extrabold">{o.title}</span>
            <span className="block text-xs text-muted-foreground">{o.text}</span>
            <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold', o.tag)}>{o.cta}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-primary" />
        </Link>
      ))}
      <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/explore'))}
        className="flex h-12 w-full items-center justify-center rounded-[14px] border border-[#ddd4f7] bg-card text-[15px] font-bold text-indigo hover:bg-lavender-soft">{t('Cancel', 'ยกเลิก')}</button>
    </div>
  );
}

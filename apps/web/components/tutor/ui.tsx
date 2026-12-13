'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BadgeCheck, Bookmark, CalendarDays, Clock3, Star } from 'lucide-react';
import { api, post } from '@/lib/api';
import { TUTOR_MODE_LABEL, TUTOR_SUBJECT_LABEL, type BookingPhase, type TutorBookingItem, type TutorPostSummary, type TutorBookingStatus } from '@tembo/shared';
import { cx } from '@/components/ui';
import { useT, type TFn, CoinWord } from '@/lib/i18n';
import { initialsOf } from '@/components/chat/ui';

const TZ = 'Asia/Bangkok';
export const bkkKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
export function fmtTime(iso: string, lang: string) {
  return new Date(iso).toLocaleTimeString(lang === 'th' ? 'th-TH' : 'en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: lang !== 'th' }) + (lang === 'th' ? ' น.' : '');
}
/** "วันนี้ 16:00" / "Tomorrow, 10:30 AM" / "Fri 4 Oct, 2:00 PM" */
export function fmtSlot(iso: string, t: TFn, lang: string) {
  const d = new Date(iso);
  const k = bkkKey(d); const today = bkkKey(new Date()); const tmr = bkkKey(new Date(Date.now() + 86_400_000));
  const day = k === today ? t('Today', 'วันนี้') : k === tmr ? t('Tomorrow', 'พรุ่งนี้')
    : d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}${lang === 'th' ? ' ' : ', '}${fmtTime(iso, lang)}`;
}
export function fmtLongDate(iso: string, lang: string) {
  return new Date(iso).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
export const minutesLabel = (m: number, t: TFn) => t(`${m} minutes`, `${m} นาที`);

export function TutorAvatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'lg' ? 'size-16 text-lg' : size === 'sm' ? 'size-9 text-[11px]' : 'size-12 text-sm';
  return <span className={cx('flex shrink-0 items-center justify-center rounded-full bg-lavender font-extrabold text-primary', box)}>{initialsOf(name)}</span>;
}

export function Stars({ value, size = 'sm' }: { value: number; size?: 'sm' | 'lg' }) {
  const s = size === 'lg' ? 'size-7' : 'size-3.5';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx(s, i <= Math.round(value) ? 'fill-warning text-warning' : 'text-[#d9d2ee]')} />)}
    </span>
  );
}

export function RatingLine({ rating, count }: { rating: number | null; count: number }) {
  const { t } = useT();
  if (rating === null) return <span className="text-[11px] text-muted-foreground">{t('No reviews yet', 'ยังไม่มีรีวิว')}</span>;
  return <span className="flex items-center gap-1 text-[11px]"><Stars value={rating} /><b>{rating.toFixed(1)}</b><span className="text-muted-foreground">({count})</span></span>;
}

/** Figma: TUTOR / Browse — การ์ดติวเตอร์ */
export function TutorCard({ p, reason, onToast }: { p: TutorPostSummary; reason?: string; onToast?: (m: string) => void }) {
  const { t, p: pick, lang } = useT();
  const [saved, setSaved] = useState(p.saved);
  async function toggleSave() {
    const next = !saved;
    setSaved(next);
    try {
      if (next) await post(`/tutors/${p.id}/save`); else await api(`/tutors/${p.id}/save`, { method: 'DELETE' });
      onToast?.(next ? t('Saved', 'บันทึกแล้ว') : t('Removed from saved', 'เอาออกจากที่บันทึกแล้ว'));
    } catch (e) { setSaved(!next); onToast?.((e as Error).message); }
  }
  return (
    <article className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold tracking-wide text-primary uppercase">{t('Tutor', 'ติวเตอร์')}{reason ? <span className="ml-1.5 font-bold normal-case text-muted-foreground">· {reason}</span> : null}</span>
        {!p.isMine && (
          <button type="button" onClick={toggleSave} aria-pressed={saved} aria-label={saved ? t('Remove from saved', 'เอาออกจากที่บันทึก') : t('Save', 'บันทึก')} className="rounded-full p-1 text-muted-foreground hover:text-primary">
            <Bookmark className={cx('size-[18px]', saved && 'fill-primary text-primary')} />
          </button>
        )}
      </div>
      <div className="flex items-start gap-3">
        <TutorAvatar name={p.tutor.name} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[15px] font-extrabold">{p.tutor.name}{p.tutor.verified && <BadgeCheck className="size-4 shrink-0 text-success" aria-label={t('Verified', 'ยืนยันแล้ว')} />}</p>
          <Link href={`/tutors/${p.id}`} className="line-clamp-1 text-[13px] font-bold text-primary hover:underline">{p.topic}</Link>
          <RatingLine rating={p.rating} count={p.ratingCount} />
        </div>
        <div className="shrink-0 text-right leading-tight">
          <p className="text-lg font-extrabold">{p.pricePerHour.toLocaleString()} <CoinWord /></p>
          <p className="text-[10px] text-muted-foreground">{t('per hour', 'ต่อชั่วโมง')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-indigo">{pick(TUTOR_SUBJECT_LABEL[p.subject])}</span>
        {p.tags.slice(0, 3).map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{x}</span>)}
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">{pick(TUTOR_MODE_LABEL[p.mode])}</span>
      </div>
      <p className="line-clamp-2 text-[13px] text-muted-foreground">{p.description}</p>
      <div className="flex items-center justify-between gap-2">
        {p.nextSlot
          ? <span className="flex items-center gap-1.5 text-xs font-bold text-success"><CalendarDays className="size-4" />{fmtSlot(p.nextSlot, t, lang)}</span>
          : <span className="text-xs text-muted-foreground">{p.open ? t('No free time in the next 2 weeks', 'ยังไม่มีเวลาว่างใน 2 สัปดาห์') : t('Not taking bookings', 'ปิดรับจองอยู่')}</span>}
        {p.isMine
          ? <Link href={`/tutors/${p.id}`} className="rounded-xl bg-lavender-soft px-4 py-2 text-sm font-bold text-primary">{t('View', 'ดูโพสต์')}</Link>
          : <Link href={p.nextSlot ? `/tutors/${p.id}/book` : `/tutors/${p.id}`} className="rounded-xl bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90">{t('Book', 'จอง')}</Link>}
      </div>
    </article>
  );
}

const STATUS_STYLE: Record<BookingPhase, string> = {
  UPCOMING: 'bg-lavender text-primary', IN_PROGRESS: 'bg-success-soft text-success', AWAITING: 'bg-coin-soft text-warning-foreground',
  SETTLED: 'bg-success-soft text-success', CANCELLED: 'bg-muted text-muted-foreground', DISPUTED: 'bg-destructive/10 text-destructive',
};
export function statusLabel(b: { status: TutorBookingStatus; phase: BookingPhase }, t: TFn) {
  if (b.phase === 'UPCOMING') return t('Upcoming', 'กำลังจะถึง');
  if (b.phase === 'IN_PROGRESS') return t('In progress', 'กำลังเรียน');
  if (b.phase === 'AWAITING') return t('Confirm lesson', 'รอยืนยันผล');
  if (b.phase === 'DISPUTED') return t('Under review', 'แอดมินกำลังตรวจ');
  if (b.phase === 'CANCELLED') return t('Cancelled', 'ยกเลิกแล้ว');
  return { COMPLETED: t('Completed', 'เรียนเสร็จแล้ว'), REFUNDED: t('Refunded', 'คืนค่าเรียนแล้ว'), NO_SHOW: t('No-show', 'ไม่มาเรียน') }[b.status as 'COMPLETED'] ?? b.status;
}
export function StatusPill({ b }: { b: TutorBookingItem }) {
  const { t } = useT();
  return <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold', STATUS_STYLE[b.phase])}>{statusLabel(b, t)}</span>;
}

export function BookingCard({ b }: { b: TutorBookingItem }) {
  const { t, lang } = useT();
  const other = b.role === 'LEARNER' ? b.tutor : b.learner;
  return (
    <Link href={`/bookings/${b.id}`} className="block space-y-2 rounded-[20px] bg-card p-4 shadow-card hover:ring-2 hover:ring-primary/20">
      <div className="flex items-start gap-3">
        <TutorAvatar name={other.name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{b.post.topic}</p>
          <p className="truncate text-xs text-muted-foreground">{b.role === 'LEARNER' ? t('Tutor', 'ติวเตอร์') : t('Student', 'ผู้เรียน')}: {other.name}</p>
        </div>
        <StatusPill b={b} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="flex items-center gap-1 font-bold"><CalendarDays className="size-3.5 text-primary" />{fmtSlot(b.startsAt, t, lang)}</span>
        <span className="flex items-center gap-1 text-muted-foreground"><Clock3 className="size-3.5" />{minutesLabel(b.minutes, t)}</span>
        <span className="text-muted-foreground">{b.price.toLocaleString()} <CoinWord /> · {t('paid in Coin', 'ชำระด้วยเหรียญ')}</span>
      </div>
    </Link>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, Bookmark, CalendarDays, Clock3, Coins, Hourglass, ImageIcon, MapPin, Star, XCircle } from 'lucide-react';
import { api, post } from '@/lib/api';
import {
  fmtDMYTime, TUTOR_MODE_LABEL, TUTOR_PAY_WARNING, TUTOR_PAYMENT_STATUS_LABEL, TUTOR_POST_STATUS_LABEL, TUTOR_SUBJECT_LABEL,
  type BookingPhase, type TutorBookingItem, type TutorBookingStatus, type TutorPaymentLine, type TutorPaymentStatus, type TutorPostStatus, type TutorPostSummary,
} from '@tembo/shared';
import { cx, VerifiedBadge } from '@/components/ui';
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
  if (rating === null) return <span className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted-foreground"><Stars value={0} /><span className="hidden sm:inline">{t('No reviews yet', 'ยังไม่มีรีวิว')}</span> ({count})</span>;
  return <span className="flex items-center gap-1 text-[11px]"><Stars value={rating} /><b>{rating.toFixed(1)}</b><span className="text-muted-foreground">({count})</span></span>;
}

/** Figma: 01 Tutor Listing — การ์ดติวเตอร์ (รูปปกซ้าย · ข้อมูล · ราคา/ปุ่มจองขวา) */
export function TutorCard({ p, reason, onToast }: { p: TutorPostSummary; reason?: string; onToast?: (m: string) => void }) {
  const { t, p: pick } = useT();
  const [saved, setSaved] = useState(p.saved);
  async function toggleSave() {
    const next = !saved;
    setSaved(next);
    try {
      if (next) await post(`/tutors/${p.id}/save`); else await api(`/tutors/${p.id}/save`, { method: 'DELETE' });
      onToast?.(next ? t('Saved', 'บันทึกแล้ว') : t('Removed from saved', 'เอาออกจากที่บันทึกแล้ว'));
    } catch (e) { setSaved(!next); onToast?.((e as Error).message); }
  }
  const cover = (
    <Link href={`/tutors/${p.id}`} className="size-[92px] shrink-0 overflow-hidden rounded-[14px] bg-gradient-to-br from-lavender to-lavender-soft sm:size-[140px]" aria-hidden tabIndex={-1}>
      {p.coverUrl ? <img src={p.coverUrl} alt="" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center text-primary/60"><ImageIcon className="size-7" /></span>}
    </Link>
  );
  const lower = (
    <>
      <p className="line-clamp-1 text-[13px] text-muted-foreground">{p.description}</p>
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><MapPin className="size-3.5 shrink-0" />{pick(TUTOR_MODE_LABEL[p.mode])}{p.place ? ` · ${p.place}` : ''}</p>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap gap-1.5">
          <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-indigo">{pick(TUTOR_SUBJECT_LABEL[p.subject])}</span>
          {p.tags.slice(0, 3).map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{x}</span>)}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!p.isMine && (
            <button type="button" onClick={toggleSave} aria-pressed={saved} aria-label={saved ? t('Remove from saved', 'เอาออกจากที่บันทึก') : t('Save', 'บันทึก')} className="rounded-full p-1.5 text-muted-foreground hover:text-primary">
              <Bookmark className={cx('size-[17px]', saved && 'fill-primary text-primary')} />
            </button>
          )}
          {p.isMine
            ? <Link href={`/tutors/${p.id}`} className="rounded-xl bg-lavender-soft px-4 py-2 text-sm font-bold text-primary">{t('View', 'ดูโพสต์')}</Link>
            : <Link href={`/tutors/${p.id}#book`} className="rounded-xl bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90">{t('Book', 'จอง')}</Link>}
        </div>
      </div>
    </>
  );
  return (
    <article className="rounded-[18px] bg-card p-3.5 shadow-card">
      {reason && <p className="mb-2 text-[11px] font-extrabold tracking-wide text-primary uppercase">{t('Tutor', 'ติวเตอร์')}<span className="ml-1.5 font-bold normal-case text-muted-foreground">· {reason}</span></p>}
      <div className="flex gap-3.5">
        {cover}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start gap-2.5">
            <span className="hidden sm:block"><TutorAvatar name={p.tutor.name} size="sm" /></span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="flex min-w-0 items-center gap-1 truncate text-sm font-extrabold">{p.tutor.name}{p.tutor.verified && <VerifiedBadge size={14} />}</p>
              <Link href={`/tutors/${p.id}`} className="line-clamp-1 text-[13px] font-bold text-primary hover:underline">{p.topic}</Link>
              <RatingLine rating={p.rating} count={p.ratingCount} />
            </div>
            <div className="shrink-0 text-right leading-tight">
              <p className="flex items-center justify-end gap-1 text-sm font-extrabold whitespace-nowrap sm:text-lg">{p.pricePerHour.toLocaleString()} <CoinWord /></p>
              <p className="text-[10px] text-muted-foreground">{t('per hour', 'ต่อชั่วโมง')}</p>
            </div>
          </div>
          <div className="hidden space-y-1.5 sm:block">{lower}</div>
        </div>
      </div>
      <div className="mt-2.5 space-y-1.5 sm:hidden">{lower}</div>
      {p.isMine && p.status === 'APPROVED' && !p.open && <p className="mt-1.5 text-[11px] text-muted-foreground">{t('Not taking bookings', 'ปิดรับจองอยู่')}</p>}
    </article>
  );
}

const POST_STATUS_STYLE: Record<TutorPostStatus, string> = { PENDING: 'bg-coin-soft text-warning-foreground', APPROVED: 'bg-success-soft text-success', REJECTED: 'bg-destructive/10 text-destructive' };
export function PostStatusPill({ status }: { status: TutorPostStatus }) {
  const { p } = useT();
  return <span className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-extrabold', POST_STATUS_STYLE[status])}>{p(TUTOR_POST_STATUS_LABEL[status])}</span>;
}

/** แจ้งสถานะการตรวจโพสต์ให้เจ้าของ (รอตรวจ / ไม่ผ่าน + เหตุผล) */
export function PostReviewBanner({ p }: { p: TutorPostSummary }) {
  const { t } = useT();
  if (!p.isMine || p.status === 'APPROVED') return null;
  if (p.status === 'PENDING') return (
    <p role="status" className="flex items-start gap-2 rounded-[14px] bg-coin-soft p-3 text-xs text-warning-foreground">
      <Hourglass className="mt-0.5 size-4 shrink-0" />
      <span><b>{t('Submitted for review', 'ส่งตรวจสอบแล้ว')}</b> · {t('Only you can see this post until an admin approves it.', 'โพสต์นี้ยังไม่แสดงต่อสาธารณะจนกว่าแอดมินจะอนุมัติ')}</span>
    </p>
  );
  return (
    <div role="alert" className="space-y-1 rounded-[14px] bg-destructive/10 p-3 text-xs text-destructive">
      <p className="flex items-center gap-1.5 font-extrabold"><XCircle className="size-4" />{t('Not approved', 'ไม่ผ่านการตรวจสอบ')}</p>
      {p.reviewNote && <p><b>{t('Reason from admin', 'เหตุผลจากแอดมิน')}:</b> {p.reviewNote}</p>}
      <p className="text-indigo">{t('Edit the post and resubmit it for review.', 'แก้ไขโพสต์แล้วส่งตรวจสอบอีกครั้งได้')}</p>
    </div>
  );
}

/** คำเตือนให้ชำระผ่าน TEMBO เท่านั้น */
export function PayWarning() {
  const { p } = useT();
  return (
    <p role="note" className="mt-3 flex items-start gap-2 rounded-[14px] border border-warning/40 bg-coin-soft p-3 text-left text-xs font-bold text-warning-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />{p(TUTOR_PAY_WARNING)}
    </p>
  );
}

const PAY_STYLE: Record<TutorPaymentStatus, string> = {
  DEPOSIT_PAID: 'bg-lavender text-primary', BALANCE_DUE: 'bg-coin-soft text-warning-foreground', PAID: 'bg-success-soft text-success',
  REFUNDED: 'bg-muted text-muted-foreground', CLOSED: 'bg-muted text-muted-foreground',
};
export function PaymentStatusPill({ s }: { s: TutorPaymentStatus }) {
  const { p } = useT();
  return <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold', PAY_STYLE[s])}>{p(TUTOR_PAYMENT_STATUS_LABEL[s])}</span>;
}

/** การชำระเงินของการจอง: ราคารวม / มัดจำ / ยอดคงเหลือ / สถานะ / ประวัติธุรกรรม */
export function PaymentPanel({ b, onPay }: { b: TutorBookingItem; onPay?: () => void }) {
  const { t } = useT();
  const learner = b.role === 'LEARNER';
  const kindLabel: Record<TutorPaymentLine['kind'], string> = {
    DEPOSIT: t('Deposit paid', 'ชำระมัดจำ'), BALANCE: t('Remaining balance paid', 'ชำระยอดคงเหลือ'), REFUND: t('Refund to student', 'คืนเงินผู้เรียน'),
    PAYOUT: t('Paid to tutor', 'จ่ายติวเตอร์'), FEE: t('Platform fee', 'ค่าธรรมเนียมแพลตฟอร์ม'),
  };
  const row = (label: string, value: React.ReactNode, cls = '') => <div className={cx('flex justify-between gap-3', cls)}><dt>{label}</dt><dd className="text-right">{value}</dd></div>;
  return (
    <section className="space-y-2 rounded-[20px] bg-card p-4 text-xs shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold">{t('Payment', 'การชำระเงิน')}</h2>
        <PaymentStatusPill s={b.paymentStatus} />
      </div>
      <dl className="space-y-1">
        {row(t('Total price', 'ราคารวม'), <b>{b.price.toLocaleString()} <CoinWord /></b>)}
        {row(t('Deposit (paid via TEMBO)', 'มัดจำ (ชำระผ่าน TEMBO แล้ว)'), <b>{b.deposit.toLocaleString()} <CoinWord /></b>)}
        {b.remaining > 0 && row(t('Remaining after deposit', 'ยอดคงเหลือหลังหักมัดจำ'), <b>{b.remaining.toLocaleString()} <CoinWord /></b>)}
        {b.paidRemaining > 0 && row(t('Remaining paid', 'ชำระยอดคงเหลือแล้ว'), <b>{b.paidRemaining.toLocaleString()} <CoinWord /></b>, 'text-success')}
        {b.remainingDue > 0 && row(b.paymentStatus === 'BALANCE_DUE' ? t('Still to pay', 'ยอดที่ยังต้องชำระ') : t('To pay after the lesson', 'ต้องชำระหลังเรียนเสร็จ'), <b>{b.remainingDue.toLocaleString()} <CoinWord /></b>, 'text-sm font-extrabold text-indigo')}
        {b.settledAt && b.refunded > 0 && row(learner ? t('Refunded to you', 'คืนให้คุณ') : t('Refunded to the student', 'คืนผู้เรียน'), <b>+{b.refunded}</b>, 'text-success')}
        {b.settledAt && b.forfeited > 0 && row(t(`Platform fee ${b.feePercent}%`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}%`), `−${b.platformFee}`)}
        {b.settledAt && b.forfeited > 0 && row(t('Tutor received so far', 'ติวเตอร์ได้รับแล้ว'), <b>{b.tutorPayout.toLocaleString()} <CoinWord /></b>)}
        {!b.settledAt && row(t(`Platform fee ${b.feePercent}% (from the tutor)`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}% (หักจากติวเตอร์)`), `−${b.feePreview.fee}`, 'text-muted-foreground')}
      </dl>
      {b.canPayRemaining && onPay && (
        <button type="button" onClick={onPay} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white hover:bg-primary/90">
          <Coins className="size-4" />{t(`Pay remaining ${b.remainingDue} Coin via TEMBO`, `ชำระยอดคงเหลือ ${b.remainingDue} เหรียญผ่าน TEMBO`)}
        </button>
      )}
      {!learner && b.paymentStatus === 'BALANCE_DUE' && <p className="text-muted-foreground">{t('Waiting for the student to pay the remaining balance via TEMBO.', 'รอผู้เรียนชำระยอดคงเหลือผ่านระบบ TEMBO')}</p>}
      {b.cancelReason && <p className="text-muted-foreground">{t('Reason', 'เหตุผล')}: {b.cancelReason}</p>}
      {b.payments.length > 0 && (
        <details className="rounded-xl bg-lavender-soft/60 p-2.5">
          <summary className="cursor-pointer font-bold text-indigo">{t('Transaction history', 'ประวัติธุรกรรม')} ({b.payments.length})</summary>
          <ul className="mt-2 space-y-1">
            {b.payments.map((x) => (
              <li key={x.ref + x.kind} className="flex justify-between gap-2">
                <span>{kindLabel[x.kind]} <span className="text-muted-foreground">· {fmtDMYTime(new Date(x.at))} · #{x.ref.slice(-6).toUpperCase()}</span></span>
                <b>{x.amount.toLocaleString()}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
      {(b.paymentStatus === 'DEPOSIT_PAID' || b.paymentStatus === 'BALANCE_DUE') && <PayWarning />}
    </section>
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
        <span className="text-muted-foreground">{b.price.toLocaleString()} <CoinWord /></span>
        <PaymentStatusPill s={b.paymentStatus} />
      </div>
    </Link>
  );
}

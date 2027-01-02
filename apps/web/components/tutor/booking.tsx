'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ChevronLeft, ChevronRight, Loader2, XCircle } from 'lucide-react';
import { TUTOR_RULES, WEEKDAY_LABEL, tutorBookingDeposit, tutorPrice, type TutorBookingItem, type TutorPostDetail, type TutorSlot } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { useMe } from '@/components/shell';
import { cx, Modal } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { bkkKey, fmtTime, PayWarning } from './ui';

const TZ = 'Asia/Bangkok';
const DAY_MS = 86_400_000;
/** วันในสัปดาห์ของคีย์ YYYY-MM-DD (เวลาไทย) */
const weekdayOf = (key: string) => new Date(`${key}T12:00:00+07:00`).getUTCDay();
const addDays = (key: string, n: number) => bkkKey(new Date(new Date(`${key}T12:00:00+07:00`).getTime() + n * DAY_MS));

/**
 * Figma: 03 Tutor Detail — การ์ด "เลือกวันและเวลาเรียน" + 04 Booking Confirmation (โมดัลยืนยันการจอง + สถานะ)
 * ราคา/มัดจำที่แสดงเป็นการคำนวณล่วงหน้า — backend คำนวณซ้ำทุกครั้ง
 */
export function BookingPicker({ p, initialStart, initialMinutes }: { p: TutorPostDetail; initialStart?: string | null; initialMinutes?: number }) {
  const { t, p: pick, lang } = useT();
  const today = bkkKey(new Date());
  const lastDay = addDays(today, TUTOR_RULES.MAX_DAYS_AHEAD);
  const [minutes, setMinutes] = useState(initialMinutes && p.durations.includes(initialMinutes) ? initialMinutes : p.durations.includes(60) ? 60 : p.durations[0]);
  const [date, setDate] = useState<string>(() => (initialStart ? bkkKey(new Date(initialStart)) : p.nextSlots[0] ? bkkKey(new Date(p.nextSlots[0])) : today));
  const [weekStart, setWeekStart] = useState<string>(() => (date > addDays(today, 6) ? date : today));
  const [start, setStart] = useState<string | null>(initialStart ?? null);
  const [slots, setSlots] = useState<TutorSlot[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const availDays = useMemo(() => new Set(p.availability.map((w) => w.day)), [p.availability]);

  useEffect(() => {
    if (!p.open || p.status !== 'APPROVED') { setSlots([]); return; }
    setSlots(null);
    api<TutorSlot[]>(`/tutors/${p.id}/slots?date=${date}&minutes=${minutes}`).then((r) => {
      setSlots(r);
      setStart((s) => (s && r.some((x) => x.startsAt === s && x.available) ? s : null));
    }).catch(() => setSlots([]));
  }, [p.id, p.open, p.status, date, minutes, reloadKey]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const monthOf = (k: string) => new Date(`${k}T12:00:00+07:00`).toLocaleDateString(lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-GB', { timeZone: TZ, month: 'short', year: 'numeric' });
  const range = monthOf(days[0]) === monthOf(days[6]) ? monthOf(days[0]) : `${monthOf(days[0])} – ${monthOf(days[6])}`;
  const dayLabel = (k: string, opts: Intl.DateTimeFormatOptions) => new Date(`${k}T12:00:00+07:00`).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: TZ, ...opts });
  const free = (slots ?? []).filter((s) => s.available);
  const end = start ? new Date(new Date(start).getTime() + minutes * 60_000).toISOString() : null;
  const bookable = !p.isMine && !p.bookBlocked;

  return (
    <section id="book" className="space-y-3 rounded-[18px] bg-card p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold">{t('Choose a date and time', 'เลือกวันและเวลาเรียน')}</h2>
        <span className="text-[11px] text-muted-foreground">{t('Bangkok time', 'เวลาไทย')}</span>
      </div>
      <div className="flex items-center gap-2 text-xs font-bold text-indigo">
        <button type="button" aria-label={t('Previous week', 'สัปดาห์ก่อน')} disabled={weekStart <= today} onClick={() => setWeekStart((w) => (addDays(w, -7) < today ? today : addDays(w, -7)))} className="rounded-full p-0.5 text-primary disabled:opacity-30"><ChevronLeft className="size-4" /></button>
        <span>{range}</span>
        <button type="button" aria-label={t('Next week', 'สัปดาห์ถัดไป')} disabled={addDays(weekStart, 7) > lastDay} onClick={() => setWeekStart((w) => addDays(w, 7))} className="rounded-full p-0.5 text-primary disabled:opacity-30"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label={t('Date', 'วันที่')}>
        {days.map((k) => {
          const has = availDays.has(weekdayOf(k)) && k <= lastDay;
          const on = k === date;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} disabled={!has} onClick={() => { setDate(k); setStart(null); }}
              className={cx('flex flex-col items-center rounded-xl py-2 leading-tight', on ? 'bg-primary text-white' : has ? 'bg-lavender text-indigo hover:bg-lavender/70' : 'bg-muted/70 text-muted-foreground')}>
              <span className="text-[10px]">{pick(WEEKDAY_LABEL[weekdayOf(k)])}</span>
              <span className="text-base font-extrabold">{dayLabel(k, { day: 'numeric' })}</span>
            </button>
          );
        })}
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-indigo">{t('Lesson length', 'ความยาวคาบ')}</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Lesson length', 'ความยาวคาบ')}>
          {p.durations.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={minutes === d} onClick={() => setMinutes(d)}
              className={cx('rounded-full px-3.5 py-1.5 text-xs font-bold', minutes === d ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t(`${d} min`, `${d} นาที`)}</button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-indigo">{t('Tutor’s free times', 'เวลาที่ผู้สอนว่าง')} · {dayLabel(date, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
        {slots === null ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />{t('Checking free times…', 'กำลังตรวจสอบเวลาว่าง…')}</p>
          : !free.length ? <p className="text-xs text-muted-foreground">{t('No free time on this day — try another day.', 'วันนี้ไม่มีเวลาว่าง ลองเลือกวันอื่น')}</p>
          : (
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Start time', 'เวลาเริ่ม')}>
              {free.map((s) => (
                <button key={s.startsAt} type="button" role="radio" aria-checked={start === s.startsAt} onClick={() => setStart(s.startsAt)}
                  className={cx('min-w-[76px] rounded-xl px-3 py-2 text-xs font-bold', start === s.startsAt ? 'bg-primary text-white' : 'bg-lavender-soft text-indigo hover:bg-lavender')}>
                  {fmtTime(s.startsAt, lang).replace(' น.', '')}
                </button>
              ))}
            </div>
          )}
      </div>
      {start && end && <p className="text-[11px] text-muted-foreground">{t('Selected', 'เวลาที่เลือก')}: {dayLabel(date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {fmtTime(start, lang).replace(' น.', '')}–{fmtTime(end, lang)}</p>}
      {bookable
        ? <button type="button" disabled={!start} onClick={() => setConfirming(true)} className="flex h-12 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-50">{t('Book this course', 'จองคอร์สนี้')}</button>
        : <p className="rounded-xl bg-muted px-4 py-3 text-center text-xs font-bold text-muted-foreground">{p.bookBlocked ?? t('This is your post', 'นี่คือโพสต์ของคุณ')}</p>}
      {confirming && start && end && <ConfirmBooking p={p} start={start} end={end} minutes={minutes} onClose={(failed) => { setConfirming(false); if (failed) { setStart(null); setReloadKey((k) => k + 1); } }} />}
    </section>
  );
}

/** Figma: 04 Booking Confirmation + States */
function ConfirmBooking({ p, start, end, minutes, onClose }: { p: TutorPostDetail; start: string; end: string; minutes: number; onClose: (taken?: boolean) => void }) {
  const { t, lang } = useT();
  const { me, reload } = useMe();
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'checking' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const price = tutorPrice(p.pricePerHour, minutes);
  const dep = tutorBookingDeposit(price);
  const short = me.balance < dep;
  const when = `${new Date(start).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(start, lang).replace(' น.', '')}–${fmtTime(end, lang).replace(' น.', '')}`;
  async function confirm() {
    setState('checking'); setError('');
    try {
      const b = await post<TutorBookingItem>(`/tutors/${p.id}/book`, { startsAt: start, minutes });
      setState('done'); await reload();
      setTimeout(() => router.push(`/bookings/${b.id}?new=1`), 700);
    } catch (e) { setState('error'); setError((e as Error).message); }
  }
  const row = (label: string, value: React.ReactNode, strong = false) => (
    <div className="flex justify-between gap-3"><dt className="max-w-[58%] shrink-0 text-muted-foreground">{label}</dt><dd className={cx('text-right', strong ? 'font-extrabold text-primary' : 'font-bold')}>{value}</dd></div>
  );
  return (
    <Modal label={t('Confirm booking', 'ยืนยันการจอง')} onClose={state === 'checking' || state === 'done' ? undefined : () => onClose(state === 'error')}>
      <div className="text-left">
        <p className="text-xl font-extrabold">{t('Confirm booking', 'ยืนยันการจอง')}</p>
        <dl className="mt-4 space-y-2.5 text-sm">
          {row(t('Tutor', 'ติวเตอร์'), p.tutor.name)}
          {row(t('Subject', 'วิชา'), p.topic)}
          {row(t('Date & time', 'วันเวลา'), when)}
          {row(t('Duration', 'ระยะเวลาเรียน'), t(`${minutes} minutes`, `${minutes} นาที`))}
          {row(t('Total price', 'ค่าเรียนทั้งหมด'), <>{price.toLocaleString()} <CoinWord /></>)}
          {row(t(`Deposit to pay now (${TUTOR_RULES.DEPOSIT_PERCENT}%)`, `มัดจำที่ต้องชำระ (${TUTOR_RULES.DEPOSIT_PERCENT}%)`), <>{dep.toLocaleString()} <CoinWord /></>, true)}
          {row(t('Remaining after the deposit', 'ยอดที่เหลือหลังหักมัดจำ'), <>{(price - dep).toLocaleString()} <CoinWord /></>)}
          {row(t('Your Coin after booking', 'คงเหลือหลังจอง'), <>{(me.balance - dep).toLocaleString()} <CoinWord /></>)}
        </dl>
        <p className="mt-2 text-[11px] text-muted-foreground">{t('The remaining balance is paid through TEMBO after the lesson.', 'ยอดที่เหลือชำระผ่านระบบ TEMBO หลังเรียนเสร็จ')}</p>
        <PayWarning />
        {state === 'checking' && <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-card px-3 py-2.5 text-xs font-bold text-primary shadow-card"><Loader2 className="size-4 animate-spin" />{t('Checking the time is still free…', 'กำลังตรวจสอบเวลาว่าง…')}</p>}
        {state === 'done' && <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-card px-3 py-2.5 text-xs font-bold text-success shadow-card"><CheckCircle2 className="size-4" />{t('Booked!', 'จองสำเร็จ')}</p>}
        {state === 'error' && <p role="alert" className="mt-3 flex items-center gap-2 rounded-xl bg-card px-3 py-2.5 text-xs font-bold text-destructive shadow-card"><XCircle className="size-4 shrink-0" />{error}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={() => onClose(state === 'error')} disabled={state === 'checking' || state === 'done'} className="flex h-12 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo disabled:opacity-50">{t('Cancel', 'ยกเลิก')}</button>
          <button type="button" onClick={confirm} disabled={short || state === 'checking' || state === 'done' || state === 'error'} className="flex h-12 flex-1 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-50">
            {short ? t('Not enough Coin', 'เหรียญไม่พอ') : t('Confirm booking', 'ยืนยันการจอง')}
          </button>
        </div>
      </div>
    </Modal>
  );
}

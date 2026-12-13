'use client';
import { Suspense, use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, ChevronLeft, ChevronRight, Clock3, Coins, Lock, MapPin, Monitor, ShieldCheck, Video } from 'lucide-react';
import { TUTOR_MODE_LABEL, TUTOR_RULES, tutorFee, tutorPrice, type TutorBookingItem, type TutorPostDetail, type TutorSlot } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { feeOf, usePolicy } from '@/lib/policy';
import { AppShell, useMe } from '@/components/shell';
import { bkkKey, fmtLongDate, fmtTime, TutorAvatar } from '@/components/tutor/ui';
import { cx, EmptyState, ErrorText, Spinner } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';

export default function BookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Suspense fallback={<Spinner />}><Book id={id} /></Suspense></AppShell>;
}

const STEPS = [{ en: 'Date', th: 'วันที่' }, { en: 'Time', th: 'เวลา' }, { en: 'Review', th: 'ตรวจทาน' }];
const hourBkk = (iso: string) => Number(new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hourCycle: 'h23' }));

/** Figma: BOOKING / Select Date (วัน → เวลา → ตรวจทาน) → Deposit with Coin */
function Book({ id }: { id: string }) {
  const { t, p: pick, lang } = useT();
  const { me, reload } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const [p, setP] = useState<TutorPostDetail | null | undefined>(undefined);
  const [step, setStep] = useState(0);
  const [minutes, setMinutes] = useState(60);
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [slots, setSlots] = useState<TutorSlot[] | null>(null);
  const [note, setNote] = useState('');
  const [deposit, setDeposit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const feePercent = feeOf(usePolicy());

  useEffect(() => {
    api<TutorPostDetail>(`/tutors/${id}`).then((r) => {
      setP(r);
      const m = Number(params.get('minutes'));
      setMinutes(r.durations.includes(m) ? m : r.durations[0]);
      const s = params.get('start');
      if (s) { setDate(bkkKey(new Date(s))); setStart(s); setStep(2); }
    }).catch(() => setP(null));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!date) return;
    setSlots(null);
    api<TutorSlot[]>(`/tutors/${id}/slots?date=${date}&minutes=${minutes}`).then(setSlots).catch(() => setSlots([]));
  }, [id, date, minutes]);

  if (p === undefined) return <Spinner />;
  if (!p) return <EmptyState icon={<CalendarDays />} title={t('Tutor post not found', 'ไม่พบโพสต์ติวเตอร์')} />;
  if (p.bookBlocked) return <EmptyState icon={<Lock />} title={p.bookBlocked} action={<Link href={`/tutors/${id}`} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back', 'กลับ')}</Link>} />;

  const price = tutorPrice(p.pricePerHour, minutes);
  // ผู้เรียนจ่ายค่าเรียนเต็มจำนวนเป็นเหรียญ (พักใน Escrow จนเรียนเสร็จ)
  const dep = price;
  const fee = tutorFee(price, feePercent);
  const end = start ? new Date(new Date(start).getTime() + minutes * 60_000).toISOString() : null;

  async function confirm() {
    if (!start) return;
    setBusy(true); setError('');
    try {
      const b = await post<TutorBookingItem>(`/tutors/${id}/book`, { startsAt: start, minutes, note });
      await reload();
      router.replace(`/bookings/${b.id}?new=1`);
    } catch (e) { setError((e as Error).message); setDeposit(false); setStep(1); setStart(null); setBusy(false); }
  }

  const tutorRow = (
    <div className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-card">
      <TutorAvatar name={p.tutor.name} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 text-sm font-extrabold">{p.tutor.name}{p.tutor.verified && <BadgeCheck className="size-3.5 text-success" />}</p>
        <p className="truncate text-xs font-bold text-primary">{p.topic}</p>
        <p className="text-[11px] text-muted-foreground">{t(`${minutes} minutes`, `${minutes} นาที`)} · {price.toLocaleString()} <CoinWord /></p>
      </div>
    </div>
  );

  // Figma: BOOKING / Deposit with Coin
  if (deposit && start && end) {
    return (
      <div className="mx-auto max-w-md space-y-3">
        <button type="button" onClick={() => setDeposit(false)} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</button>
        <div className="leading-tight">
          <h1 className="text-[26px] font-extrabold tracking-tight">{t('Pay with Coin', 'ชำระค่าเรียนด้วยเหรียญ')}</h1>
          <p className="text-xs text-muted-foreground">{t('Secure your lesson slot', 'ล็อกเวลาเรียนของคุณ')}</p>
        </div>
        <section className="rounded-[20px] bg-card p-5 text-center shadow-card">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-coin-soft"><Coins className="size-7 text-warning" /></span>
          <p className="mt-2 text-2xl font-extrabold text-warning-foreground">{dep} <CoinWord /></p>
          <p className="text-xs text-muted-foreground">{t('Held safely until the booking is resolved', 'พักไว้อย่างปลอดภัยจนกว่าการจองจะสิ้นสุด')}</p>
        </section>
        <section className="rounded-[20px] bg-primary p-4 text-white shadow-card">
          <p className="text-xs font-bold opacity-80">{t('Your Coin movement', 'ความเคลื่อนไหวเหรียญ')}</p>
          <div className="mt-1 flex items-center justify-between">
            <div><p className="text-[10px] uppercase opacity-70">{t('Before', 'ก่อน')}</p><p className="text-xl font-extrabold">{me.balance.toLocaleString()}</p></div>
            <div className="text-center text-xs font-bold">−{dep} {t('held', 'พักไว้')}<ArrowRight className="mx-auto size-4" /></div>
            <div className="text-right"><p className="text-[10px] uppercase opacity-70">{t('Available', 'คงเหลือ')}</p><p className="text-xl font-extrabold">{(me.balance - dep).toLocaleString()}</p></div>
          </div>
        </section>
        <div className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-card">
          <span className="flex size-10 items-center justify-center rounded-xl bg-lavender text-primary"><CalendarDays className="size-5" /></span>
          <div className="min-w-0 text-xs">
            <p className="font-extrabold">{p.tutor.name} · {t(`${minutes} minutes`, `${minutes} นาที`)}</p>
            <p className="text-muted-foreground">{fmtLongDate(start, lang)} · {fmtTime(start, lang)}–{fmtTime(end, lang)} · {pick(TUTOR_MODE_LABEL[p.mode])}</p>
          </div>
        </div>
        <section className="space-y-1.5 rounded-[20px] bg-card p-4 text-xs shadow-card">
          <h2 className="text-sm font-extrabold">{t('How payment works', 'การชำระเงินทำงานอย่างไร')}</h2>
          <p>• {t('TEMBO holds your Coin until both of you confirm the lesson happened (or nobody reports a problem within 48 hours), then pays the tutor.', 'TEMBO พักเหรียญไว้จนทั้ง 2 ฝ่ายยืนยันว่าเรียนแล้ว (หรือไม่มีใครแจ้งปัญหาภายใน 48 ชม.) แล้วจึงจ่ายติวเตอร์')}</p>
          <p>• {t('Full refund if the tutor doesn’t show up or cancels.', 'คืนเต็มถ้าติวเตอร์ไม่มาหรือยกเลิก')}</p>
          <p>• {t(`Cancel ${TUTOR_RULES.FREE_CANCEL_HOURS}+ hours before: full refund. Later: ${TUTOR_RULES.LATE_CANCEL_REFUND_PERCENT}% back (the rest goes to the tutor).`, `ยกเลิกก่อน ${TUTOR_RULES.FREE_CANCEL_HOURS} ชม. คืนเต็ม หลังจากนั้นคืน ${TUTOR_RULES.LATE_CANCEL_REFUND_PERCENT}% (ที่เหลือเป็นค่าชดเชยติวเตอร์)`)}</p>
          <p>• {t('If you don’t show up, the tutor is paid in full.', 'ถ้าคุณไม่มาเรียน ติวเตอร์ได้รับค่าเรียนเต็ม')}</p>
          <p>• {t('Disagreements are reviewed by an admin.', 'ถ้าแจ้งผลไม่ตรงกัน แอดมินเป็นผู้ตัดสิน')}</p>
        </section>
        <ErrorText>{error}</ErrorText>
        <button type="button" onClick={confirm} disabled={busy || me.balance < dep} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-indigo text-[15px] font-bold text-white disabled:opacity-50">
          <Lock className="size-4" />{busy ? t('Booking…', 'กำลังจอง…') : me.balance < dep ? t('Not enough Coin', 'เหรียญไม่พอ') : t(`Pay ${dep} Coin & confirm`, `ชำระ ${dep} เหรียญและยืนยัน`)}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link href={`/tutors/${id}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Tutor profile', 'โปรไฟล์ติวเตอร์')}</Link>
      <div className="flex items-start justify-between gap-2">
        <div className="leading-tight">
          <p className="text-[11px] font-bold tracking-wide text-primary">{t('TUTOR', 'ติวเตอร์')}</p>
          <h1 className="text-[26px] font-extrabold tracking-tight">{step === 0 ? t('Choose a date', 'เลือกวัน') : step === 1 ? t('Choose a time', 'เลือกเวลา') : t('Check your booking', 'ตรวจทานการจอง')}</h1>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-coin-soft px-3 py-1.5 text-xs font-bold"><Coins className="size-3.5 text-warning" />{me.balance.toLocaleString()}</span>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">{t(`Step ${step + 1} of 3`, `ขั้นที่ ${step + 1} จาก 3`)} · {[t('Pick a day that works', 'เลือกวันที่สะดวก'), t('Bangkok time (GMT+7)', 'เวลาไทย (GMT+7)'), t('Check before confirming', 'ตรวจสอบก่อนยืนยัน')][step]}</p>
        <div className="flex gap-1.5">{STEPS.map((s, i) => <span key={s.en} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-primary' : 'bg-[#e3d8ff]')} />)}</div>
        <div className="flex">{STEPS.map((s, i) => <span key={s.en} className={cx('flex-1 text-center text-xs font-bold', i === step ? 'text-primary' : 'text-muted-foreground')}>{t(s.en, s.th)}</span>)}</div>
      </div>

      {step === 0 && (
        <>
          {tutorRow}
          {p.durations.length > 1 && (
            <div className="flex gap-1.5" role="radiogroup" aria-label={t('Lesson length', 'ความยาวคาบ')}>
              {p.durations.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={minutes === d} onClick={() => { setMinutes(d); setStart(null); }}
                  className={cx('flex-1 rounded-xl py-2 text-xs font-bold', minutes === d ? 'bg-primary text-white' : 'bg-card text-indigo shadow-card')}>{t(`${d} min`, `${d} นาที`)}</button>
              ))}
            </div>
          )}
          <Calendar availableDays={new Set(p.availability.map((w) => w.day))} value={date} onChange={(d) => { setDate(d); setStart(null); }} />
          {date && <p className="flex items-center gap-1.5 text-xs font-bold text-success"><CalendarDays className="size-4" />{fmtLongDate(`${date}T12:00:00+07:00`, lang)} {t('selected', 'เลือกแล้ว')}</p>}
          <button type="button" disabled={!date} onClick={() => setStep(1)} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white disabled:opacity-50"><ArrowRight className="size-4" />{t('Continue to time', 'ไปเลือกเวลา')}</button>
        </>
      )}

      {step === 1 && date && (
        <>
          <div className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-card">
            <CalendarDays className="size-5 text-primary" />
            <div className="min-w-0 flex-1"><p className="text-[10px] font-bold text-muted-foreground uppercase">{t('Selected date', 'วันที่เลือก')}</p><p className="text-sm font-extrabold">{fmtLongDate(`${date}T12:00:00+07:00`, lang)}</p></div>
            <button type="button" onClick={() => setStep(0)} className="text-xs font-bold text-primary">{t('Change', 'เปลี่ยน')}</button>
          </div>
          <SlotPicker slots={slots} value={start} onChange={setStart} />
          {start && end && <p className="text-xs font-bold text-success">{fmtTime(start, lang)}–{fmtTime(end, lang)} {t('selected', 'เลือกแล้ว')}</p>}
          <ErrorText>{error}</ErrorText>
          <button type="button" disabled={!start} onClick={() => { setError(''); setStep(2); }} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white disabled:opacity-50"><ArrowRight className="size-4" />{t('Continue to review', 'ไปตรวจทาน')}</button>
        </>
      )}

      {step === 2 && start && end && (
        <>
          {tutorRow}
          <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
            <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">{t('Lesson details', 'รายละเอียดคาบเรียน')}</h2><span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success">{t(`${minutes} min`, `${minutes} นาที`)}</span></div>
            <Detail icon={<CalendarDays className="size-4" />} label={t('Date', 'วันที่')} value={fmtLongDate(start, lang)} />
            <Detail icon={<Clock3 className="size-4" />} label={t('Time', 'เวลา')} value={`${fmtTime(start, lang)}–${fmtTime(end, lang)} · ${t('Bangkok time', 'เวลาไทย')}`} />
            <Detail icon={p.mode === 'ONLINE' ? <Video className="size-4" /> : p.mode === 'ONSITE' ? <MapPin className="size-4" /> : <Monitor className="size-4" />} label={t('Format', 'รูปแบบ')} value={`${pick(TUTOR_MODE_LABEL[p.mode])}${p.place ? ` · ${p.place}` : ''}`} />
            <button type="button" onClick={() => setStep(1)} className="text-xs font-bold text-primary">{t('Change time', 'เปลี่ยนเวลา')}</button>
          </section>
          <section className="space-y-1.5 rounded-[20px] bg-card p-4 text-xs shadow-card">
            <h2 className="text-sm font-extrabold">{t('Payment', 'ค่าเรียน')}</h2>
            <Row label={t('Lesson price (full amount)', 'ค่าเรียน (เต็มจำนวน)')} value={<>{price.toLocaleString()} <CoinWord /></>} strong />
            <Row label={t(`Platform fee ${feePercent}% (deducted from the tutor)`, `ค่าธรรมเนียมแพลตฟอร์ม ${feePercent}% (หักจากติวเตอร์)`)} value={<>{fee.fee} <CoinWord /></>} />
            <Row label={t('Tutor receives', 'ติวเตอร์ได้รับ')} value={<>{fee.net} <CoinWord /></>} />
            <Row label={t('Current balance', 'ยอดคงเหลือตอนนี้')} value={<>{me.balance.toLocaleString()} <CoinWord /></>} />
            <Row label={t('Available after booking', 'คงเหลือหลังจอง')} value={<>{(me.balance - dep).toLocaleString()} <CoinWord /></>} strong />
          </section>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2}
            aria-label={t('Note for the tutor (optional)', 'ข้อความถึงติวเตอร์ (ไม่บังคับ)')} placeholder={t('What do you want to cover? (optional)', 'อยากเรียนเรื่องไหนเป็นพิเศษ (ไม่บังคับ)')}
            className="w-full resize-none rounded-2xl border border-border bg-card p-3 text-sm outline-none focus:border-primary" />
          <p className="flex items-start gap-2 rounded-[14px] bg-coin-soft p-3 text-xs">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
            {t(`You pay ${dep} Coin now. TEMBO holds it safely and pays the tutor after the lesson, or refunds you by the cancellation and no-show rules.`, `คุณจ่าย ${dep} เหรียญตอนจอง TEMBO พักไว้อย่างปลอดภัย แล้วจ่ายติวเตอร์หลังเรียนเสร็จ หรือคืนให้คุณตามกฎการยกเลิก/ไม่มาเรียน`)}
          </p>
          <button type="button" onClick={() => setDeposit(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white"><Coins className="size-4" />{t('Continue to payment', 'ไปที่ชำระเงิน')}</button>
        </>
      )}
    </div>
  );
}

function Detail({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="flex items-start gap-2.5"><span className="mt-0.5 text-primary">{icon}</span><div><p className="text-[10px] text-muted-foreground">{label}</p><p className="text-sm font-bold">{value}</p></div></div>;
}
function Row({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return <div className="flex justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className={cx(strong ? 'font-extrabold' : 'font-bold')}>{value}</span></div>;
}

/** ปฏิทินเดือน (เวลาไทย) — กดได้เฉพาะวันที่ติวเตอร์ว่างใน 30 วัน */
function Calendar({ availableDays, value, onChange }: { availableDays: Set<number>; value: string | null; onChange: (d: string) => void }) {
  const { t, lang } = useT();
  const today = bkkKey(new Date());
  const [y0, m0] = today.split('-').map(Number);
  const [ym, setYm] = useState<[number, number]>(() => (value ? [Number(value.slice(0, 4)), Number(value.slice(5, 7))] : [y0, m0]));
  const last = bkkKey(new Date(Date.now() + TUTOR_RULES.MAX_DAYS_AHEAD * 86_400_000));
  const days = useMemo(() => {
    const [y, m] = ym;
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)] as (string | null)[];
  }, [ym]);
  const shift = (d: number) => setYm(([y, m]) => { const x = new Date(Date.UTC(y, m - 1 + d, 1)); return [x.getUTCFullYear(), x.getUTCMonth() + 1]; });
  const canPrev = ym[0] > y0 || (ym[0] === y0 && ym[1] > m0);
  const canNext = `${ym[0]}-${String(ym[1]).padStart(2, '0')}` < last.slice(0, 7);
  const label = new Date(Date.UTC(ym[0], ym[1] - 1, 15)).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { month: 'long', year: 'numeric' });
  const heads = lang === 'th' ? ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return (
    <section className="rounded-[20px] bg-card p-4 shadow-card">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" disabled={!canPrev} onClick={() => shift(-1)} aria-label={t('Previous month', 'เดือนก่อน')} className="rounded-full bg-lavender-soft p-1.5 text-primary disabled:opacity-30"><ChevronLeft className="size-4" /></button>
        <p className="text-sm font-extrabold">{label}</p>
        <button type="button" disabled={!canNext} onClick={() => shift(1)} aria-label={t('Next month', 'เดือนถัดไป')} className="rounded-full bg-lavender-soft p-1.5 text-primary disabled:opacity-30"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {heads.map((h, i) => <span key={i} className="text-[10px] font-bold text-muted-foreground">{h}</span>)}
        {days.map((d, i) => {
          if (!d) return <span key={i} />;
          const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
          const ok = d >= today && d <= last && availableDays.has(wd);
          return (
            <button key={d} type="button" disabled={!ok} onClick={() => onChange(d)} aria-pressed={value === d}
              className={cx('aspect-square rounded-full text-sm font-bold', value === d ? 'bg-primary text-white' : ok ? 'text-indigo hover:bg-lavender-soft' : 'text-muted-foreground/40', d === today && value !== d && 'ring-1 ring-primary/40')}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SlotPicker({ slots, value, onChange }: { slots: TutorSlot[] | null; value: string | null; onChange: (s: string) => void }) {
  const { t, lang } = useT();
  if (!slots) return <Spinner />;
  const free = slots.filter((s) => s.available);
  if (!free.length) return <p className="rounded-2xl bg-card p-4 text-center text-sm text-muted-foreground shadow-card">{t('No free times on this day. Try another date.', 'วันนี้ไม่มีเวลาว่าง ลองเลือกวันอื่น')}</p>;
  const groups = [
    { k: t('Morning', 'ช่วงเช้า'), f: (h: number) => h < 12 }, { k: t('Afternoon', 'ช่วงบ่าย'), f: (h: number) => h >= 12 && h < 17 }, { k: t('Evening', 'ช่วงเย็น'), f: (h: number) => h >= 17 },
  ];
  return (
    <section className="space-y-3 rounded-[20px] bg-card p-4 shadow-card">
      {groups.map((g) => {
        const list = slots.filter((s) => g.f(hourBkk(s.startsAt)));
        if (!list.some((s) => s.available)) return null;
        return (
          <div key={g.k} className="space-y-1.5">
            <p className="text-xs font-bold text-muted-foreground">{g.k}</p>
            <div className="grid grid-cols-3 gap-2">
              {list.map((s) => (
                <button key={s.startsAt} type="button" disabled={!s.available} onClick={() => onChange(s.startsAt)} aria-pressed={value === s.startsAt}
                  className={cx('rounded-xl py-2 text-xs font-bold', value === s.startsAt ? 'bg-primary text-white' : s.available ? 'border border-border text-indigo hover:bg-lavender-soft' : 'bg-muted text-muted-foreground/50 line-through')}>
                  {fmtTime(s.startsAt, lang)}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

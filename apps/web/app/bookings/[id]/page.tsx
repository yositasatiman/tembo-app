'use client';
import { Suspense, use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft, Ban, BellRing, CalendarCheck, CalendarDays, CalendarPlus, CheckCircle2, CircleCheck, Clock3, Coins, Flag, Hourglass, MapPin, MessageCircle,
  RotateCcw, Scale, Star, UserX, Video,
} from 'lucide-react';
import { TUTOR_MODE_LABEL, TUTOR_RULES, type BookingOutcome, type TutorBookingItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { fmtLongDate, fmtTime, StatusPill, TutorAvatar } from '@/components/tutor/ui';
import { Button, cx, EmptyState, fmtDate, Modal, Spinner, Toast } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Suspense fallback={<Spinner />}><Booking id={id} /></Suspense></AppShell>;
}

/** Figma: BOOKING / You’re all set · Completed · Refund */
function Booking({ id }: { id: string }) {
  const { t, p: pick, lang } = useT();
  const { reload } = useMe();
  const isNew = useSearchParams().get('new') === '1';
  const [b, setB] = useState<TutorBookingItem | null | undefined>(undefined);
  const [cancel, setCancel] = useState(false);
  const [confirmOutcome, setConfirmOutcome] = useState<BookingOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  useEffect(() => { api<TutorBookingItem>(`/bookings/${id}`).then(setB).catch(() => setB(null)); }, [id]);

  if (b === undefined) return <Spinner />;
  if (!b) return <EmptyState icon={<CalendarDays />} title={t('Booking not found', 'ไม่พบการจอง')} action={<Link href="/tutors?filter=bookings" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('My bookings', 'การจองของฉัน')}</Link>} />;
  const learner = b.role === 'LEARNER';
  const other = learner ? b.tutor : b.learner;

  async function report(outcome: BookingOutcome) {
    setBusy(true);
    try { setB(await post<TutorBookingItem>(`/bookings/${id}/report`, { outcome })); setConfirmOutcome(null); reload(); }
    catch (e) { setToast((e as Error).message); } finally { setBusy(false); }
  }
  async function doCancel(reason: string) {
    setBusy(true);
    try { setB(await post<TutorBookingItem>(`/bookings/${id}/cancel`, { reason })); setCancel(false); reload(); }
    catch (e) { setToast((e as Error).message); } finally { setBusy(false); }
  }

  const gcal = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`TEMBO: ${b.post.topic}`)}&dates=${b.startsAt.replace(/[-:]|\.\d{3}/g, '')}/${b.endsAt.replace(/[-:]|\.\d{3}/g, '')}&details=${encodeURIComponent(`${t('Tutor', 'ติวเตอร์')}: ${b.tutor.name} · ${b.code}`)}`;
  const hero = (() => {
    if (b.phase === 'UPCOMING' && isNew) return { icon: <CalendarCheck className="size-7" />, tone: 'bg-lavender text-primary', title: t('Booking confirmed', 'จองสำเร็จ'), text: learner ? t('Your lesson is reserved and the tutor has been notified.', 'ล็อกเวลาเรียนแล้ว และแจ้งติวเตอร์แล้ว') : '' };
    if (b.status === 'COMPLETED') return { icon: <CircleCheck className="size-7" />, tone: 'bg-success-soft text-success', title: t('Lesson completed', 'เรียนเสร็จแล้ว'), text: learner ? t('Thanks for learning with TEMBO. The tutor has been paid.', 'ขอบคุณที่เรียนกับ TEMBO จ่ายค่าเรียนให้ติวเตอร์แล้ว') : t(`You received ${b.tutorPayout} Coin (after the platform fee).`, `คุณได้รับ ${b.tutorPayout} เหรียญ (หลังหักค่าธรรมเนียม)`) };
    if (b.status === 'REFUNDED') return { icon: <RotateCcw className="size-7" />, tone: 'bg-coin-soft text-warning-foreground', title: t('Payment refunded', 'คืนค่าเรียนแล้ว'), text: t('The lesson did not happen. The refund is complete under TEMBO rules.', 'ไม่ได้เรียน คืนค่าเรียนเรียบร้อยตามกฎของ TEMBO') };
    if (b.status === 'NO_SHOW') return { icon: <UserX className="size-7" />, tone: 'bg-destructive/10 text-destructive', title: t('Student no-show', 'ผู้เรียนไม่มา'), text: t('The tutor was paid for the reserved time.', 'ติวเตอร์ได้รับค่าเรียนสำหรับเวลาที่จองไว้') };
    if (b.status === 'CANCELLED') return { icon: <Ban className="size-7" />, tone: 'bg-muted text-muted-foreground', title: t('Booking cancelled', 'ยกเลิกการจองแล้ว'), text: b.cancelledByMe ? t('You cancelled this booking.', 'คุณยกเลิกการจองนี้') : t(`${other.name} cancelled this booking.`, `${other.name} ยกเลิกการจองนี้`) };
    if (b.status === 'DISPUTED') return { icon: <Scale className="size-7" />, tone: 'bg-destructive/10 text-destructive', title: t('Under review', 'แอดมินกำลังตรวจสอบ'), text: t('You and the other person reported different outcomes. An admin will decide and settle the payment.', 'ทั้ง 2 ฝ่ายแจ้งผลไม่ตรงกัน แอดมินจะตรวจสอบและสรุปมัดจำให้') };
    return null;
  })();

  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link href={learner ? '/tutors?filter=bookings' : '/tutors?filter=myclasses&view=schedule'} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{learner ? t('My bookings', 'การจองของฉัน') : t('My classes', 'คลาสที่สอน')}</Link>
      <div className="flex items-start justify-between gap-2">
        <div className="leading-tight">
          <p className="text-[11px] font-bold tracking-wide text-primary">{t('TUTOR', 'ติวเตอร์')}</p>
          <h1 className="text-[26px] font-extrabold tracking-tight">{isNew && b.phase === 'UPCOMING' ? t('You’re all set', 'เรียบร้อย!') : b.status === 'COMPLETED' ? t('Lesson complete', 'เรียนเสร็จแล้ว') : t('Booking', 'การจอง')}</h1>
          <p className="text-xs text-muted-foreground">{t('Booking ID', 'รหัสการจอง')} · {b.code}</p>
        </div>
        <StatusPill b={b} />
      </div>

      {hero && (
        <section className="rounded-[20px] bg-card p-5 text-center shadow-card">
          <span className={cx('mx-auto flex size-14 items-center justify-center rounded-full', hero.tone)}>{hero.icon}</span>
          <p className="mt-2 text-lg font-extrabold">{hero.title}</p>
          {hero.text && <p className="text-xs text-muted-foreground">{hero.text}</p>}
        </section>
      )}

      <Link href={`/tutors/${b.post.id}`} className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-card">
        <TutorAvatar name={b.tutor.name} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">{b.tutor.name}</p>
          <p className="truncate text-xs font-bold text-primary">{b.post.topic}</p>
          <p className="text-[11px] text-muted-foreground">{t(`${b.minutes} minutes`, `${b.minutes} นาที`)} · {b.price.toLocaleString()} <CoinWord />{!learner && ` · ${t('Student', 'ผู้เรียน')}: ${b.learner.name}`}</p>
        </div>
      </Link>

      <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">{t('Lesson details', 'รายละเอียดคาบเรียน')}</h2><span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold text-success">{t(`${b.minutes} min`, `${b.minutes} นาที`)}</span></div>
        <Info icon={<CalendarDays className="size-4" />} label={t('Date', 'วันที่')} value={fmtLongDate(b.startsAt, lang)} />
        <Info icon={<Clock3 className="size-4" />} label={t('Time', 'เวลา')} value={`${fmtTime(b.startsAt, lang)}–${fmtTime(b.endsAt, lang)} · ${t('Bangkok time', 'เวลาไทย')}`} />
        <Info icon={b.mode === 'ONLINE' ? <Video className="size-4" /> : <MapPin className="size-4" />} label={t('Format', 'รูปแบบ')} value={`${pick(TUTOR_MODE_LABEL[b.mode])}${b.place ? ` · ${b.place}` : ''}`} />
        {b.note && <p className="rounded-xl bg-lavender-soft p-2.5 text-xs">“{b.note}”</p>}
      </section>

      <section className="space-y-1.5 rounded-[20px] bg-card p-4 text-xs shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold">{t('Lesson payment', 'ค่าเรียน')}</h2>
          <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', b.settledAt ? 'bg-success-soft text-success' : 'bg-coin-soft text-warning-foreground')}>
            {b.settledAt ? (b.refunded === b.deposit ? t('Refunded', 'คืนเงินแล้ว') : b.refunded ? t('Partly refunded', 'คืนบางส่วน') : t('Paid to tutor', 'จ่ายติวเตอร์แล้ว')) : t(`${b.deposit} held by TEMBO`, `TEMBO พักไว้ ${b.deposit}`)}
          </span>
        </div>
        <dl className="space-y-1">
          <div className="flex justify-between"><dt>{t('Lesson price (paid in Coin)', 'ค่าเรียน (ชำระด้วยเหรียญ)')}</dt><dd className="font-bold">{b.deposit.toLocaleString()} <CoinWord /></dd></div>
          {b.settledAt ? (
            <>
              {b.refunded > 0 && <div className="flex justify-between text-success"><dt>{learner ? t('Refunded to you', 'คืนให้คุณ') : t('Refunded to the student', 'คืนผู้เรียน')}</dt><dd className="font-bold">+{b.refunded}</dd></div>}
              {b.forfeited > 0 && <div className="flex justify-between"><dt>{t(`Platform fee ${b.feePercent}%`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}%`)}</dt><dd>−{b.platformFee}</dd></div>}
              {b.forfeited > 0 && <div className="flex justify-between font-extrabold"><dt>{t('Tutor received', 'ติวเตอร์ได้รับ')}</dt><dd>{b.tutorPayout.toLocaleString()} <CoinWord /></dd></div>}
            </>
          ) : (
            <>
              <div className="flex justify-between text-muted-foreground"><dt>{t(`Platform fee ${b.feePercent}% (from the tutor)`, `ค่าธรรมเนียมแพลตฟอร์ม ${b.feePercent}% (หักจากติวเตอร์)`)}</dt><dd>−{b.feePreview.fee}</dd></div>
              <div className="flex justify-between font-bold"><dt>{t('Tutor receives after the lesson', 'ติวเตอร์ได้รับหลังเรียนเสร็จ')}</dt><dd>{b.feePreview.net.toLocaleString()} <CoinWord /></dd></div>
            </>
          )}
        </dl>
        {!b.settledAt && <p className="text-muted-foreground">{t('TEMBO holds the payment until the lesson is completed or a refund decision is made.', 'TEMBO พักค่าเรียนไว้จนกว่าจะเรียนเสร็จหรือมีการตัดสินคืนเงิน')}</p>}
        {b.cancelReason && <p className="text-muted-foreground">{t('Reason', 'เหตุผล')}: {b.cancelReason}</p>}
      </section>

      {b.phase === 'UPCOMING' && (
        <>
          <p className="flex items-center gap-2 rounded-[14px] bg-lavender-soft p-3 text-xs text-indigo"><BellRing className="size-4 text-primary" />{t(`We’ll remind you ${TUTOR_RULES.REMIND_BEFORE_MINUTES} minutes before the session.`, `เราจะเตือนก่อนเริ่มเรียน ${TUTOR_RULES.REMIND_BEFORE_MINUTES} นาที`)}</p>
          <div className="flex gap-2">
            <Link href={`/chat/u/${other.id}`} className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-bold text-white"><MessageCircle className="size-4" />{learner ? t('Message tutor', 'ทักติวเตอร์') : t('Message student', 'ทักผู้เรียน')}</Link>
            <a href={gcal} target="_blank" rel="noopener noreferrer" className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-lavender-soft text-sm font-bold text-indigo"><CalendarPlus className="size-4" />{t('Add to Calendar', 'เพิ่มในปฏิทิน')}</a>
          </div>
          {b.cancelRefund !== null && <button type="button" onClick={() => setCancel(true)} className="w-full rounded-xl py-2.5 text-sm font-bold text-destructive hover:bg-destructive/10">{t('Cancel booking', 'ยกเลิกการจอง')}</button>}
        </>
      )}

      {(b.phase === 'IN_PROGRESS' || b.phase === 'AWAITING') && (
        <section className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
          <h2 className="text-sm font-extrabold">{t('How did the lesson go?', 'เรียนเป็นอย่างไรบ้าง?')}</h2>
          {b.canReport ? (
            <>
              <Button type="button" className="w-full" disabled={busy} onClick={() => report('HAPPENED')}><CheckCircle2 />{t('The lesson happened', 'ได้เรียนแล้ว')}</Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1 text-xs" disabled={busy} onClick={() => setConfirmOutcome('OTHER_NO_SHOW')}>{learner ? t('Tutor didn’t show', 'ติวเตอร์ไม่มา') : t('Student didn’t show', 'ผู้เรียนไม่มา')}</Button>
                <Button type="button" variant="outline" className="flex-1 text-xs" disabled={busy} onClick={() => setConfirmOutcome('MY_NO_SHOW')}>{t('I couldn’t make it', 'ฉันไม่ได้ไป')}</Button>
              </div>
            </>
          ) : (
            <p className="flex items-start gap-2 text-xs text-muted-foreground"><Hourglass className="mt-0.5 size-4 shrink-0 text-primary" />
              {t(`You reported. Waiting for ${other.name}. If they don’t respond, TEMBO settles it automatically on ${fmtDate(b.autoSettleAt)}.`, `คุณแจ้งผลแล้ว กำลังรอ ${other.name} ถ้าไม่ตอบ ระบบจะสรุปให้อัตโนมัติวันที่ ${fmtDate(b.autoSettleAt)}`)}</p>
          )}
          <Link href={`/chat/u/${other.id}`} className="flex items-center justify-center gap-1.5 text-xs font-bold text-primary"><MessageCircle className="size-3.5" />{t(`Message ${other.name}`, `ทัก ${other.name}`)}</Link>
        </section>
      )}

      {b.status === 'REFUNDED' && b.settledAt && (
        <section className="space-y-2 rounded-[20px] bg-card p-4 text-xs shadow-card">
          <h2 className="text-sm font-extrabold">{t('Refund timeline', 'ลำดับการคืนเงิน')}</h2>
          {b.myReportAt && <p className="flex gap-2"><Flag className="size-4 text-primary" />{fmtDate(b.myReportAt)} · {t('Lesson reported as not happening', 'แจ้งว่าไม่ได้เรียน')}</p>}
          <p className="flex gap-2"><Scale className="size-4 text-primary" />{fmtDate(b.settledAt)} · {t('Platform rules verified', 'ตรวจตามกฎของแพลตฟอร์มแล้ว')}</p>
          <p className="flex gap-2"><Coins className="size-4 text-warning" />{fmtDate(b.settledAt)} · {t(`${b.refunded} Coin returned to the student’s balance`, `คืน ${b.refunded} เหรียญเข้ากระเป๋าผู้เรียน`)}</p>
        </section>
      )}

      {b.canReview && (
        <Link href={`/bookings/${b.id}/review`} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white"><Star className="size-4" />{t('Rate this lesson', 'ให้คะแนนคาบนี้')} · +{TUTOR_RULES.REVIEW_REWARD} <CoinWord /></Link>
      )}
      {b.reviewed && learner && <p className="text-center text-xs font-bold text-success">{t('Thanks for your review!', 'ขอบคุณสำหรับรีวิว!')}</p>}

      {cancel && <CancelModal b={b} busy={busy} onClose={() => setCancel(false)} onConfirm={doCancel} />}
      {confirmOutcome && (
        <Modal label={t('Confirm', 'ยืนยัน')} onClose={() => setConfirmOutcome(null)}>
          <p className="text-lg font-extrabold">{confirmOutcome === 'OTHER_NO_SHOW' ? (learner ? t('Tutor didn’t show up?', 'ติวเตอร์ไม่มาใช่ไหม?') : t('Student didn’t show up?', 'ผู้เรียนไม่มาใช่ไหม?')) : t('You couldn’t make it?', 'คุณไม่ได้ไปใช่ไหม?')}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {confirmOutcome === 'MY_NO_SHOW'
              ? (learner ? t('The tutor will still be paid for the lesson.', 'ติวเตอร์จะยังได้รับค่าเรียน') : t('The student gets the full payment back.', 'ผู้เรียนจะได้ค่าเรียนคืนเต็มจำนวน'))
              : t('If they agree or don’t respond within 48 hours, it’s settled this way. If they disagree, an admin decides.', 'ถ้าอีกฝ่ายยอมรับหรือไม่ตอบภายใน 48 ชม. จะสรุปตามนี้ ถ้าไม่ตรงกัน แอดมินจะตัดสิน')}
          </p>
          <div className="mt-4 flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setConfirmOutcome(null)}>{t('Back', 'กลับ')}</Button>
            <Button type="button" variant="danger" className="flex-1" disabled={busy} onClick={() => report(confirmOutcome)}>{t('Confirm', 'ยืนยัน')}</Button>
          </div>
        </Modal>
      )}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="flex items-start gap-2.5"><span className="mt-0.5 text-primary">{icon}</span><div><p className="text-[10px] text-muted-foreground">{label}</p><p className="text-sm font-bold">{value}</p></div></div>;
}

function CancelModal({ b, busy, onClose, onConfirm }: { b: TutorBookingItem; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  const learner = b.role === 'LEARNER';
  const full = b.cancelRefund === b.deposit;
  return (
    <Modal label={t('Cancel booking', 'ยกเลิกการจอง')} onClose={onClose}>
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive"><Ban className="size-6" /></span>
      <p className="mt-2 text-lg font-extrabold">{t('Cancel this booking?', 'ยกเลิกการจองนี้?')}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {learner
          ? full ? t(`You’ll get all ${b.deposit} Coin back.`, `คุณจะได้ค่าเรียนคืนเต็ม ${b.deposit} เหรียญ`)
            : t(`Less than ${TUTOR_RULES.FREE_CANCEL_HOURS} hours before the lesson: you’ll get ${b.cancelRefund} of ${b.deposit} Coin back (the rest compensates the tutor).`, `เหลือไม่ถึง ${TUTOR_RULES.FREE_CANCEL_HOURS} ชม. จะได้คืน ${b.cancelRefund} จาก ${b.deposit} เหรียญ (ที่เหลือเป็นค่าชดเชยติวเตอร์)`)
          : t(`The student gets all ${b.deposit} Coin back and is notified.`, `ผู้เรียนจะได้ค่าเรียนคืนเต็ม ${b.deposit} เหรียญ และได้รับแจ้งเตือน`)}
      </p>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} rows={2} placeholder={t('Reason (optional)', 'เหตุผล (ไม่บังคับ)')} className="mt-3 w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary" />
      <div className="mt-3 flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>{t('Keep booking', 'ไม่ยกเลิก')}</Button>
        <Button type="button" variant="danger" className="flex-1" disabled={busy} onClick={() => onConfirm(reason)}>{t('Cancel booking', 'ยกเลิกการจอง')}</Button>
      </div>
    </Modal>
  );
}

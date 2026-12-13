'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, CalendarCheck, Flag, GraduationCap, MapPin, MessageCircle, Monitor, Pencil, Timer } from 'lucide-react';
import {
  REPORT_REASON_LABEL, REPORT_REASONS, REVIEW_TAG_LABEL, TUTOR_MODE_LABEL, TUTOR_SUBJECT_LABEL, tutorDeposit, tutorPrice,
  type ReportReason, type TutorPostDetail,
} from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { fmtSlot, RatingLine, Stars, TutorAvatar } from '@/components/tutor/ui';
import { Button, cx, EmptyState, ErrorText, fmtDate, Modal, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function TutorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><TutorDetail id={id} /></AppShell>;
}

/** Figma: TUTOR / Detail */
function TutorDetail({ id }: { id: string }) {
  const { t, p: pick, lang } = useT();
  const [p, setP] = useState<TutorPostDetail | null | undefined>(undefined);
  const [slot, setSlot] = useState<string | null>(null);
  const [reportReview, setReportReview] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const load = () => api<TutorPostDetail>(`/tutors/${id}`).then((r) => { setP(r); setSlot((s) => s ?? r.nextSlots[0] ?? null); }).catch(() => setP(null));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleOpen() {
    if (!p) return;
    try { const r = await api<TutorPostDetail>(`/tutors/${id}`, { method: 'PATCH', body: JSON.stringify({ open: !p.open }) }); setP(r); setToast(r.open ? t('Now taking bookings', 'เปิดรับจองแล้ว') : t('Bookings closed', 'ปิดรับจองแล้ว')); }
    catch (e) { setToast((e as Error).message); }
  }

  if (p === undefined) return <Spinner />;
  if (p === null) return <EmptyState icon={<GraduationCap />} title={t('Tutor post not found', 'ไม่พบโพสต์ติวเตอร์')} action={<Link href="/tutors" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Find a tutor', 'หาติวเตอร์')}</Link>} />;
  const minM = Math.min(...p.durations);

  return (
    <div className="space-y-3 pb-24">
      <div className="flex items-center justify-between">
        <Link href="/tutors" className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Tutors', 'ติวเตอร์')}</Link>
        {!p.isMine && <Link href={`/chat/u/${p.tutor.id}`} className="flex items-center gap-1 rounded-full bg-lavender-soft px-3 py-1.5 text-xs font-bold text-primary"><MessageCircle className="size-3.5" />{t('Message', 'ทักแชท')}</Link>}
      </div>
      <div className="leading-tight">
        <p className="text-[11px] font-bold tracking-wide text-primary">{t('TUTOR', 'ติวเตอร์')}</p>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Tutor profile', 'โปรไฟล์ติวเตอร์')}</h1>
      </div>

      <section className="space-y-3 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex items-start gap-3">
          <TutorAvatar name={p.tutor.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-lg font-extrabold">{p.tutor.name}{p.tutor.verified && <BadgeCheck className="size-4 shrink-0 text-success" aria-label={t('Verified', 'ยืนยันแล้ว')} />}</p>
            <p className="text-sm font-bold text-primary">{p.topic}</p>
            <RatingLine rating={p.rating} count={p.ratingCount} />
          </div>
          <div className="shrink-0 text-right leading-tight">
            <p className="text-xl font-extrabold">฿{p.pricePerHour.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">{t('per hour', 'ต่อชั่วโมง')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-indigo">{pick(TUTOR_SUBJECT_LABEL[p.subject])}</span>
          {p.tags.map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{x}</span>)}
        </div>
        {p.isMine && (
          <div className="flex flex-wrap gap-2 border-t border-border/50 pt-3">
            <Link href={`/tutors/${p.id}/edit`} className="flex items-center gap-1 rounded-xl bg-lavender-soft px-3 py-2 text-xs font-bold text-primary"><Pencil className="size-3.5" />{t('Edit post', 'แก้ไขโพสต์')}</Link>
            <button type="button" onClick={toggleOpen} className={cx('rounded-xl px-3 py-2 text-xs font-bold', p.open ? 'bg-muted text-muted-foreground' : 'bg-success-soft text-success')}>{p.open ? t('Pause bookings', 'ปิดรับจองชั่วคราว') : t('Open bookings', 'เปิดรับจอง')}</button>
            <Link href="/tutors?filter=myclasses&view=schedule" className="rounded-xl bg-lavender-soft px-3 py-2 text-xs font-bold text-primary">{t('My classes', 'คลาสที่สอน')}</Link>
          </div>
        )}
      </section>

      <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('About the session', 'เกี่ยวกับการสอน')}</h2>
        <p className="text-sm whitespace-pre-line text-muted-foreground">{p.description}</p>
        <div className="space-y-1.5 pt-1 text-xs">
          <p className="flex items-start gap-2"><GraduationCap className="size-4 shrink-0 text-primary" /><span><b>{t('Experience', 'ประสบการณ์')}:</b> {p.experience}</span></p>
          <p className="flex items-start gap-2">{p.mode === 'ONLINE' ? <Monitor className="size-4 shrink-0 text-primary" /> : <MapPin className="size-4 shrink-0 text-primary" />}<span><b>{pick(TUTOR_MODE_LABEL[p.mode])}</b>{p.place ? ` · ${p.place}` : ''}</span></p>
          <p className="flex items-start gap-2"><Timer className="size-4 shrink-0 text-primary" /><span>{p.durations.map((d) => t(`${d} min (฿${tutorPrice(p.pricePerHour, d)} · ${tutorDeposit(d)} Coin deposit)`, `${d} นาที (฿${tutorPrice(p.pricePerHour, d)} · มัดจำ ${tutorDeposit(d)} เหรียญ)`)).join(' · ')}</span></p>
        </div>
      </section>

      <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">{t('Available time', 'เวลาว่าง')}</h2><span className="text-[11px] text-muted-foreground">{t('Bangkok time', 'เวลาไทย')}</span></div>
        {p.nextSlots.length ? (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Available time', 'เวลาว่าง')}>
            {p.nextSlots.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={slot === s} onClick={() => setSlot(s)}
                className={cx('rounded-xl px-2 py-2 text-left text-[11px] leading-tight font-bold', slot === s ? 'bg-primary text-white' : 'bg-lavender-soft text-indigo')}>{fmtSlot(s, t, lang)}</button>
            ))}
          </div>
        ) : <p className="text-xs text-muted-foreground">{p.open ? t('No free time in the next 2 weeks.', 'ยังไม่มีเวลาว่างใน 2 สัปดาห์') : t('Not taking bookings right now.', 'ยังไม่เปิดรับจองตอนนี้')}</p>}
      </section>

      <section className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold">{t('What students say', 'รีวิวจากผู้เรียน')}</h2>
          {p.rating !== null && <span className="flex items-center gap-1 text-xs"><Stars value={p.rating} /><b>{p.rating.toFixed(1)}</b></span>}
        </div>
        {p.tagCounts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">{p.tagCounts.map((x) => <span key={x.tag} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{pick(REVIEW_TAG_LABEL[x.tag])} · {x.count}</span>)}</div>
        )}
        {!p.reviews.length ? <p className="text-xs text-muted-foreground">{t('No reviews yet.', 'ยังไม่มีรีวิว')}</p> : p.reviews.map((r) => (
          <article key={r.id} className="space-y-1 border-t border-border/50 pt-2.5 first-of-type:border-0 first-of-type:pt-0">
            <div className="flex items-center gap-2">
              <TutorAvatar name={r.author} size="sm" />
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-extrabold">{r.author}</p><Stars value={r.rating} /></div>
              <span className="text-[10px] text-muted-foreground">{fmtDate(r.createdAt)}</span>
              {!r.mine && <button type="button" onClick={() => setReportReview(r.id)} aria-label={t('Report review', 'รายงานรีวิว')} className="rounded-full p-1 text-muted-foreground hover:text-destructive"><Flag className="size-3.5" /></button>}
            </div>
            {r.tags.length > 0 && <p className="text-[11px] font-bold text-primary">{r.tags.map((x) => pick(REVIEW_TAG_LABEL[x])).join(' · ')}</p>}
            {r.comment && <p className="text-[13px] text-muted-foreground">“{r.comment}”</p>}
          </article>
        ))}
      </section>

      {!p.isMine && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/50 bg-card/95 backdrop-blur-xl">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[10px] text-muted-foreground">{t('Selected', 'เลือกไว้')}</p>
              <p className="truncate text-sm font-extrabold">{slot ? fmtSlot(slot, t, lang) : '—'}</p>
            </div>
            {p.bookBlocked
              ? <span className="rounded-xl bg-muted px-4 py-3 text-xs font-bold text-muted-foreground">{p.bookBlocked}</span>
              : <Link href={`/tutors/${p.id}/book${slot ? `?start=${encodeURIComponent(slot)}&minutes=${minM}` : ''}`} className="flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white hover:bg-primary/90">
                <CalendarCheck className="size-4" />{t(`Book for ฿${tutorPrice(p.pricePerHour, minM)}`, `จอง ฿${tutorPrice(p.pricePerHour, minM)}`)}
              </Link>}
          </div>
        </div>
      )}
      {reportReview && <ReportReview id={reportReview} onClose={(m) => { setReportReview(null); if (m) setToast(m); }} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

function ReportReview({ id, onClose }: { id: string; onClose: (msg?: string) => void }) {
  const { t, p } = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  async function send() {
    if (!reason) { setError(t('Choose a reason', 'เลือกเหตุผล')); return; }
    try { await post(`/tutors/reviews/${id}/report`, { reason, detail }); onClose(t('Thanks. Our team will review it.', 'ขอบคุณ ทีมงานจะตรวจสอบ')); }
    catch (e) { setError((e as Error).message); }
  }
  return (
    <Modal label={t('Report review', 'รายงานรีวิว')} onClose={() => onClose()}>
      <div className="space-y-3 text-left">
        <p className="text-lg font-extrabold">{t('Report this review', 'รายงานรีวิวนี้')}</p>
        <div className="space-y-1.5" role="radiogroup">
          {REPORT_REASONS.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
              className={cx('w-full rounded-xl border px-3 py-2.5 text-left text-sm font-bold', reason === r ? 'border-primary bg-lavender-soft text-primary' : 'border-border')}>{p(REPORT_REASON_LABEL[r])}</button>
          ))}
        </div>
        <textarea value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} rows={2} placeholder={t('Tell us more (optional)', 'รายละเอียดเพิ่มเติม (ไม่บังคับ)')} className="w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary" />
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => onClose()}>{t('Cancel', 'ยกเลิก')}</Button>
          <Button type="button" variant="danger" className="flex-1" onClick={send}>{t('Send report', 'ส่งรายงาน')}</Button>
        </div>
      </div>
    </Modal>
  );
}

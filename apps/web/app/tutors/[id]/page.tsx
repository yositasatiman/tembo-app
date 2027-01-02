'use client';
import { Suspense, use, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Flag, GraduationCap, ImageIcon, MapPin, MessageCircle, Pencil, Timer } from 'lucide-react';
import {
  REPORT_REASON_LABEL, REPORT_REASONS, REVIEW_TAG_LABEL, TUTOR_MODE_LABEL, TUTOR_SUBJECT_LABEL,
  type ReportReason, type TutorPostDetail,
} from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { PostReviewBanner, RatingLine, Stars, TutorAvatar } from '@/components/tutor/ui';
import { BookingPicker } from '@/components/tutor/booking';
import { Button, cx, EmptyState, ErrorText, fmtDate, Modal, Spinner, Toast, VerifiedBadge } from '@/components/ui';
import { useT, CoinWord } from '@/lib/i18n';

export default function TutorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Suspense fallback={<Spinner />}><TutorDetail id={id} /></Suspense></AppShell>;
}

/** Figma: TUTOR / Detail */
function TutorDetail({ id }: { id: string }) {
  const { t, p: pick, lang } = useT();
  const params = useSearchParams();
  const [p, setP] = useState<TutorPostDetail | null | undefined>(undefined);
  const [reportReview, setReportReview] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const load = () => api<TutorPostDetail>(`/tutors/${id}`).then(setP).catch(() => setP(null));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // ลิงก์ "จอง" จากการ์ด (#book) → เลื่อนไปที่การ์ดเลือกวันและเวลา
  useEffect(() => { if (p && window.location.hash === '#book') document.getElementById('book')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [p]);

  async function toggleOpen() {
    if (!p) return;
    try { const r = await api<TutorPostDetail>(`/tutors/${id}`, { method: 'PATCH', body: JSON.stringify({ open: !p.open }) }); setP(r); setToast(r.open ? t('Now taking bookings', 'เปิดรับจองแล้ว') : t('Bookings closed', 'ปิดรับจองแล้ว')); }
    catch (e) { setToast((e as Error).message); }
  }

  if (p === undefined) return <Spinner />;
  if (p === null) return <EmptyState icon={<GraduationCap />} title={t('Tutor post not found', 'ไม่พบโพสต์ติวเตอร์')} action={<Link href="/tutors" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Find a tutor', 'หาติวเตอร์')}</Link>} />;

  const modeChips = p.mode === 'BOTH' ? [t('Online', 'ออนไลน์'), t('On-site', 'ออนไซต์')] : [p.mode === 'ONLINE' ? t('Online', 'ออนไลน์') : t('On-site', 'ออนไซต์')];
  const sub = [p.tutor.faculty, p.ratingCount ? null : t('No reviews yet', 'ยังไม่มีรีวิว')].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-[600px] space-y-3">
      <div className="flex items-center justify-between">
        <Link href="/tutors" className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Tutors', 'ติวเตอร์')}</Link>
        {!p.isMine && <Link href={`/chat/u/${p.tutor.id}`} className="flex items-center gap-1 rounded-full bg-lavender-soft px-3 py-1.5 text-xs font-bold text-primary"><MessageCircle className="size-3.5" />{t('Message', 'ทักแชท')}</Link>}
      </div>
      <div className="leading-tight">
        <p className="text-[11px] font-bold text-primary">{t('Tutor', 'ติวเตอร์')}</p>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Tutor profile', 'โปรไฟล์ติวเตอร์')}</h1>
      </div>
      <PostReviewBanner p={p} />

      {/* Figma: 03 Tutor Detail / Profile */}
      <section className="space-y-3 rounded-[18px] bg-card p-4 shadow-card">
        <div className="flex items-start gap-3">
          <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-lavender to-lavender-soft text-primary/60">
            {p.coverUrl ? <img src={p.coverUrl} alt="" className="size-full object-cover" /> : <ImageIcon className="size-6" />}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="flex items-center gap-1 text-base font-extrabold">{p.tutor.name}{p.tutor.verified && <VerifiedBadge size={15} />}</p>
            <p className="mt-0.5 text-sm font-bold text-primary">{p.topic}</p>
            {p.ratingCount > 0 ? <RatingLine rating={p.rating} count={p.ratingCount} /> : null}
            {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
          </div>
          <div className="shrink-0 text-right leading-tight">
            <p className="text-lg font-extrabold">{p.pricePerHour.toLocaleString()} <CoinWord /></p>
            <p className="text-[10px] text-muted-foreground">{t('per hour', 'ต่อชั่วโมง')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-indigo">{pick(TUTOR_SUBJECT_LABEL[p.subject])}</span>
          {p.tags.map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{x}</span>)}
          {modeChips.map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">{x}</span>)}
        </div>
        {p.isMine && (
          <div className="flex flex-wrap gap-2 border-t border-border/50 pt-3">
            <Link href={`/tutors/${p.id}/edit`} className="flex items-center gap-1 rounded-xl bg-lavender-soft px-3 py-2 text-xs font-bold text-primary"><Pencil className="size-3.5" />{t('Edit post', 'แก้ไขโพสต์')}</Link>
            <button type="button" onClick={toggleOpen} className={cx('rounded-xl px-3 py-2 text-xs font-bold', p.open ? 'bg-muted text-muted-foreground' : 'bg-success-soft text-success')}>{p.open ? t('Pause bookings', 'ปิดรับจองชั่วคราว') : t('Open bookings', 'เปิดรับจอง')}</button>
            <Link href="/tutors?filter=myclasses&view=schedule" className="rounded-xl bg-lavender-soft px-3 py-2 text-xs font-bold text-primary">{t('My classes', 'คลาสที่สอน')}</Link>
          </div>
        )}
      </section>

      {/* Figma: About */}
      <section className="space-y-2 rounded-[18px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('About the teaching', 'เกี่ยวกับการสอน')}</h2>
        <p className="text-sm whitespace-pre-line text-muted-foreground">{p.description}</p>
        <div className="space-y-1.5 pt-1 text-xs">
          {p.experience && <p className="flex items-start gap-2"><GraduationCap className="size-4 shrink-0 text-primary" /><span>{t('Experience', 'ประสบการณ์')}: {p.experience}</span></p>}
          <p className="flex items-start gap-2"><MapPin className="size-4 shrink-0 text-primary" /><span>{pick(TUTOR_MODE_LABEL[p.mode])}{p.place ? ` · ${p.place}` : ''}</span></p>
          <p className="flex items-start gap-2"><Timer className="size-4 shrink-0 text-primary" /><span>{p.flexibleDuration ? t('Student chooses the length', 'ตามผู้เรียนต้องการ') + ' · ' : ''}{p.durations.map((d) => t(`${d} min`, `${d} นาที`)).join(' · ')}</span></p>
        </div>
      </section>

      {/* Figma: Schedule and booking */}
      <BookingPicker p={p} initialStart={params.get('start')} initialMinutes={Number(params.get('minutes')) || undefined} />

      <section className="space-y-2.5 rounded-[18px] bg-card p-4 shadow-card">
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

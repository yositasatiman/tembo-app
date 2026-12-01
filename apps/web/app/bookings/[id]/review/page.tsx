'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Coins, Send, Star } from 'lucide-react';
import { REVIEW_TAG_LABEL, REVIEW_TAGS, TUTOR_RULES, type ReviewTag, type TutorBookingItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { fmtTime, TutorAvatar } from '@/components/tutor/ui';
import { cx, EmptyState, ErrorText, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Review id={id} /></AppShell>;
}

const WORD = [['', ''], ['Poor', 'ควรปรับปรุง'], ['Fair', 'พอใช้'], ['Good', 'ดี'], ['Great', 'ดีมาก'], ['Excellent', 'ยอดเยี่ยม']];

/** Figma: TUTOR / Review */
function Review({ id }: { id: string }) {
  const { t, p, lang } = useT();
  const { reload } = useMe();
  const router = useRouter();
  const [b, setB] = useState<TutorBookingItem | null | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api<TutorBookingItem>(`/bookings/${id}`).then(setB).catch(() => setB(null)); }, [id]);
  if (b === undefined) return <Spinner />;
  if (!b || !b.canReview) return <EmptyState icon={<Star />} title={b?.reviewed ? t('You already reviewed this lesson', 'คุณรีวิวคาบนี้แล้ว') : t('You can’t review this lesson', 'รีวิวคาบนี้ไม่ได้')} action={<Link href={`/bookings/${id}`} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back', 'กลับ')}</Link>} />;

  async function submit() {
    if (!rating) { setError(t('Tap the stars to rate your tutor', 'แตะดาวเพื่อให้คะแนน')); return; }
    setBusy(true); setError('');
    try { await post(`/bookings/${id}/review`, { rating, tags, comment }); await reload(); router.replace(`/tutors/${b!.post.id}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-md space-y-3">
      <Link href={`/bookings/${id}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</Link>
      <div className="leading-tight">
        <p className="text-[11px] font-bold tracking-wide text-primary">{t('TUTOR', 'ติวเตอร์')}</p>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('How was your session?', 'คาบเรียนเป็นอย่างไรบ้าง?')}</h1>
        <p className="text-xs text-muted-foreground">{t('Your review helps other students choose with confidence.', 'รีวิวของคุณช่วยให้เพื่อน ๆ เลือกติวเตอร์ได้มั่นใจขึ้น')}</p>
      </div>
      <div className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-card">
        <TutorAvatar name={b.tutor.name} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-sm font-extrabold">{b.tutor.name}{b.tutor.verified && <BadgeCheck className="size-3.5 text-success" />}</p>
          <p className="truncate text-xs font-bold text-primary">{b.post.topic}</p>
          <p className="text-[11px] text-muted-foreground">{fmtTime(b.startsAt, lang)}–{fmtTime(b.endsAt, lang)}</p>
        </div>
        <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-extrabold text-success">{t('COMPLETED', 'เรียนเสร็จ')}</span>
      </div>
      <section className="space-y-2 rounded-[20px] bg-card p-4 text-center shadow-card">
        <p className="text-sm font-extrabold">{t('Rate your tutor', 'ให้คะแนนติวเตอร์')}</p>
        <div className="flex justify-center gap-2" role="radiogroup" aria-label={t('Rating', 'คะแนน')}>
          {[1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" role="radio" aria-checked={rating === i} aria-label={`${i}`} onClick={() => setRating(i)}>
              <Star className={cx('size-9', i <= rating ? 'fill-warning text-warning' : 'text-[#d9d2ee]')} />
            </button>
          ))}
        </div>
        {rating > 0 && <p className="text-xs font-bold text-primary">{t(`${WORD[rating][0]} — ${rating} stars`, `${WORD[rating][1]} — ${rating} ดาว`)}</p>}
      </section>
      <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
        <p className="text-sm font-extrabold">{t('What stood out?', 'จุดเด่นของติวเตอร์')}</p>
        <div className="flex flex-wrap gap-1.5">
          {REVIEW_TAGS.map((x) => (
            <button key={x} type="button" aria-pressed={tags.includes(x)} onClick={() => setTags((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x]))}
              className={cx('rounded-full px-3 py-1.5 text-xs font-bold', tags.includes(x) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(REVIEW_TAG_LABEL[x])}</button>
          ))}
        </div>
        <div className="flex items-center justify-between pt-1"><p className="text-sm font-extrabold">{t('Write a review', 'เขียนรีวิว')}</p><span className="text-[11px] text-muted-foreground">{comment.length} / {TUTOR_RULES.REVIEW_MAX}</span></div>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={TUTOR_RULES.REVIEW_MAX} rows={4} placeholder={t('What helped you most? Keep feedback respectful and specific.', 'อะไรช่วยคุณได้มากที่สุด เขียนอย่างสุภาพและเจาะจง')}
          className="w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary" />
      </section>
      <p className="flex items-center gap-2 rounded-[14px] bg-coin-soft p-3 text-xs font-bold"><Coins className="size-4 text-warning" />{t(`Earn ${TUTOR_RULES.REVIEW_REWARD} Coin when your review is submitted`, `ได้ ${TUTOR_RULES.REVIEW_REWARD} เหรียญเมื่อส่งรีวิว`)}</p>
      <ErrorText>{error}</ErrorText>
      <button type="button" onClick={submit} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white disabled:opacity-50"><Send className="size-4" />{busy ? t('Sending…', 'กำลังส่ง…') : t('Submit review', 'ส่งรีวิว')}</button>
    </div>
  );
}

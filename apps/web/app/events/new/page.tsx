'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, CheckCircle2, Eye, FilePen, Send, ShieldCheck } from 'lucide-react';
import { quoteEvent, type DraftDetail, type DraftSummary, type EventDetail } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { usePolicy } from '@/lib/policy';
import { AppShell, useMe } from '@/components/shell';
import { CoinBalance } from '@/components/coin/balance';
import { ErrorSummary } from '@/components/form';
import { Button, ErrorText, fmtDate, Modal, Spinner } from '@/components/ui';
import { EventCard } from '@/components/event/card';
import { blankEventForm, createBody, EventFields, eventIssues, issueSummary, previewSummary, type EventField, type EventForm } from '@/components/event/form';
import { CoinWord, useT } from '@/lib/i18n';

export default function NewEventPage() {
  return <AppShell><Suspense fallback={<Spinner />}><NewEvent /></Suspense></AppShell>;
}

/** Figma: FEED / Create Post (แท็บ Event) — กรอก → ตรวจทาน → ส่งให้แอดมินตรวจ, บันทึกร่างได้ */
function NewEvent() {
  const router = useRouter();
  const params = useSearchParams();
  const { me } = useMe();
  const { t } = useT();
  const [f, setF] = useState<EventForm>(blankEventForm);
  const [draftId, setDraftId] = useState<string | null>(params.get('draft'));
  const [loaded, setLoaded] = useState(!params.get('draft'));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState<DraftSummary | null>(null);
  const [created, setCreated] = useState<EventDetail | null>(null);

  useEffect(() => {
    const id = params.get('draft');
    if (!id || loaded) return;
    api<DraftDetail>(`/event-drafts/${id}`)
      .then((r) => setF({ ...blankEventForm(), ...(r.data as Partial<EventForm>) }))
      .catch(() => setDraftId(null))
      .finally(() => setLoaded(true));
  }, [params, loaded]);

  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const policy = usePolicy();
  const postFee = policy?.allowance.nextFee ?? 0;
  const issues = eventIssues(f, t, { mode: 'create', balance: me.balance, postFee });
  const errOf = (k: EventField) => (tried ? issues.find((i) => i.field === k)?.message : undefined);
  const q = quoteEvent({ rewardPerCheckIn: f.withReward ? f.reward || 0 : 0, rewardSlots: f.withReward ? f.slots || 0 : 0, postFee });
  const ownCost = q.total - (f.withReward ? Math.min(f.support || 0, q.rewardPool) : 0);

  function review() {
    setTried(true);
    if (issues.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setPreview(true);
  }
  async function saveDraft() {
    setBusy(true); setError('');
    try {
      const filled = (['title', 'hostName', 'category', 'description', 'location'] as const).filter((k) => !!String(f[k]).trim()).length;
      const body = { title: f.title.trim(), stepsDone: Math.min(4, Math.floor((filled / 5) * 4)), data: f };
      const r = draftId
        ? await api<DraftSummary>(`/event-drafts/${draftId}`, { method: 'PUT', body: JSON.stringify(body) })
        : await post<DraftSummary>('/event-drafts', body);
      setDraftId(r.id); setSaved(r);
      router.replace(`/events/new?draft=${r.id}`, { scroll: false });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function submit() {
    setBusy(true); setError('');
    try {
      const ev = await post<EventDetail>('/events', createBody(f));
      if (draftId) await api(`/event-drafts/${draftId}`, { method: 'DELETE' }).catch(() => undefined);
      setPreview(false); setCreated(ev);
    } catch (e) { setError((e as Error).message); setPreview(false); } finally { setBusy(false); }
  }

  if (!loaded) return <Spinner />;

  return (
    <div className="mx-auto max-w-2xl space-y-[10px]">
      <div className="flex items-center justify-between gap-3">
        <div className="leading-tight">
          <p className="text-[11px] font-bold tracking-wide text-primary">{t('EVENT', 'กิจกรรม')}</p>
          <h1 className="text-[26px] font-extrabold tracking-tight">{t('Create Event', 'สร้างกิจกรรม')}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CoinBalance />
          <button type="button" onClick={saveDraft} disabled={busy}
            className="shrink-0 rounded-full border border-[#ddd4f7] bg-indigo px-3 py-2 text-[13px] font-bold text-white hover:bg-indigo/90 disabled:opacity-60">
            {t('Save Draft', 'บันทึกร่าง')}
          </button>
        </div>
      </div>
      <div role="tablist" className="flex gap-1 rounded-full bg-card p-1 shadow-card">
        <span role="tab" aria-selected className="flex-1 rounded-full bg-primary py-2 text-center text-sm font-bold text-white">{t('Create', 'สร้าง')}</span>
        <Link role="tab" aria-selected={false} href="/events?filter=mine" className="flex-1 rounded-full py-2 text-center text-sm font-bold text-muted-foreground hover:text-indigo">{t('My Events', 'กิจกรรมของฉัน')}</Link>
      </div>
      <p className="flex items-start gap-2 rounded-[14px] bg-lavender-soft p-3 text-xs text-indigo">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        {t(`An admin reviews your event before it goes live. ${postFee ? `Posting fee ${postFee} Coin, refunded if it isn’t approved.` : 'This post uses one of your free monthly posts.'}`, `แอดมินจะตรวจก่อนขึ้นฟีด · ${postFee ? `ค่าโพสต์ ${postFee} เหรียญ คืนให้ถ้าไม่ผ่าน` : 'ใช้สิทธิ์โพสต์ฟรีประจำเดือน'}`)}
      </p>

      {tried && <ErrorSummary title={t('Your event needs a little more detail!', 'กิจกรรมยังกรอกไม่ครบ!')} items={issueSummary(issues, t)} />}

      <EventFields f={f} set={set} errOf={errOf} mode="create" />

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2.5 pt-1">
        <button type="button" onClick={() => router.push('/events')} className="flex h-[50px] flex-1 items-center justify-center rounded-[14px] border border-[#ddd4f7] bg-card text-[15px] font-bold text-indigo hover:bg-lavender-soft">
          {t('Cancel', 'ยกเลิก')}
        </button>
        <button type="button" onClick={review} className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] border border-primary bg-primary text-[15px] font-bold text-white hover:bg-primary/90">
          <Eye className="size-[17px]" />{t('Preview', 'ตรวจทาน')}
        </button>
      </div>

      {preview && (
        <Modal label={t('Preview', 'ตรวจทาน')} onClose={() => setPreview(false)}>
          <p className="text-lg font-extrabold">{t('This is how your event will look', 'หน้าตากิจกรรมของคุณในฟีด')}</p>
          <div className="mt-3 text-left"><EventCard e={previewSummary(f)} preview /></div>
          <div className="mt-3 flex justify-between rounded-xl bg-lavender-soft p-3 text-sm"><span className="text-muted-foreground">{t('Coin used now', 'เหรียญที่ใช้ตอนนี้')}</span><b>{ownCost.toLocaleString()} <CoinWord /></b></div>
          <div className="mt-4 flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setPreview(false)}>{t('Keep editing', 'แก้ไขต่อ')}</Button>
            <Button type="button" className="flex-1" disabled={busy} onClick={submit}><Send />{busy ? t('Sending…', 'กำลังส่ง…') : t('Submit for review', 'ส่งให้แอดมินตรวจ')}</Button>
          </div>
        </Modal>
      )}

      {saved && (
        <Modal label={t('Draft saved', 'บันทึกร่างแล้ว')} onClose={() => setSaved(null)}>
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-lavender text-primary"><FilePen className="size-7" /></span>
          <p className="mt-3 text-xl font-extrabold">{t('Draft Saved!', 'บันทึกร่างแล้ว!')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('Find it later under My Event → Organizing.', 'กลับมาแก้ต่อได้ที่ กิจกรรมของฉัน → ที่ฉันจัด')}</p>
          <p className="mt-2 text-xs text-muted-foreground">{t('Last edited', 'แก้ไขล่าสุด')} {fmtDate(saved.updatedAt)}</p>
          <div className="mt-4 flex gap-2">
            <Link href="/events?filter=mine&tab=drafts" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft px-3 text-center text-sm leading-tight font-bold text-indigo">{t('My Events', 'กิจกรรมของฉัน')}</Link>
            <Button type="button" className="flex-1" onClick={() => setSaved(null)}>{t('Continue Edit', 'แก้ไขต่อ')}</Button>
          </div>
        </Modal>
      )}

      {created && (
        <Modal label={t('Submitted', 'ส่งแล้ว')}>
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 className="size-7" /></span>
          <p className="mt-3 text-xl font-extrabold">{t('Submitted for review!', 'ส่งให้แอดมินตรวจแล้ว!')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('We’ll notify you when it’s approved and shows in the feed.', 'เราจะแจ้งเตือนเมื่ออนุมัติและกิจกรรมขึ้นฟีด')}</p>
          <div className="mt-4 flex gap-2">
            <Link href="/events?filter=mine" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft px-3 text-center text-sm leading-tight font-bold text-indigo">{t('My Events', 'กิจกรรมของฉัน')}</Link>
            <Button type="button" className="flex-1" onClick={() => router.replace(`/events/${created.id}`)}><CalendarDays />{t('View event', 'ดูกิจกรรม')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

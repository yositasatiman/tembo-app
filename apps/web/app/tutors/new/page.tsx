'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, FilePen, Send } from 'lucide-react';
import type { DraftDetail, DraftSummary, TutorPostDetail } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ErrorSummary } from '@/components/form';
import { Button, ErrorText, Modal, Spinner } from '@/components/ui';
import { blankTutorForm, DepositNote, tutorBody, TutorFields, tutorIssues, type TutorField, type TutorForm } from '@/components/tutor/form';
import { useT } from '@/lib/i18n';

export default function NewTutorPage() {
  return <AppShell><Suspense fallback={<Spinner />}><NewTutor /></Suspense></AppShell>;
}

/** Figma: TUTOR / Create Post */
function NewTutor() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [f, setF] = useState<TutorForm>(blankTutorForm);
  const [draftId, setDraftId] = useState<string | null>(params.get('draft'));
  const [loaded, setLoaded] = useState(!params.get('draft'));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [created, setCreated] = useState<TutorPostDetail | null>(null);
  useEffect(() => {
    const id = params.get('draft');
    if (!id || loaded) return;
    api<DraftDetail>(`/tutor-drafts/${id}`).then((r) => setF({ ...blankTutorForm(), ...(r.data as Partial<TutorForm>) })).catch(() => setDraftId(null)).finally(() => setLoaded(true));
  }, [params, loaded]);

  const set = <K extends keyof TutorForm>(k: K, v: TutorForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const issues = tutorIssues(f, t);
  const errOf = (k: TutorField) => (tried ? issues.find((i) => i.field === k)?.message : undefined);
  const missing = issues.filter((i) => i.missing).map((i) => i.missing!);
  const summary = [...(missing.length ? [t(`Please fill in: ${missing.join(', ')}`, `กรุณากรอก: ${missing.join(', ')}`)] : []), ...issues.filter((i) => !i.missing).map((i) => i.message)];

  async function saveDraft() {
    setBusy(true); setError('');
    try {
      const body = { title: f.topic.trim(), stepsDone: 0, data: f };
      const r = draftId ? await api<DraftSummary>(`/tutor-drafts/${draftId}`, { method: 'PUT', body: JSON.stringify(body) }) : await post<DraftSummary>('/tutor-drafts', body);
      setDraftId(r.id); setSaved(true);
      router.replace(`/tutors/new?draft=${r.id}`, { scroll: false });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function publish() {
    setTried(true);
    if (issues.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setBusy(true); setError('');
    try {
      const p = await post<TutorPostDetail>('/tutors', tutorBody(f));
      if (draftId) await api(`/tutor-drafts/${draftId}`, { method: 'DELETE' }).catch(() => undefined);
      setCreated(p);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (!loaded) return <Spinner />;

  return (
    <div className="mx-auto max-w-2xl space-y-[10px]">
      <div className="leading-tight">
        <p className="text-[11px] font-bold tracking-wide text-primary">{t('TUTOR', 'ติวเตอร์')}</p>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Create a tutor post', 'สร้างโพสต์ติวเตอร์')}</h1>
        <p className="text-xs text-muted-foreground">{t('Share what you teach and when students can book you.', 'บอกว่าสอนอะไร และนักศึกษาจองคุณได้เมื่อไร')}</p>
      </div>
      <div role="tablist" className="flex gap-1 rounded-full bg-card p-1 shadow-card">
        <span role="tab" aria-selected className="flex-1 rounded-full bg-primary py-2 text-center text-sm font-bold text-white">{t('Create', 'สร้าง')}</span>
        <Link role="tab" aria-selected={false} href="/tutors?filter=myclasses" className="flex-1 rounded-full py-2 text-center text-sm font-bold text-muted-foreground hover:text-indigo">{t('My Post', 'โพสต์ของฉัน')}</Link>
      </div>
      {tried && <ErrorSummary title={t('Your post needs a little more detail!', 'โพสต์ยังกรอกไม่ครบ!')} items={summary} />}
      <TutorFields f={f} set={set} errOf={errOf} />
      <DepositNote />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2.5 pt-1">
        <button type="button" onClick={saveDraft} disabled={busy} className="flex h-[50px] flex-1 items-center justify-center rounded-[14px] border border-[#ddd4f7] bg-card text-[15px] font-bold text-indigo hover:bg-lavender-soft disabled:opacity-60">{t('Save Draft', 'บันทึกร่าง')}</button>
        <button type="button" onClick={publish} disabled={busy} className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white hover:bg-primary/90 disabled:opacity-60"><Send className="size-[17px]" />{busy ? t('Submitting…', 'กำลังส่ง…') : t('Submit for review', 'ส่งตรวจสอบ')}</button>
      </div>
      {saved && (
        <Modal label={t('Draft saved', 'บันทึกร่างแล้ว')} onClose={() => setSaved(false)}>
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-lavender text-primary"><FilePen className="size-7" /></span>
          <p className="mt-3 text-xl font-extrabold">{t('Draft Saved!', 'บันทึกร่างแล้ว!')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('Find it later under Tutor → My board.', 'กลับมาแก้ต่อได้ที่ ติวเตอร์ → บอร์ดของฉัน')}</p>
          <div className="mt-4 flex gap-2">
            <Link href="/tutors?filter=myclasses" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo">{t('My board', 'บอร์ดของฉัน')}</Link>
            <Button type="button" className="flex-1" onClick={() => setSaved(false)}>{t('Continue Edit', 'แก้ไขต่อ')}</Button>
          </div>
        </Modal>
      )}
      {created && (
        <Modal label={t('Submitted for review', 'ส่งตรวจสอบแล้ว')}>
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 className="size-7" /></span>
          <p className="mt-3 text-xl font-extrabold">{t('Submitted for review', 'ส่งตรวจสอบแล้ว')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('An admin will review your post. It goes public once approved — we’ll notify you either way.', 'แอดมินจะตรวจสอบโพสต์ของคุณ เมื่ออนุมัติแล้วโพสต์จะแสดงต่อสาธารณะ และเราจะแจ้งผลให้ทราบ')}</p>
          <div className="mt-4 flex gap-2">
            <Link href="/tutors?filter=myclasses" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo">{t('My board', 'บอร์ดของฉัน')}</Link>
            <Button type="button" className="flex-1" onClick={() => router.replace(`/tutors/${created.id}`)}>{t('View post', 'ดูโพสต์')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

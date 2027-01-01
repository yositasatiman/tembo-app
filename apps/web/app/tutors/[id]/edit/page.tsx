'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Save, Trash2 } from 'lucide-react';
import type { TutorPostDetail } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ErrorSummary } from '@/components/form';
import { EmptyState, ErrorText, Spinner } from '@/components/ui';
import { PostReviewBanner } from '@/components/tutor/ui';
import { DepositNote, tutorBody, TutorFields, tutorFormOf, tutorIssues, type TutorField, type TutorForm } from '@/components/tutor/form';
import { useT } from '@/lib/i18n';

export default function EditTutorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><EditTutor id={id} /></AppShell>;
}

function EditTutor({ id }: { id: string }) {
  const { t } = useT();
  const router = useRouter();
  const [p, setP] = useState<TutorPostDetail | null | undefined>(undefined);
  const [f, setF] = useState<TutorForm | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api<TutorPostDetail>(`/tutors/${id}`).then((r) => { setP(r); setF(tutorFormOf(r)); }).catch(() => setP(null)); }, [id]);
  if (p === undefined) return <Spinner />;
  if (!p || !f || !p.isMine) return <EmptyState icon={<ArrowLeft />} title={t('You can’t edit this post', 'แก้ไขโพสต์นี้ไม่ได้')} action={<Link href="/tutors" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back', 'กลับ')}</Link>} />;

  const set = <K extends keyof TutorForm>(k: K, v: TutorForm[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const issues = tutorIssues(f, t);
  const errOf = (k: TutorField) => (tried ? issues.find((i) => i.field === k)?.message : undefined);
  async function save() {
    setTried(true);
    if (issues.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setBusy(true); setError('');
    try { const r = await api<TutorPostDetail>(`/tutors/${id}`, { method: 'PATCH', body: JSON.stringify(tutorBody(f!)) }); router.replace(r.status === 'PENDING' && p!.status !== 'PENDING' ? `/tutors/${id}?submitted=1` : `/tutors/${id}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(t('Delete this post? Booked lessons stay as they are.', 'ลบโพสต์นี้? คาบที่จองไว้แล้วยังอยู่ตามเดิม'))) return;
    try { await api(`/tutors/${id}`, { method: 'DELETE' }); router.replace('/tutors?filter=myclasses'); } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-[10px]">
      <Link href={`/tutors/${id}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</Link>
      <h1 className="text-[26px] font-extrabold tracking-tight">{t('Edit tutor post', 'แก้ไขโพสต์ติวเตอร์')}</h1>
      <PostReviewBanner p={p} />
      {p.status === 'APPROVED' && <p className="rounded-[14px] bg-lavender-soft p-3 text-xs text-indigo">{t('Changing the post details sends it for review again. It stays hidden until an admin approves it.', 'การแก้ไขรายละเอียดโพสต์จะส่งตรวจสอบใหม่ และโพสต์จะถูกซ่อนจนกว่าแอดมินอนุมัติ')}</p>}
      {tried && issues.length > 0 && <ErrorSummary title={t('Please check these fields', 'กรุณาตรวจสอบช่องเหล่านี้')} items={issues.map((i) => i.message)} />}
      <TutorFields f={f} set={set} errOf={errOf} />
      <DepositNote />
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2.5 pt-1">
        <button type="button" onClick={remove} className="flex h-[50px] items-center justify-center gap-1.5 rounded-[14px] border border-destructive/40 bg-card px-4 text-[15px] font-bold text-destructive hover:bg-destructive/10"><Trash2 className="size-4" />{t('Delete', 'ลบ')}</button>
        <button type="button" onClick={save} disabled={busy} className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white hover:bg-primary/90 disabled:opacity-60"><Save className="size-[17px]" />{busy ? t('Submitting…', 'กำลังส่ง…') : p.status === 'REJECTED' ? t('Resubmit for review', 'ส่งตรวจสอบอีกครั้ง') : t('Save & submit for review', 'บันทึกและส่งตรวจสอบ')}</button>
      </div>
    </div>
  );
}

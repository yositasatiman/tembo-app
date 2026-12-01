'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Save } from 'lucide-react';
import type { EventDetail } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { ErrorSummary } from '@/components/form';
import { EmptyState, ErrorText, Spinner, Toast } from '@/components/ui';
import { eventFormOf, EventFields, eventIssues, issueSummary, joinDT, LockedReward, updateBody, type EventField, type EventForm } from '@/components/event/form';
import { useT } from '@/lib/i18n';

export default function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><EditEvent id={id} /></AppShell>;
}

/** แก้ไขกิจกรรมหลังโพสต์ — ส่งเฉพาะช่องที่เปลี่ยน; รางวัลแก้ไม่ได้; ถ้าเปลี่ยนเวลา/สถานที่ ระบบแจ้งผู้ลงทะเบียน */
function EditEvent({ id }: { id: string }) {
  const router = useRouter();
  const { me } = useMe();
  const { t } = useT();
  const [e, setE] = useState<EventDetail | null | undefined>(undefined);
  const [orig, setOrig] = useState<EventForm | null>(null);
  const [f, setF] = useState<EventForm | null>(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    api<EventDetail>(`/events/${id}`).then((r) => { setE(r); const x = eventFormOf(r); setOrig(x); setF(x); }).catch(() => setE(null));
  }, [id]);

  if (e === undefined) return <Spinner />;
  const editable = e && e.isOrganizer && (e.status === 'PENDING_REVIEW' || e.status === 'PUBLISHED') && new Date(e.startsAt) > new Date();
  if (!e || !f || !orig || !editable) {
    return <EmptyState icon={<ArrowLeft />} title={t('This event can’t be edited', 'แก้ไขกิจกรรมนี้ไม่ได้')}
      text={t('Only the organizer can edit, before the event starts.', 'แก้ไขได้เฉพาะผู้จัด และก่อนกิจกรรมเริ่ม')}
      action={<Link href={`/events/${id}`} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back to event', 'กลับไปหน้ากิจกรรม')}</Link>} />;
  }

  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const startChanged = joinDT(f.startDay, f.startTime)?.getTime() !== joinDT(orig.startDay, orig.startTime)?.getTime();
  const issues = eventIssues(f, t, { mode: 'edit', balance: me.balance, registeredCount: e.registeredCount, rewardSlots: e.rewardSlots, startChanged });
  const errOf = (k: EventField) => (tried ? issues.find((i) => i.field === k)?.message : undefined);
  const changes = updateBody(f, orig);
  const nChanges = Object.keys(changes).length;
  const notifies = e.status === 'PUBLISHED' && e.registeredCount > 0 && ('startsAt' in changes || 'endsAt' in changes || 'location' in changes);

  async function save() {
    setTried(true);
    if (issues.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (!nChanges) { router.push(`/events/${id}`); return; }
    setBusy(true); setError('');
    try {
      await api<EventDetail>(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
      setToast(t('Changes saved', 'บันทึกการแก้ไขแล้ว'));
      router.replace(`/events/${id}`);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-[10px]">
      <Link href={`/events/${id}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</Link>
      <div className="leading-tight">
        <p className="text-[11px] font-bold tracking-wide text-primary">{t('EVENT', 'กิจกรรม')}</p>
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Edit Event', 'แก้ไขกิจกรรม')}</h1>
        {e.registeredCount > 0 && <p className="mt-1 text-xs text-muted-foreground">{t(`${e.registeredCount} people registered. Changing the time or place sends them a notification.`, `มีผู้ลงทะเบียน ${e.registeredCount} คน ถ้าเปลี่ยนเวลาหรือสถานที่ ระบบจะแจ้งเตือนทุกคน`)}</p>}
      </div>

      {tried && <ErrorSummary title={t('Please check these fields', 'กรุณาตรวจสอบช่องเหล่านี้')} items={issueSummary(issues, t)} />}

      <EventFields f={f} set={set} errOf={errOf} mode="edit" locked={<LockedReward e={e} />} />

      <ErrorText>{error}</ErrorText>
      {notifies && <p className="rounded-[14px] bg-coin-soft p-3 text-xs font-bold text-warning-foreground">{t('Registrants will be notified about the new time or place.', 'ผู้ลงทะเบียนจะได้รับแจ้งเตือนเรื่องเวลาหรือสถานที่ใหม่')}</p>}
      <div className="flex gap-2.5 pt-1">
        <Link href={`/events/${id}`} className="flex h-[50px] flex-1 items-center justify-center rounded-[14px] border border-[#ddd4f7] bg-card text-[15px] font-bold text-indigo hover:bg-lavender-soft">{t('Cancel', 'ยกเลิก')}</Link>
        <button type="button" onClick={save} disabled={busy}
          className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] border border-primary bg-primary text-[15px] font-bold text-white hover:bg-primary/90 disabled:opacity-50">
          <Save className="size-[17px]" />{busy ? t('Saving…', 'กำลังบันทึก…') : nChanges ? t(`Save ${nChanges} change${nChanges === 1 ? '' : 's'}`, `บันทึก (${nChanges} รายการ)`) : t('Save', 'บันทึก')}
        </button>
      </div>
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

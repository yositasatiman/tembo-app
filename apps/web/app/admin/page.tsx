'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { EVENT_CATEGORY_LABEL, type EventCategory, facultyLabel } from '@tembo/shared';
import { Button, Card, ErrorText, fmtDate, SectionHeader } from '@/components/ui';
import { useT, CoinWord } from '@/lib/i18n';
import { eventTimeShort } from '@/components/event/util';
import { AdminRewards } from './rewards';
import { GrantCoins } from './grant-coins';
import { AdminTopups } from './topups';
import { AdminNav, AdminSection } from './nav';
import { AdminReports } from './reports';
import { AdminDisputes } from './disputes';
import { OfficialPosters } from './official';
import { AdminAds, AdminSettings, AdminSupport } from './policy';

interface PendingEvent {
  id: string; title: string; description: string; hostName: string; category: EventCategory; location: string;
  startsAt: string; endsAt: string; capacity: number | null; registrationUrl: string | null; coverUrl: string | null;
  rewardPerCheckIn: number; rewardSlots: number; createdAt: string;
  organizer: { displayName: string | null; email: string; cmuEmail: string | null; faculty: string | null };
}

export default function AdminPage() {
  const { t } = useT();
  return (
    <AppShell wide>
      <div className="mx-auto max-w-[1120px] lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8">
        <AdminNav />
        <div className="min-w-0 space-y-10">
          <div>
            <h1 className="text-[22px] font-extrabold tracking-tight">{t('Admin', 'แอดมิน')}</h1>
            <p className="text-xs text-muted-foreground">{t('Review top-ups, events and support requests, and manage platform settings, ads and rewards', 'ตรวจคำขอเติมเหรียญ กิจกรรม และคำขอสนับสนุน รวมถึงตั้งค่าแพลตฟอร์ม โฆษณา และร้านรางวัล')}</p>
          </div>
          <AdminSection id="topups"><AdminTopups /></AdminSection>
          <AdminSection id="events"><AdminEvents /></AdminSection>
          <AdminSection id="support"><AdminSupport /></AdminSection>
          <AdminSection id="rewards"><AdminRewards /></AdminSection>
          <AdminSection id="disputes"><AdminDisputes /></AdminSection>
          <AdminSection id="reports"><AdminReports /></AdminSection>
          <AdminSection id="settings"><AdminSettings /></AdminSection>
          <AdminSection id="ads"><AdminAds /></AdminSection>
          <AdminSection id="official"><OfficialPosters /></AdminSection>
          <AdminSection id="grant"><GrantCoins /></AdminSection>
        </div>
      </div>
    </AppShell>
  );
}

function AdminEvents() {
  const { t, p, lang } = useT();
  const [rows, setRows] = useState<PendingEvent[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<PendingEvent[]>('/admin/events').then(setRows).catch((e) => {
    setError(e instanceof ApiError && e.status === 403 ? t('This page is for admins only', 'หน้านี้สำหรับแอดมินเท่านั้น') : (e as Error).message);
  }), []);
  useEffect(() => { load(); }, [load]);

  async function review(id: string, approve: boolean) {
    const note = approve ? undefined : window.prompt(t('Reason for rejecting (the organizer will see this)', 'เหตุผลที่ไม่อนุมัติ (ผู้จัดจะเห็น)')) ?? undefined;
    if (!approve && note === undefined) return;
    try { await post(`/admin/events/${id}/review`, { approve, note }); load(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="space-y-4">
      <SectionHeader title={t('Events awaiting review', 'กิจกรรมรอตรวจ')} subtitle={t('Approved events go live right away and the posting fee is charged. Rejected events get all their Coin back.', 'อนุมัติแล้วกิจกรรมจะขึ้นฟีดทันทีและค่าโพสต์ถูกหัก / ไม่อนุมัติ ระบบคืนเหรียญทั้งหมดให้ผู้จัด')} />
      <ErrorText>{error}</ErrorText>
      {rows?.length === 0 && <Card className="py-10 text-center text-sm text-muted-foreground">{t('No events waiting for review', 'ไม่มีกิจกรรมรอตรวจ')}</Card>}
      {rows?.map((r) => (
        <Card key={r.id} className="space-y-3 p-6">
          <Link href={`/events/${r.id}`} className="font-extrabold hover:text-primary">{r.title}</Link>
          <p className="text-xs text-muted-foreground">{p(EVENT_CATEGORY_LABEL[r.category])} · {t('by', 'โดย')} {r.hostName} · {eventTimeShort(r.startsAt, r.endsAt, lang)} · {r.location}</p>
          <p className="line-clamp-4 text-sm whitespace-pre-line">{r.description}</p>
          <p className="text-xs text-muted-foreground">
            {t('Posted by', 'ผู้โพสต์')}: {r.organizer.displayName} · {r.organizer.faculty ? p(facultyLabel(r.organizer.faculty)) : ''} · {r.organizer.cmuEmail ?? t(`${r.organizer.email} (CMU not verified)`, `${r.organizer.email} (ยังไม่ยืนยัน มช.)`)}<br />
            {r.capacity ? t(`${r.capacity} spots`, `รับ ${r.capacity} คน`) : t('Unlimited spots', 'ไม่จำกัดจำนวน')}
            {r.rewardPerCheckIn > 0 && t(` · reward ${r.rewardPerCheckIn} × ${r.rewardSlots} people`, ` · รางวัล ${r.rewardPerCheckIn} × ${r.rewardSlots} คน`)}
            {r.registrationUrl && <> · {t('Form', 'ฟอร์ม')}: <a href={r.registrationUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{r.registrationUrl}</a></>}
            {' '}· {t('submitted', 'ส่งเมื่อ')} {fmtDate(r.createdAt)}
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => review(r.id, true)}>{t('Approve', 'อนุมัติ')}</Button>
            <Button variant="outline" className="flex-1" onClick={() => review(r.id, false)}>{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}


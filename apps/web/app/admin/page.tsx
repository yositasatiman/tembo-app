'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { AdminActivityItem, AdminOverview } from '@tembo/shared';
import { api } from '@/lib/api';
import { fmtDate } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { BudgetPanel, RevenuePanel } from './panels';
import { PageHead, Panel, Stat, StatGrid, useAdminCounts } from './ui';

const OLD_HASH = ['topups', 'events', 'support', 'rewards', 'disputes', 'reports', 'settings', 'ads', 'official', 'grant'];

/** ภาพรวมแอดมิน: งานรอตรวจ 6 หมวด · งบสนับสนุน · รายได้แพลตฟอร์ม · กิจกรรมล่าสุด */
export default function AdminOverviewPage() {
  const { t, p } = useT();
  const router = useRouter();
  const { summary } = useAdminCounts();
  const [ov, setOv] = useState<AdminOverview | null>(null);
  const [activity, setActivity] = useState<AdminActivityItem[] | null>(null);

  // ลิงก์เก่าแบบ /admin#topups → หน้าใหม่
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (OLD_HASH.includes(h)) router.replace(`/admin/${h}`);
  }, [router]);
  useEffect(() => {
    api<AdminOverview>('/admin/policy/overview').then(setOv).catch(() => undefined);
    api<AdminActivityItem[]>('/admin/summary/activity').then(setActivity).catch(() => setActivity([]));
  }, []);

  const kind = (k: AdminActivityItem['kind']) => ({
    TOPUP: t('Coin top-up', 'คำขอเติมเหรียญ'), EVENT: t('Event', 'กิจกรรม'), SUPPORT: t('Support request', 'คำขอสนับสนุน'),
    REDEMPTION: t('Reward', 'ร้านรางวัล'), DISPUTE: t('Tutor dispute', 'ข้อพิพาทติวเตอร์'), REPORT: t('User report', 'รายงานผู้ใช้'),
  }[k]);

  return (
    <>
      <PageHead title={t('Admin overview', 'ภาพรวมแอดมิน')} subtitle={t('What’s waiting for review, and the platform budget', 'สรุปงานรอตรวจและงบประมาณของแพลตฟอร์ม')} />
      <StatGrid>
        <Stat label={t('Coin top-ups', 'คำขอเติมเหรียญ')} value={summary?.topups} hint={t('Slips to check', 'สลิปรอตรวจ')} href="/admin/topups" />
        <Stat label={t('Events to review', 'กิจกรรมรอตรวจ')} value={summary?.events} hint={t('Waiting for approval', 'กิจกรรมรออนุมัติ')} href="/admin/events" />
        <Stat label={t('Tutor posts to review', 'โพสต์ติวเตอร์รอตรวจ')} value={summary?.tutorPosts} hint={t('Waiting for approval', 'โพสต์รออนุมัติ')} href="/admin/tutor-posts" />
        <Stat label={t('Support requests', 'คำขอสนับสนุน')} value={summary?.support} hint={t('Waiting for a decision', 'คำขอรอพิจารณา')} href="/admin/support" />
        <Stat label={t('Rewards to hand over', 'รางวัลรอส่งมอบ')} value={summary?.redemptions} hint={t('Items to hand over', 'รายการรอส่งมอบ')} href="/admin/rewards" />
        <Stat label={t('Tutor disputes', 'ข้อพิพาทติวเตอร์')} value={summary?.disputes} hint={t('Waiting for a decision', 'รอตัดสิน')} href="/admin/disputes" />
        <Stat label={t('User reports', 'รายงานผู้ใช้')} value={summary?.reports} hint={t('Not yet handled', 'ยังไม่ได้จัดการ')} href="/admin/reports" />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <BudgetPanel ov={ov} />
        <RevenuePanel ov={ov} />
      </div>
      <Panel title={t('Recent activity', 'กิจกรรมล่าสุด')}>
        {!activity ? <p className="text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p>
          : !activity.length ? <p className="text-sm text-muted-foreground">{t('No decisions yet', 'ยังไม่มีรายการ')}</p> : (
            <ul className="divide-y divide-border/70">
              {activity.map((a) => (
                <li key={a.id}>
                  <Link href={a.link} className="flex items-center gap-3 py-2.5 text-[13px] hover:text-primary">
                    <span className="min-w-0 flex-1 truncate">{kind(a.kind)} · {a.title} · <b>{p(a.result)}</b></span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{fmtDate(a.at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Panel>
    </>
  );
}

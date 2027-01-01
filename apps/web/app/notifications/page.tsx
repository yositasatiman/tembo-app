'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlarmClock, Receipt, Ban, Bell, CalendarCheck, CalendarClock, CalendarX, CheckCheck, ClipboardCheck, Coins, Gift, PackageX, Plug, Ticket, Trophy, HandCoins, Hourglass, MessageCircle, MessageCircleHeart, ShieldCheck, ShieldX, UserPlus, GraduationCap, CalendarX2, Star, RotateCcw, UserRoundPlus, UsersRound } from 'lucide-react';
import type { NotificationItem, NotificationList, NotificationType } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { announceUnread, AppShell } from '@/components/shell';
import { Button, Chip, cx, EmptyState, fmtDay, Spinner } from '@/components/ui';
import { useT, type TFn } from '@/lib/i18n';

const ICON: Record<NotificationType, [React.ReactNode, string]> = {
  EVENT_APPROVED: [<CalendarCheck key="i" />, 'bg-success-soft text-success'],
  EVENT_REJECTED: [<CalendarX key="i" />, 'bg-destructive-soft text-destructive'],
  EVENT_CANCELLED: [<Ban key="i" />, 'bg-destructive-soft text-destructive'],
  WAITLIST_PROMOTED: [<Hourglass key="i" />, 'bg-success-soft text-success'],
  REGISTRATION_APPROVED: [<CalendarCheck key="i" />, 'bg-success-soft text-success'],
  REGISTRATION_REJECTED: [<CalendarX key="i" />, 'bg-destructive-soft text-destructive'],
  REGISTRATION_WAITLISTED: [<Hourglass key="i" />, 'bg-coin-soft text-warning-foreground'],
  REGISTRATION_PENDING: [<UserPlus key="i" />, 'bg-coin-soft text-warning-foreground'],
  SUBSIDY_APPROVED: [<ShieldCheck key="i" />, 'bg-coin-soft text-warning'],
  SUBSIDY_REJECTED: [<ShieldX key="i" />, 'bg-lavender-soft text-primary'],
  SURVEY_SPONSORED: [<HandCoins key="i" />, 'bg-coin-soft text-warning'],
  SURVEY_CLOSED: [<ClipboardCheck key="i" />, 'bg-lavender-soft text-primary'],
  REWARD_FULFILLED: [<Gift key="i" />, 'bg-success-soft text-success'],
  REWARD_CANCELLED: [<PackageX key="i" />, 'bg-destructive-soft text-destructive'],
  SURVEY_REWARDED: [<Coins key="i" />, 'bg-coin-soft text-warning'],
  SURVEY_PRIZE_WON: [<Trophy key="i" />, 'bg-coin-soft text-warning'],
  SURVEY_CONNECTED: [<Plug key="i" />, 'bg-success-soft text-success'],
  EVENT_REGISTERED: [<Ticket key="i" />, 'bg-success-soft text-success'],
  EVENT_REMINDER: [<AlarmClock key="i" />, 'bg-coin-soft text-warning-foreground'],
  EVENT_UPDATED: [<CalendarClock key="i" />, 'bg-lavender-soft text-primary'],
  QUEST_COMPLETED: [<Trophy key="i" />, 'bg-coin-soft text-warning-foreground'],
  CHAT_REQUEST: [<UserPlus key="i" />, 'bg-lavender-soft text-primary'],
  CHAT_ACCEPTED: [<MessageCircleHeart key="i" />, 'bg-success-soft text-success'],
  CHAT_MESSAGE: [<MessageCircle key="i" />, 'bg-lavender-soft text-primary'],
  TUTOR_BOOKED: [<GraduationCap key="i" />, 'bg-success-soft text-success'],
  TUTOR_CANCELLED: [<CalendarX2 key="i" />, 'bg-destructive/10 text-destructive'],
  TUTOR_REMINDER: [<AlarmClock key="i" />, 'bg-coin-soft text-warning-foreground'],
  TUTOR_ENDED: [<CheckCheck key="i" />, 'bg-lavender-soft text-primary'],
  TUTOR_SETTLED: [<RotateCcw key="i" />, 'bg-success-soft text-success'],
  TUTOR_REVIEWED: [<Star key="i" />, 'bg-coin-soft text-warning-foreground'],
  TUTOR_POST_APPROVED: [<CheckCheck key="i" />, 'bg-success-soft text-success'],
  TUTOR_POST_REJECTED: [<CalendarX2 key="i" />, 'bg-destructive/10 text-destructive'],
  TUTOR_PAYMENT: [<Coins key="i" />, 'bg-coin-soft text-warning-foreground'],
  FRIEND_REQUEST: [<UserRoundPlus key="i" />, 'bg-lavender-soft text-primary'],
  FRIEND_ACCEPTED: [<UsersRound key="i" />, 'bg-success-soft text-success'],
  TOPUP_REQUESTED: [<Receipt key="i" />, 'bg-lavender-soft text-primary'],
  TOPUP_APPROVED: [<Coins key="i" />, 'bg-success-soft text-success'],
  TOPUP_REJECTED: [<Receipt key="i" />, 'bg-destructive-soft text-destructive'],
};

function ago(iso: string, t: TFn) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t('Just now', 'เมื่อสักครู่');
  if (s < 3600) return t(`${Math.floor(s / 60)} min`, `${Math.floor(s / 60)} นาที`);
  if (s < 86400) return t(`${Math.floor(s / 3600)} hr`, `${Math.floor(s / 3600)} ชม.`);
  if (s < 7 * 86400) return t(`${Math.floor(s / 86400)} d`, `${Math.floor(s / 86400)} วัน`);
  return fmtDay(iso);
}

export default function NotificationsPage() {
  return <AppShell><Notifications /></AppShell>;
}

/** Figma: NOTIFICATIONS / Center */
function Notifications() {
  const router = useRouter();
  const { t } = useT();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [data, setData] = useState<NotificationList | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(() => api<NotificationList>(`/notifications${unreadOnly ? '?unread=1' : ''}`).then((d) => { setData(d); announceUnread(d.unread); }), [unreadOnly]);
  useEffect(() => { setData(null); load().catch(() => setData({ items: [], unread: 0, nextBefore: null })); }, [load]);

  async function more() {
    if (!data?.nextBefore) return;
    setLoadingMore(true);
    try {
      const d = await api<NotificationList>(`/notifications?before=${encodeURIComponent(data.nextBefore)}${unreadOnly ? '&unread=1' : ''}`);
      setData({ ...d, items: [...data.items, ...d.items] });
    } finally { setLoadingMore(false); }
  }

  async function readAll() {
    const r = await post<{ unread: number }>('/notifications/read-all');
    announceUnread(r.unread);
    setData((d) => d && { ...d, unread: 0, items: unreadOnly ? [] : d.items.map((i) => ({ ...i, read: true })) });
  }

  async function open(n: NotificationItem) {
    if (!n.read) {
      const r = await post<{ unread: number }>(`/notifications/${n.id}/read`).catch(() => null);
      if (r) announceUnread(r.unread);
    }
    if (n.link) router.push(n.link);
    else setData((d) => d && { ...d, items: d.items.map((i) => (i.id === n.id ? { ...i, read: true } : i)) });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold tracking-tight">{t('Notifications', 'แจ้งเตือน')}</h1>
          <p className="text-xs text-muted-foreground">{data ? (data.unread ? t(`${data.unread} unread`, `ยังไม่อ่าน ${data.unread} รายการ`) : t('All caught up', 'อ่านครบแล้ว')) : ' '}</p>
        </div>
        {!!data?.unread && <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs font-bold text-primary"><CheckCheck className="size-4" />{t('Mark all as read', 'อ่านทั้งหมด')}</button>}
      </div>
      <div role="tablist" className="flex gap-2">
        <Chip active={!unreadOnly} onClick={() => setUnreadOnly(false)}>{t('All', 'ทั้งหมด')}</Chip>
        <Chip active={unreadOnly} onClick={() => setUnreadOnly(true)}>{t('Unread', 'ยังไม่อ่าน')}</Chip>
      </div>
      {!data ? <Spinner /> : data.items.length === 0 ? (
        <EmptyState icon={<Bell />} title={unreadOnly ? t('No unread notifications', 'ไม่มีแจ้งเตือนที่ยังไม่อ่าน') : t('No notifications yet', 'ยังไม่มีแจ้งเตือน')} text={t('You will be notified here when your event is approved, you get a spot from the waitlist, or your survey closes.', 'เมื่อกิจกรรมของคุณผ่านการตรวจ ได้ที่นั่งจากคิวรอ หรือแบบสอบถามปิดรับ จะแจ้งที่นี่')} />
      ) : (
        <ul className="overflow-hidden rounded-2xl bg-card shadow-card">
          {data.items.map((n) => {
            const [icon, cls] = ICON[n.type];
            return (
              <li key={n.id} className="border-b border-border last:border-0">
                <button type="button" onClick={() => open(n)} className={cx('flex w-full items-start gap-3 px-3.5 py-3 text-left hover:bg-lavender-soft/60', !n.read && 'bg-lavender-soft/40')}>
                  <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4', cls)}>{icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-extrabold">{n.title}{!n.read && <span className="size-2 rounded-full bg-primary" aria-label={t('Unread', 'ยังไม่อ่าน')} />}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{n.body}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{ago(n.createdAt, t)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {data?.nextBefore && <Button variant="outline" className="w-full" disabled={loadingMore} onClick={more}>{loadingMore ? t('Loading…', 'กำลังโหลด…') : t('Load more', 'ดูเพิ่ม')}</Button>}
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Bookmark, CalendarDays, Coins, MapPin, Pencil, Share2, Sparkles, Users } from 'lucide-react';
import { api, post } from '@/lib/api';
import { tagLabel, type EventSummary } from '@tembo/shared';
import { useT, CoinWord } from '@/lib/i18n';
import { cx } from '../ui';
import { EventCover } from './cover';
import { eventState, eventTimeShort, shareLink } from './util';

/** การ์ด Event ตาม Figma "EVENT / Browse" */
export function EventCard({ e, onHide, onToast, reason, preview }: { e: EventSummary; onHide?: (id: string) => void; onToast?: (msg: string) => void; reason?: string; /** ตัวอย่างก่อนโพสต์: ปุ่มกดไม่ได้ */ preview?: boolean }) {
  const { t, p, lang } = useT();
  const [saved, setSaved] = useState(e.saved);
  async function toggleSave() {
    const next = !saved;
    setSaved(next);
    try {
      if (next) await post(`/events/${e.id}/save`); else await api(`/events/${e.id}/save`, { method: 'DELETE' });
      onToast?.(next ? t('Saved to Interested', 'บันทึกไว้ในที่สนใจแล้ว') : t('Removed from Interested', 'เอาออกจากที่สนใจแล้ว'));
    } catch (err) { setSaved(!next); onToast?.((err as Error).message); }
  }
  const state = eventState(e);
  const href = `/events/${e.id}`;
  const cap = e.capacity ? ` / ${e.capacity.toLocaleString()}` : '';
  const going = e.capacity !== null && e.isFull ? t('Full', 'เต็มแล้ว') : t(`${e.registeredCount.toLocaleString()}${cap} going`, `${e.registeredCount.toLocaleString()} คนเข้าร่วม${cap}`);
  const action = {
    open: t('Join', 'เข้าร่วม'), full: t('Join waitlist', 'เข้าคิวรอ'), registered: t('Registered', 'ลงทะเบียนแล้ว'), waitlisted: t('On waitlist', 'อยู่ในคิวรอ'),
    pending: t('In review', 'รอแอดมินตรวจ'), rejected: t('Not approved', 'ไม่ผ่านการตรวจ'), cancelled: t('Cancelled', 'ยกเลิกแล้ว'), ended: t('Ended', 'จบแล้ว'),
    closed: t('Registration closed', 'ปิดรับสมัครแล้ว'),
    applied: t('Awaiting approval', 'รอผู้จัดอนุมัติ'), declined: t('Not approved', 'ไม่ได้รับอนุมัติ'),
    form: t('Register via form', 'ลงทะเบียนผ่านฟอร์ม'), upcoming: t('Opens soon', 'ยังไม่เปิดรับสมัคร'),
  }[state];
  const Wrap = (x: { className?: string; children: React.ReactNode; label?: string }) => <MaybeLink {...x} href={preview ? null : href} />;
  // เจ้าของกิจกรรม (ตรวจจาก organizerId ฝั่งเซิร์ฟเวอร์): แก้ไข/จัดการ แทนปุ่มเข้าร่วม
  const editable = e.isOrganizer && (e.status === 'PENDING_REVIEW' || e.status === 'PUBLISHED') && new Date(e.startsAt) > new Date();
  const ownerLink = !e.isOrganizer ? null : editable ? { href: `/events/${e.id}/edit`, label: t('Edit event', 'แก้ไขกิจกรรม') }
    : e.status === 'PUBLISHED' || e.status === 'ENDED' ? { href: `/events/${e.id}/manage`, label: t('Manage event', 'จัดการกิจกรรม') } : null;
  const primary = !e.isOrganizer && (state === 'open' || state === 'full' || state === 'form');
  return (
    <article className={cx('overflow-hidden rounded-2xl bg-card shadow-card', preview && 'pointer-events-none select-none')}>
      <Wrap label={e.title} className="block"><EventCover e={e} className="h-[82px]" /></Wrap>
      <div className="space-y-1.5 px-3 pt-2.5 pb-3">
        <p className="flex items-center gap-2 text-[11px] font-extrabold tracking-wide text-primary">
          {t('EVENT', 'กิจกรรม')}{reason && <span className="flex items-center gap-1 font-bold text-success"><Sparkles className="size-3.5" />{reason}</span>}
        </p>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm leading-tight font-extrabold"><Wrap className="hover:text-primary">{e.title}</Wrap></h3>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{t('by', 'โดย')} {e.hostName}</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button type="button" aria-label={saved ? t('Remove from Interested', 'เลิกสนใจ') : t('Interested', 'สนใจ')} aria-pressed={saved} onClick={toggleSave}
              className="flex size-[30px] items-center justify-center rounded-[10px] bg-lavender-soft text-primary hover:bg-lavender">
              <Bookmark className={cx('size-[15px]', saved && 'fill-primary')} />
            </button>
            <button type="button" aria-label={t('Share', 'แชร์')} onClick={async () => { const m = await shareLink(e.title, href, t); if (m) onToast?.(m); }}
              className="flex size-[30px] items-center justify-center rounded-[10px] bg-lavender-soft text-primary hover:bg-lavender">
              <Share2 className="size-[15px]" />
            </button>
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] font-bold"><CalendarDays className="size-3.5 text-primary" />{eventTimeShort(e.startsAt, e.endsAt, lang)}</p>
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><MapPin className="size-3.5 shrink-0 text-primary" /><span className="truncate">{e.location}</span></p>
        {(e.tags.length > 0 || e.rewardPerCheckIn > 0) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {e.rewardPerCheckIn > 0 && e.rewardsLeft > 0 && (
              <span className="flex items-center gap-1 rounded-full bg-coin-soft px-2 py-1 text-[11px] font-bold text-indigo"><Coins className="size-3" />{e.rewardMode === 'RANDOM' ? t(`Lucky draw +${e.rewardPerCheckIn}`, `ลุ้น +${e.rewardPerCheckIn}`) : `+${e.rewardPerCheckIn}`} <CoinWord /></span>
            )}
            {e.tags.slice(0, 3).map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2 py-1 text-[11px] font-bold text-primary">{p(tagLabel(x))}</span>)}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"><Users className="size-3.5" />{going}</span>
          <div className="flex items-center gap-1.5">
            {onHide && !e.isOrganizer && (state === 'open' || state === 'full') && (
              <button type="button" onClick={() => onHide(e.id)} className="h-8 px-2 text-[11px] font-bold text-muted-foreground hover:text-indigo">{t('Not interested', 'ไม่สนใจ')}</button>
            )}
            {ownerLink ? (
              preview ? <span className="flex h-[34px] items-center rounded-[10px] bg-indigo px-4 text-xs font-bold text-white">{ownerLink.label}</span>
                : <Link href={ownerLink.href} className="flex h-[34px] items-center gap-1.5 rounded-[10px] bg-indigo px-4 text-xs font-bold text-white hover:bg-indigo/90"><Pencil className="size-3.5" />{ownerLink.label}</Link>
            ) : <Wrap className={cx('flex h-[34px] items-center rounded-[10px] px-4 text-xs font-bold',
              primary ? 'bg-primary text-white hover:bg-primary/90'
                : state === 'registered' ? 'bg-success-soft text-success'
                  : 'bg-lavender-soft text-primary')}>
              {action}
            </Wrap>}
          </div>
        </div>
      </div>
    </article>
  );
}

/** ลิงก์ หรือแค่กล่องธรรมดาตอนแสดงตัวอย่าง */
function MaybeLink({ href, className, children, label }: { href: string | null; className?: string; children: React.ReactNode; label?: string }) {
  return href ? <Link href={href} aria-label={label} className={className}>{children}</Link> : <span className={className}>{children}</span>;
}

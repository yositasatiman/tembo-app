'use client';
import Link from 'next/link';
import { CalendarDays, ClipboardList, GraduationCap } from 'lucide-react';
import { facultyLabel, type ChatUser, type SharedCard } from '@tembo/shared';
import { cx, yearLabel } from '@/components/ui';
import { useT, type TFn } from '@/lib/i18n';

export const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const s = parts.length >= 2 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
  return s.toUpperCase();
};

export function ChatAvatar({ user, size = 'md' }: { user: Pick<ChatUser, 'name' | 'online'>; size?: 'sm' | 'md' | 'lg' }) {
  const { t } = useT();
  const box = size === 'lg' ? 'size-20 text-xl' : size === 'sm' ? 'size-9 text-[11px]' : 'size-11 text-xs';
  return (
    <span className={cx('relative flex shrink-0 items-center justify-center rounded-full bg-lavender font-extrabold text-primary', box)}>
      {initialsOf(user.name)}
      {user.online && <span aria-label={t('Online', 'ออนไลน์')} className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-card bg-success" />}
    </span>
  );
}

/** "ออนไลน์" หรือ คณะ · ปี */
export function userLine(u: ChatUser, t: TFn, p: (s: string) => string, lang: 'en' | 'th') {
  if (u.online) return t('Online', 'ออนไลน์');
  return [u.faculty ? p(facultyLabel(u.faculty)) : '', u.studyYear ? yearLabel(u.studyYear, lang) : ''].filter(Boolean).join(' · ');
}

/** เวลาแบบสั้นในรายการแชท: เมื่อกี้ / 5 นาที / 3 ชม. / อ. / 12/11 */
export function shortTime(iso: string, t: TFn) {
  const d = new Date(iso); const diff = Date.now() - d.getTime();
  if (diff < 60_000) return t('now', 'เมื่อกี้');
  if (diff < 3_600_000) return t(`${Math.floor(diff / 60_000)} min`, `${Math.floor(diff / 60_000)} นาที`);
  if (diff < 86_400_000 && d.getDate() === new Date().getDate()) return t(`${Math.floor(diff / 3_600_000)}h`, `${Math.floor(diff / 3_600_000)} ชม.`);
  if (diff < 6 * 86_400_000) return d.toLocaleDateString(t('en-GB', 'th-TH'), { weekday: 'short' });
  return d.toLocaleDateString(t('en-GB', 'th-TH'), { day: 'numeric', month: 'short' });
}
export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** การ์ดกิจกรรมที่แชร์ในแชท (Figma: CHAT / Shared Survey, Shared Event) */
export function SharedActivityCard({ card, mine }: { card: SharedCard; mine: boolean }) {
  const { t } = useT();
  const survey = card.type === 'SURVEY';
  const tutor = card.type === 'TUTOR';
  return (
    <div className={cx('w-[260px] max-w-full overflow-hidden rounded-2xl bg-card shadow-card', mine && 'ml-auto')}>
      <div className="flex items-center gap-2.5 bg-lavender px-3 py-2.5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-card text-primary">{survey ? <ClipboardList className="size-4" /> : tutor ? <GraduationCap className="size-4" /> : <CalendarDays className="size-4" />}</span>
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold tracking-wide text-primary uppercase">{survey ? t('Survey', 'แบบสอบถาม') : tutor ? t('Tutor', 'ติวเตอร์') : t('Event', 'กิจกรรม')}</p>
          {card.meta && <p className="truncate text-[11px] font-bold text-indigo">{card.meta}</p>}
        </div>
      </div>
      <div className="space-y-2 p-3 text-left">
        <p className="line-clamp-2 text-sm leading-snug font-extrabold">{card.title}</p>
        {card.available
          ? <Link href={survey ? `/surveys/${card.id}` : tutor ? `/tutors/${card.id}` : `/events/${card.id}`} className="flex h-9 items-center justify-center rounded-xl bg-primary text-xs font-bold text-white">{survey ? t('View Survey', 'ดูแบบสอบถาม') : tutor ? t('View Tutor', 'ดูติวเตอร์') : t('View Event', 'ดูกิจกรรม')}</Link>
          : <p className="rounded-xl bg-muted py-2 text-center text-xs font-bold text-muted-foreground">{t('No longer open', 'ปิดรับแล้ว')}</p>}
      </div>
    </div>
  );
}

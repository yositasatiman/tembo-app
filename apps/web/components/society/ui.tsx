'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BadgeCheck, Check, Clock3, MessageCircle, Sparkles, UserPlus, UserRoundCheck } from 'lucide-react';
import { facultyLabel, interestLabel, type SocietyPerson } from '@tembo/shared';
import { post } from '@/lib/api';
import { cx, yearLabel } from '@/components/ui';
import { ChatAvatar } from '@/components/chat/ui';
import { useT, type TFn } from '@/lib/i18n';

export function personLine(u: Pick<SocietyPerson, 'faculty' | 'major' | 'studyYear'>, t: TFn, p: (s: string) => string, lang: 'en' | 'th') {
  return [u.faculty ? p(facultyLabel(u.faculty)) : '', u.major ?? '', u.studyYear ? yearLabel(u.studyYear, lang) : ''].filter(Boolean).join(' · ');
}

/** ปุ่มสถานะเพื่อน: เพิ่มเพื่อน / ส่งแล้ว / ตอบรับ / ส่งข้อความ */
export function FriendButton({ u, onChange, onError, size = 'md' }: { u: SocietyPerson; onChange: (p: SocietyPerson) => void; onError?: (m: string) => void; size?: 'sm' | 'md' }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const cls = cx('flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-bold disabled:opacity-60', size === 'sm' ? 'h-9 px-3 text-xs' : 'h-10 px-4 text-sm');
  async function add() {
    setBusy(true);
    try { onChange(await post<SocietyPerson>('/society/requests', { userId: u.id })); }
    catch (e) { onError?.((e as Error).message); } finally { setBusy(false); }
  }
  if (u.relation === 'FRIENDS') return <Link href={`/chat/u/${u.id}`} className={cx(cls, 'bg-primary text-white')}><MessageCircle className="size-4" />{t('Message', 'ส่งข้อความ')}</Link>;
  if (u.relation === 'OUTGOING') return <span className={cx(cls, 'bg-lavender-soft text-primary')}><Clock3 className="size-4" />{t('Requested', 'ส่งคำขอแล้ว')}</span>;
  if (u.relation === 'INCOMING') return <Link href={`/society/u/${u.id}`} className={cx(cls, 'bg-success-soft text-success')}><UserRoundCheck className="size-4" />{t('Respond', 'ตอบรับ')}</Link>;
  return <button type="button" disabled={busy} onClick={add} className={cx(cls, 'bg-primary text-white hover:bg-primary/90')}><UserPlus className="size-4" />{t('Add Friend', 'เพิ่มเพื่อน')}</button>;
}

/** Figma: SOCIETY / Browse — การ์ดคน */
export function PersonCard({ u, onChange, onError }: { u: SocietyPerson; onChange: (p: SocietyPerson) => void; onError?: (m: string) => void }) {
  const { t, p, lang } = useT();
  return (
    <article className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <Link href={`/society/u/${u.id}`}><ChatAvatar user={u} /></Link>
        <div className="min-w-0 flex-1">
          <Link href={`/society/u/${u.id}`} className="flex items-center gap-1 text-[15px] font-extrabold hover:text-primary">{u.name}{u.verified && <BadgeCheck className="size-4 shrink-0 text-success" />}</Link>
          <p className="line-clamp-2 text-[11px] text-muted-foreground">{personLine(u, t, p, lang)}</p>
          {u.verified && <p className="flex items-center gap-1 text-[11px] font-bold text-success"><Check className="size-3" />{t('Student verified', 'ยืนยันนักศึกษาแล้ว')}</p>}
        </div>
        <FriendButton u={u} onChange={onChange} onError={onError} size="sm" />
      </div>
      {u.interests.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-extrabold tracking-wide text-muted-foreground uppercase">{t('Interests', 'ความสนใจ')}</span>
          {u.interests.slice(0, 5).map((x) => <span key={x} className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-bold', u.sharedInterests.includes(x) ? 'bg-lavender text-primary' : 'bg-muted text-muted-foreground')}>{p(interestLabel(x))}</span>)}
        </div>
      )}
      {u.skills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-extrabold tracking-wide text-muted-foreground uppercase">{t('Skills', 'ทักษะ')}</span>
          {u.skills.slice(0, 5).map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-indigo">{x}</span>)}
        </div>
      )}
      {(u.sharedInterests.length > 0 || u.mutualFriends > 0) && (
        <p className="flex items-center gap-1 text-[11px] font-bold text-primary"><Sparkles className="size-3.5" />
          {[u.sharedInterests.length ? t(`${u.sharedInterests.length} mutual interest${u.sharedInterests.length > 1 ? 's' : ''}`, `ความสนใจตรงกัน ${u.sharedInterests.length}`) : '', u.mutualFriends ? t(`${u.mutualFriends} mutual friend${u.mutualFriends > 1 ? 's' : ''}`, `เพื่อนร่วมกัน ${u.mutualFriends}`) : ''].filter(Boolean).join(' · ')}
        </p>
      )}
    </article>
  );
}

'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, MessageCircle, Search, UserPlus, UsersRound, X } from 'lucide-react';
import type { FriendsResponse } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ChatAvatar, shortTime } from '@/components/chat/ui';
import { personLine } from '@/components/society/ui';
import { cx, EmptyState, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function FriendsPage() {
  return <AppShell><Suspense fallback={<Spinner />}><Friends /></Suspense></AppShell>;
}

/** Figma: SOCIETY / Friends */
function Friends() {
  const { t, p, lang } = useT();
  const router = useRouter();
  const tab = useSearchParams().get('tab') === 'requests' ? 'requests' : 'friends';
  const [d, setD] = useState<FriendsResponse | null>(null);
  const [toast, setToast] = useState('');
  const load = () => api<FriendsResponse>('/society/friends').then(setD).catch(() => setD({ friends: [], incoming: [], outgoing: [] }));
  useEffect(() => { load(); }, []);
  async function act(path: string, method = 'POST', msg = '') {
    try { await (method === 'POST' ? post(path) : api(path, { method })); if (msg) setToast(msg); load(); } catch (e) { setToast((e as Error).message); }
  }
  if (!d) return <Spinner />;
  const online = d.friends.filter((f) => f.online).length;
  return (
    <div className="space-y-3">
      <Link href="/society" className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Find people', 'หาเพื่อน')}</Link>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold tracking-tight">{t('Friends', 'เพื่อน')}</h1>
          <p className="text-xs text-muted-foreground">{t(`${d.friends.length} connections · ${online} online now`, `เพื่อน ${d.friends.length} คน · ออนไลน์ ${online} คน`)}</p>
        </div>
        <Link href="/society" aria-label={t('Find people', 'หาเพื่อน')} className="flex size-10 items-center justify-center rounded-full bg-card text-primary shadow-card"><Search className="size-4" /></Link>
      </div>
      <div role="tablist" className="flex gap-1 rounded-full bg-card p-1 shadow-card">
        {(['friends', 'requests'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => router.replace(k === 'friends' ? '/society/friends' : '/society/friends?tab=requests', { scroll: false })}
            className={cx('flex-1 rounded-full py-2 text-sm font-bold', tab === k ? 'bg-indigo text-white' : 'text-muted-foreground')}>
            {k === 'friends' ? t('Friends', 'เพื่อน') : t(`Requests · ${d.incoming.length}`, `คำขอ · ${d.incoming.length}`)}
          </button>
        ))}
      </div>
      {tab === 'friends' ? (
        !d.friends.length
          ? <EmptyState icon={<UsersRound />} title={t('No friends yet', 'ยังไม่มีเพื่อน')} text={t('Find people with the same interests.', 'หาเพื่อนที่สนใจเรื่องเดียวกัน')} action={<Link href="/society" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Find people', 'หาเพื่อน')}</Link>} />
          : <ul className="space-y-2">{d.friends.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
              <Link href={`/society/u/${f.id}`}><ChatAvatar user={f} /></Link>
              <Link href={`/society/u/${f.id}`} className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{f.name}</p><p className="truncate text-[11px] text-muted-foreground">{personLine(f, t, p, lang)}</p></Link>
              <Link href={`/chat/u/${f.id}`} className="flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white"><MessageCircle className="size-3.5" />{t('Message', 'ข้อความ')}</Link>
            </li>
          ))}</ul>
      ) : (
        <>
          {!d.incoming.length && !d.outgoing.length && <EmptyState icon={<UserPlus />} title={t('No requests', 'ไม่มีคำขอ')} text={t('Friend requests you send or receive show up here.', 'คำขอเป็นเพื่อนที่ส่งหรือได้รับจะแสดงที่นี่')} />}
          {d.incoming.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-extrabold text-muted-foreground">{t('Received', 'ได้รับ')}</h2>
              {d.incoming.map((f) => (
                <div key={f.id} className="space-y-2 rounded-2xl bg-card p-3 shadow-card">
                  <Link href={`/society/u/${f.id}`} className="flex items-center gap-3">
                    <ChatAvatar user={f} />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{f.name}</p><p className="truncate text-[11px] text-muted-foreground">{personLine(f, t, p, lang)}</p></div>
                    <span className="text-[11px] text-muted-foreground">{shortTime(f.at, t)}</span>
                  </Link>
                  {f.message && <p className="rounded-xl bg-lavender-soft px-3 py-2 text-xs">“{f.message}”</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => act(`/society/requests/${f.requestId}/decline`)} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl border border-border text-xs font-bold text-muted-foreground"><X className="size-3.5" />{t('Decline', 'ปฏิเสธ')}</button>
                    <button type="button" onClick={() => act(`/society/requests/${f.requestId}/accept`, 'POST', t(`You and ${f.name} are now friends`, `คุณกับ ${f.name} เป็นเพื่อนกันแล้ว`))} className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-primary text-xs font-bold text-white"><Check className="size-3.5" />{t('Accept', 'รับ')}</button>
                  </div>
                </div>
              ))}
            </section>
          )}
          {d.outgoing.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-extrabold text-muted-foreground">{t('Sent', 'ส่งแล้ว')}</h2>
              {d.outgoing.map((f) => (
                <div key={f.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
                  <Link href={`/society/u/${f.id}`}><ChatAvatar user={f} /></Link>
                  <Link href={`/society/u/${f.id}`} className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{f.name}</p><p className="text-[11px] text-muted-foreground">{t('Waiting for response', 'รอการตอบรับ')}</p></Link>
                  <button type="button" onClick={() => act(`/society/requests/${f.requestId}`, 'DELETE')} className="text-xs font-bold text-muted-foreground hover:text-destructive">{t('Cancel', 'ยกเลิก')}</button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      <p className="flex items-center justify-between rounded-2xl bg-lavender-soft p-3 text-xs text-indigo">{t('Know someone on campus? Find more people in Society.', 'รู้จักใครในมหาวิทยาลัยไหม หาเพื่อนเพิ่มได้ใน Society')}<Link href="/society" className="font-bold text-primary">{t('Browse', 'ดูเพิ่ม')}</Link></p>
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

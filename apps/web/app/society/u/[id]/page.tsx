'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Ban, BadgeCheck, CalendarDays, Check, ClipboardList, Clock3, Ellipsis, Flag, GraduationCap, Lock, MessageCircle, Shield, Star, UserMinus, UserX, X,
} from 'lucide-react';
import { interestLabel, REPORT_REASON_LABEL, REPORT_REASONS, type ReportReason, type SocietyActivity, type SocietyProfile } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ChatAvatar, initialsOf, shortTime } from '@/components/chat/ui';
import { FriendButton, personLine } from '@/components/society/ui';
import { Button, cx, EmptyState, ErrorText, Modal, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function SocialProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Profile id={id} /></AppShell>;
}

const REASON_HINT: Record<ReportReason, [string, string]> = {
  SPAM: ['Repeated or unwanted promotions', 'โปรโมตซ้ำ ๆ หรือส่งสิ่งที่ไม่ต้องการ'], HARASSMENT: ['Bullying, threats or targeted abuse', 'กลั่นแกล้ง ข่มขู่ หรือคุกคาม'],
  INAPPROPRIATE: ['Unsafe, offensive or explicit content', 'เนื้อหาไม่ปลอดภัย หยาบคาย หรือไม่เหมาะสม'], FAKE: ['Impersonation or misleading identity', 'แอบอ้างหรือใช้ตัวตนปลอม'],
  SCAM: ['Tricking people out of Coin or money', 'หลอกเอาเหรียญหรือเงิน'], OTHER: ['Something not listed above', 'เรื่องอื่นที่ไม่อยู่ในรายการ'],
};

/** Figma: SOCIETY / Social Profile · Friend Request Incoming · Friend Request Outgoing */
function Profile({ id }: { id: string }) {
  const { t, p, lang } = useT();
  const router = useRouter();
  const [u, setU] = useState<SocietyProfile | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const load = () => api<SocietyProfile>(`/society/users/${id}`).then(setU).catch(() => setU(null));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(fn: () => Promise<unknown>, msg = '') {
    setBusy(true);
    try { await fn(); if (msg) setToast(msg); await load(); } catch (e) { setToast((e as Error).message); } finally { setBusy(false); setMenu(false); }
  }
  if (u === undefined) return <Spinner />;
  if (u === null) return <EmptyState icon={<UserX />} title={t('User not found', 'ไม่พบผู้ใช้')} action={<Link href="/society" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Find people', 'หาเพื่อน')}</Link>} />;

  const incoming = u.relation === 'INCOMING';
  const outgoing = u.relation === 'OUTGOING';
  const actIcon = (a: SocietyActivity) => (a.type === 'SURVEY' ? <ClipboardList className="size-4" /> : a.type === 'EVENT' ? <CalendarDays className="size-4" /> : <GraduationCap className="size-4" />);
  const actHref = (a: SocietyActivity) => (a.type === 'SURVEY' ? `/surveys/${a.id}` : a.type === 'EVENT' ? `/events/${a.id}` : `/tutors/${a.id}`);

  return (
    <div className="mx-auto max-w-md space-y-3 pb-20">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</button>
        {!u.isMe && (
          <div className="relative">
            <button type="button" onClick={() => setMenu((v) => !v)} aria-label={t('More', 'เพิ่มเติม')} aria-expanded={menu} className="rounded-full p-1.5 text-indigo hover:bg-lavender-soft"><Ellipsis className="size-5" /></button>
            {menu && (
              <div className="absolute top-9 right-0 z-40 w-52 overflow-hidden rounded-2xl bg-card p-1.5 shadow-float">
                {u.relation === 'FRIENDS' && <button type="button" onClick={() => window.confirm(t(`Remove ${u.name} from friends?`, `เลิกเป็นเพื่อนกับ ${u.name}?`)) && act(() => api(`/society/friends/${u.id}`, { method: 'DELETE' }), t('Removed from friends', 'เลิกเป็นเพื่อนแล้ว'))} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold hover:bg-lavender-soft"><UserMinus className="size-4" />{t('Unfriend', 'เลิกเป็นเพื่อน')}</button>}
                <button type="button" onClick={() => act(() => api(`/chat/users/${u.id}/block`, { method: u.blockedByMe ? 'DELETE' : 'POST' }), u.blockedByMe ? t('Unblocked', 'เลิกบล็อกแล้ว') : t('Blocked', 'บล็อกแล้ว'))} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold hover:bg-lavender-soft"><Ban className="size-4" />{u.blockedByMe ? t('Unblock', 'เลิกบล็อก') : t('Block', 'บล็อก')}</button>
                <button type="button" onClick={() => { setMenu(false); setReport(true); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-destructive hover:bg-destructive/10"><Flag className="size-4" />{t('Report', 'รายงาน')}</button>
              </div>
            )}
          </div>
        )}
      </div>
      {(incoming || outgoing) && (
        <div className="leading-tight">
          <h1 className="text-[26px] font-extrabold tracking-tight">{incoming ? t('Friend request', 'คำขอเป็นเพื่อน') : t('Request sent', 'ส่งคำขอแล้ว')}</h1>
          <p className="text-xs text-muted-foreground">{incoming ? t('Review their profile before you respond', 'ดูโปรไฟล์ก่อนตอบรับ') : t(`${u.name} will be notified about your friend request`, `${u.name} จะได้รับแจ้งเตือนคำขอของคุณ`)}</p>
        </div>
      )}

      <section className={cx('rounded-[20px] bg-card p-4 shadow-card', (incoming || outgoing) && 'text-center')}>
        <div className={cx('flex gap-3', (incoming || outgoing) ? 'flex-col items-center' : 'items-center')}>
          <ChatAvatar user={u} size="lg" />
          <div className="min-w-0 flex-1">
            <p className={cx('flex items-center gap-1 text-lg font-extrabold', (incoming || outgoing) && 'justify-center')}>{u.name}{u.verified && <BadgeCheck className="size-4 text-success" />}</p>
            <p className="text-xs text-muted-foreground">{personLine(u, t, p, lang)}</p>
            {u.verified && <p className={cx('flex items-center gap-1 text-[11px] font-bold text-success', (incoming || outgoing) && 'justify-center')}><Check className="size-3" />{t('Student verified', 'ยืนยันนักศึกษาแล้ว')}</p>}
          </div>
        </div>
        {u.requestMessage && <p className="mt-3 rounded-xl bg-lavender-soft px-3 py-2 text-sm">“{u.requestMessage}”</p>}
        {outgoing && <p className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full bg-lavender-soft px-3 py-1.5 text-xs font-bold text-primary"><Clock3 className="size-3.5" />{t('Request Sent', 'ส่งคำขอแล้ว')}</p>}
        {!u.isMe && !incoming && !outgoing && (
          <div className="mt-3 flex gap-2">
            <Link href={`/chat/u/${u.id}`} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border text-sm font-bold text-indigo hover:bg-lavender-soft"><MessageCircle className="size-4" />{t('Message', 'ข้อความ')}</Link>
            {u.relation === 'NONE' && !u.blockedByMe && <div className="flex-1 [&>*]:w-full"><FriendButton u={u} onChange={() => load()} onError={setToast} /></div>}
            {u.relation === 'FRIENDS' && <span className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-success-soft text-sm font-bold text-success"><Check className="size-4" />{t('Friends', 'เป็นเพื่อนกันแล้ว')}</span>}
          </div>
        )}
        {u.isMe && <Link href="/onboarding" className="mt-3 flex h-10 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-primary">{t('Edit profile', 'แก้ไขโปรไฟล์')}</Link>}
      </section>

      {outgoing && (
        <section className="space-y-2 rounded-[20px] bg-card p-4 text-xs shadow-card">
          <h2 className="text-sm font-extrabold">{t('What happens next?', 'ขั้นต่อไป')}</h2>
          <p>• {t(`${u.name} receives a notification and can review your profile.`, `${u.name} จะได้รับแจ้งเตือนและดูโปรไฟล์ของคุณได้`)}</p>
          <p>• {t('Once accepted, you can message each other in TEMBO.', 'เมื่อรับแล้ว คุณจะส่งข้อความหากันใน TEMBO ได้')}</p>
          <p className="flex items-center gap-1.5 rounded-xl bg-lavender-soft p-2 text-indigo"><Shield className="size-3.5" />{t('You can cancel while the request is still pending.', 'ยกเลิกคำขอได้ระหว่างรอการตอบรับ')}</p>
        </section>
      )}

      {(u.mutualFriends > 0 || u.sharedInterests.length > 0) && (
        <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
          {u.mutualFriends > 0 && (
            <div className="flex items-center justify-between gap-2">
              <div><p className="text-sm font-extrabold">{t(`${u.mutualFriends} mutual friend${u.mutualFriends > 1 ? 's' : ''}`, `เพื่อนร่วมกัน ${u.mutualFriends} คน`)}</p><p className="text-[11px] text-muted-foreground">{t('Including', 'เช่น')} {u.mutualNames.join(', ')}</p></div>
              <div className="flex -space-x-2">{u.mutualNames.map((n) => <span key={n} className="flex size-7 items-center justify-center rounded-full border-2 border-card bg-lavender text-[9px] font-extrabold text-primary">{initialsOf(n)}</span>)}</div>
            </div>
          )}
          {u.sharedInterests.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-bold">{t('In common', 'สนใจเหมือนกัน')}</span>{u.sharedInterests.map((x) => <span key={x} className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-primary">{p(interestLabel(x))}</span>)}</div>
          )}
        </section>
      )}

      {!incoming && !outgoing && (
        <section className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
          {u.bio && <><h2 className="text-sm font-extrabold">{t(`About ${u.name.split(' ')[0]}`, `เกี่ยวกับ ${u.name.split(' ')[0]}`)}</h2><p className="text-sm whitespace-pre-line text-muted-foreground">{u.bio}</p></>}
          {u.interests.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="w-16 text-xs font-bold">{t('Interests', 'ความสนใจ')}</span>{u.interests.map((x) => <span key={x} className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-bold', u.sharedInterests.includes(x) ? 'bg-lavender text-primary' : 'bg-lavender-soft text-primary')}>{p(interestLabel(x))}</span>)}</div>}
          {u.skills.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="w-16 text-xs font-bold">{t('Skills', 'ทักษะ')}</span>{u.skills.map((x) => <span key={x} className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-indigo">{x}</span>)}</div>}
          {!u.bio && !u.interests.length && !u.skills.length && <p className="text-xs text-muted-foreground">{t('No details yet.', 'ยังไม่มีข้อมูล')}</p>}
        </section>
      )}

      <section className="space-y-2 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">{t('Public activity', 'กิจกรรมสาธารณะ')}</h2>{u.activityCount > 0 && <span className="text-[11px] font-bold text-primary">{t(`${u.activityCount} posts`, `${u.activityCount} โพสต์`)}</span>}</div>
        {!u.activity.length ? <p className="text-xs text-muted-foreground">{t('No public activity yet.', 'ยังไม่มีกิจกรรมสาธารณะ')}</p> : u.activity.map((a) => (
          <Link key={`${a.type}${a.id}`} href={actHref(a)} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-lavender-soft">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-lavender text-primary">{actIcon(a)}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{a.title}</p><p className="truncate text-[11px] text-muted-foreground">{a.meta} · {shortTime(a.at, t)}</p></div>
          </Link>
        ))}
      </section>

      {u.reviews.count > 0 && (
        <section className="space-y-1.5 rounded-[20px] bg-card p-4 shadow-card">
          <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold">{t('Peer reviews', 'รีวิวจากเพื่อน')}</h2><span className="flex items-center gap-1 text-xs font-bold"><Star className="size-3.5 fill-warning text-warning" />{u.reviews.rating?.toFixed(1)} · {u.reviews.count}</span></div>
          {u.reviews.latest && <><p className="text-sm text-muted-foreground">“{u.reviews.latest.comment}”</p><p className="text-[11px] font-bold">— {u.reviews.latest.reviewer}</p></>}
        </section>
      )}

      {incoming && (
        <>
          <p className="flex items-center gap-2 rounded-2xl bg-lavender-soft p-3 text-xs text-indigo"><Lock className="size-4 shrink-0 text-primary" />{t('Only accept requests from people you recognize or feel comfortable connecting with.', 'รับคำขอเฉพาะคนที่คุณรู้จักหรือสบายใจที่จะเป็นเพื่อนด้วย')}</p>
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/50 bg-card/95 backdrop-blur-xl">
            <div className="mx-auto flex max-w-md gap-2 px-5 py-3">
              <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => act(() => post(`/society/requests/${u.requestId}/decline`), t('Request declined', 'ปฏิเสธคำขอแล้ว'))}><X />{t('Decline', 'ปฏิเสธ')}</Button>
              <Button type="button" className="flex-1" disabled={busy} onClick={() => act(() => post(`/society/requests/${u.requestId}/accept`), t(`You and ${u.name} are now friends`, `คุณกับ ${u.name} เป็นเพื่อนกันแล้ว`))}><Check />{t('Accept', 'รับ')}</Button>
            </div>
          </div>
        </>
      )}
      {outgoing && <button type="button" disabled={busy} onClick={() => act(() => api(`/society/requests/${u.requestId}`, { method: 'DELETE' }), t('Request cancelled', 'ยกเลิกคำขอแล้ว'))} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-sm font-bold text-indigo"><X className="size-4" />{t('Cancel Request', 'ยกเลิกคำขอ')}</button>}

      {report && <ReportUser u={u} onClose={(m) => { setReport(false); if (m) { setToast(m); load(); } }} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

/** Figma: SOCIETY / Report User */
function ReportUser({ u, onClose }: { u: SocietyProfile; onClose: (msg?: string) => void }) {
  const { t, p } = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (!reason) { setError(t('Choose a reason', 'เลือกเหตุผล')); return; }
    setBusy(true);
    try { await post(`/chat/users/${u.id}/report`, { reason, detail }); onClose(t('Thanks. The TEMBO safety team will review it.', 'ขอบคุณ ทีมดูแลความปลอดภัยของ TEMBO จะตรวจสอบ')); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Modal label={t('Report user', 'รายงานผู้ใช้')} onClose={() => onClose()}>
      <div className="space-y-3 text-left">
        <div>
          <p className="text-lg font-extrabold">{t('Report user', 'รายงานผู้ใช้')}</p>
          <p className="text-xs text-muted-foreground">{t('Tell us what happened. Reports are confidential and reviewed by the TEMBO safety team.', 'บอกเราว่าเกิดอะไรขึ้น รายงานจะเป็นความลับและตรวจสอบโดยทีมดูแลความปลอดภัยของ TEMBO')}</p>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl bg-lavender-soft p-2.5"><ChatAvatar user={u} size="sm" /><div><p className="text-[10px] text-muted-foreground uppercase">{t('Reporting', 'รายงาน')}</p><p className="text-sm font-extrabold">{u.name}</p></div></div>
        <p className="text-xs font-bold">{t('Why are you reporting this user?', 'ทำไมถึงรายงานผู้ใช้นี้?')}</p>
        <div className="space-y-1.5" role="radiogroup">
          {REPORT_REASONS.filter((r) => r !== 'SCAM').map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
              className={cx('flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left', reason === r ? 'border-primary bg-lavender-soft' : 'border-border')}>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{p(REPORT_REASON_LABEL[r])}</span><span className="block text-[11px] text-muted-foreground">{t(...REASON_HINT[r])}</span></span>
              <span className={cx('size-4 shrink-0 rounded-full border-2', reason === r ? 'border-primary bg-primary' : 'border-border')} />
            </button>
          ))}
        </div>
        <textarea value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} rows={2} placeholder={t('Add details that can help our review (optional)', 'รายละเอียดเพิ่มเติมที่ช่วยการตรวจสอบ (ไม่บังคับ)')} className="w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary" />
        <p className="flex items-center gap-1.5 rounded-xl bg-lavender-soft p-2 text-[11px] text-indigo"><Lock className="size-3.5" />{t(`${u.name} won’t be notified who submitted this report.`, `${u.name} จะไม่รู้ว่าใครเป็นคนรายงาน`)}</p>
        <ErrorText>{error}</ErrorText>
        <button type="button" disabled={busy} onClick={submit} className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-destructive text-sm font-bold text-white disabled:opacity-60"><Flag className="size-4" />{t('Submit Report', 'ส่งรายงาน')}</button>
      </div>
    </Modal>
  );
}

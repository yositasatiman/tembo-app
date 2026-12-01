'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Clock3, LoaderCircle, ShieldCheck, UserX } from 'lucide-react';
import { CHAT_RULES, interestLabel, type ChatProfile, type ConversationSummary } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { ChatAvatar, userLine } from '@/components/chat/ui';
import { EmptyState, ErrorText, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function ChatRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Request userId={id} /></AppShell>;
}

/** Figma: CHAT / Request → Request Sent */
function Request({ userId }: { userId: string }) {
  const { t, p, lang } = useT();
  const { me } = useMe();
  const router = useRouter();
  const [u, setU] = useState<ChatProfile | null | undefined>(undefined);
  const [intro, setIntro] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (userId === me.id) { router.replace('/chat'); return; }
    api<ChatProfile>(`/chat/users/${userId}`).then((r) => {
      // คุยกันได้อยู่แล้ว หรือมีคำขอที่ส่งมาหาเรา → ไปที่ห้องแชท
      if (r.conversation && (r.conversation.status === 'ACCEPTED' || !r.conversation.requestedByMe)) router.replace(`/chat/${r.conversation.id}`);
      else setU(r);
    }).catch(() => setU(null));
  }, [userId, me.id, router]);

  async function send() {
    setBusy(true); setError('');
    try {
      const c = await post<ConversationSummary>('/chat/requests', { userId, intro });
      if (c.status === 'ACCEPTED') { router.replace(`/chat/${c.id}`); return; }
      setU((x) => x && { ...x, conversation: { id: c.id, status: c.status, requestedByMe: true } });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function cancel() {
    if (!u?.conversation) return;
    setBusy(true);
    try { await api(`/chat/${u.conversation.id}/request`, { method: 'DELETE' }); setU({ ...u, conversation: null }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  if (u === undefined) return <Spinner />;
  if (u === null) return <EmptyState icon={<UserX />} title={t('User not found', 'ไม่พบผู้ใช้')} action={<Link href="/chat" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back to messages', 'กลับไปหน้าข้อความ')}</Link>} />;
  const pending = u.conversation?.status === 'PENDING';
  const declined = u.conversation?.status === 'DECLINED';

  return (
    <div className="mx-auto max-w-md space-y-3">
      <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Back', 'กลับ')}</button>
      {pending ? (
        <section className="space-y-3 rounded-[24px] bg-card p-6 text-center shadow-card">
          <div className="relative mx-auto w-fit"><ChatAvatar user={u} size="lg" /><span className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border-2 border-card bg-primary text-white"><Clock3 className="size-3.5" /></span></div>
          <div>
            <p className="text-xl font-extrabold">{t('Request sent', 'ส่งคำขอแล้ว')}</p>
            <p className="text-sm font-bold text-primary">{u.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t(`We’ll let you know when ${u.name} accepts your chat request.`, `เราจะแจ้งเตือนเมื่อ ${u.name} รับคำขอแชทของคุณ`)}</p>
          </div>
          <p className="flex items-center justify-center gap-2 rounded-xl bg-lavender-soft py-2.5 text-xs font-bold text-primary"><LoaderCircle className="size-4 animate-spin" />{t('Waiting for response', 'รอการตอบรับ')}</p>
          <button type="button" onClick={cancel} disabled={busy} className="text-xs font-bold text-muted-foreground hover:text-destructive">{t('Cancel request', 'ยกเลิกคำขอ')}</button>
          <ErrorText>{error}</ErrorText>
        </section>
      ) : (
        <>
          <section className="space-y-3 rounded-[24px] bg-card p-6 text-center shadow-card">
            <div className="mx-auto w-fit"><ChatAvatar user={u} size="lg" /></div>
            <div>
              <p className="text-xl font-extrabold">{u.name}</p>
              <p className="text-xs text-muted-foreground">{userLine({ ...u, online: false }, t, p, lang) || t('TEMBO member', 'สมาชิก TEMBO')}</p>
              {u.verified && <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-success"><BadgeCheck className="size-3.5" />{t('Student verified', 'ยืนยันนักศึกษาแล้ว')}</p>}
            </div>
            {u.sharedInterests.length > 0 && (
              <div className="space-y-1.5 rounded-2xl bg-lavender-soft/70 p-3 text-left">
                <p className="text-[10px] font-extrabold tracking-wide text-muted-foreground uppercase">{t('You both like', 'คุณทั้งคู่ชอบ')}</p>
                <div className="flex flex-wrap gap-1.5">{u.sharedInterests.map((x) => <span key={x} className="rounded-full bg-lavender px-2.5 py-1 text-[11px] font-bold text-primary">{p(interestLabel(x))}</span>)}</div>
              </div>
            )}
            <textarea value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={CHAT_RULES.MAX_INTRO} rows={2}
              aria-label={t('Add a note (optional)', 'ข้อความแนะนำตัว (ไม่บังคับ)')} placeholder={t('Add a note, e.g. Hi! We met at the hackathon (optional)', 'เขียนแนะนำตัวสั้น ๆ เช่น สวัสดี เจอกันที่งาน Hackathon (ไม่บังคับ)')}
              className="w-full resize-none rounded-xl border border-border bg-card p-3 text-sm outline-none focus:border-primary" />
          </section>
          <p className="flex items-start gap-2 rounded-2xl bg-lavender-soft p-3 text-xs text-indigo">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            {declined ? t('Your earlier request wasn’t accepted. You can try again later.', 'คำขอก่อนหน้ายังไม่ได้รับการตอบรับ ลองใหม่ได้ภายหลัง')
              : t(`${u.name} will need to accept your request before you can start chatting.`, `${u.name} ต้องรับคำขอก่อน จึงจะเริ่มแชทกันได้`)}
          </p>
          {!me.cmuVerified && <p className="text-xs font-bold text-warning-foreground">{t('Verify your @cmu.ac.th email first to send chat requests.', 'ยืนยันอีเมล @cmu.ac.th ก่อนจึงจะส่งคำขอแชทได้')} <Link href="/me#cmu" className="underline">{t('Verify now', 'ยืนยันเลย')}</Link></p>}
          <ErrorText>{error}</ErrorText>
          <button type="button" onClick={send} disabled={busy || u.blockedByMe} className="flex h-12 w-full items-center justify-center rounded-[14px] bg-primary text-[15px] font-bold text-white hover:bg-primary/90 disabled:opacity-50">
            {busy ? t('Sending…', 'กำลังส่ง…') : u.blockedByMe ? t('You blocked this person', 'คุณบล็อกผู้ใช้นี้อยู่') : t('Send Chat Request', 'ส่งคำขอแชท')}
          </button>
          <button type="button" onClick={() => router.back()} className="block w-full text-center text-sm font-bold text-muted-foreground">{t('Not now', 'ไว้ทีหลัง')}</button>
        </>
      )}
    </div>
  );
}

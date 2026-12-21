'use client';
import { FormEvent, use, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle, ArrowLeft, Ban, CalendarDays, Check, CheckCheck, ChevronRight, ClipboardList, Clock3, Ellipsis, Flag, GraduationCap, MessageCircleOff, Plus, SendHorizontal, X,
} from 'lucide-react';
import {
  CHAT_RULES, REPORT_REASON_LABEL, REPORT_REASONS, type ChatMessageItem, type ChatShareType, type ConversationDetail, type EventSummary,
  type ReportReason, type SurveySummary, type TutorPostSummary,
} from '@tembo/shared';
import { api, post } from '@/lib/api';
import { announceChat, AppShell } from '@/components/shell';
import { ChatAvatar, clockTime, SharedActivityCard, userLine } from '@/components/chat/ui';
import { Button, cx, EmptyState, ErrorText, Modal, Spinner, Toast, VerifiedBadge } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Conversation id={id} /></AppShell>;
}

type Local = ChatMessageItem & { state?: 'sending' | 'failed'; share_?: { type: ChatShareType; id: string } };
const newClientId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const dayKey = (iso: string) => new Date(iso).toDateString();

/** Figma: CHAT / Conversation (+ Share Activity, Shared Survey/Event) */
function Conversation({ id }: { id: string }) {
  const { t, p, lang } = useT();
  const router = useRouter();
  const [c, setC] = useState<ConversationDetail | null | undefined>(undefined);
  const [older, setOlder] = useState<ChatMessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [local, setLocal] = useState<Local[]>([]);
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [share, setShare] = useState(false);
  const [report, setReport] = useState(false);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const lastCount = useRef(0);

  const load = useCallback(async () => {
    try {
      const d = await api<ConversationDetail>(`/chat/${id}`);
      setC(d);
      setHasMore((h) => (older.length ? h : d.hasMore));
      // ข้อความที่เซิร์ฟเวอร์มีแล้ว ไม่ต้องเก็บไว้ฝั่งเรา
      setLocal((l) => l.filter((m) => !d.messages.some((x) => x.clientId && x.clientId === m.clientId)));
    } catch { setC((x) => (x === undefined ? null : x)); }
  }, [id, older.length]);

  useEffect(() => {
    load().then(() => announceChat());
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const onScroll = () => { nearBottom.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160; };
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const all: Local[] = [...older, ...(c?.messages ?? []), ...local];
  useLayoutEffect(() => {
    if (all.length !== lastCount.current && (nearBottom.current || lastCount.current === 0)) bottom.current?.scrollIntoView({ block: 'end' });
    lastCount.current = all.length;
  });

  async function loadOlder() {
    const first = all[0];
    if (!first) return;
    const d = await api<ConversationDetail>(`/chat/${id}?before=${encodeURIComponent(first.createdAt)}`);
    setOlder((o) => [...d.messages, ...o]); setHasMore(d.hasMore);
  }

  async function deliver(m: Local) {
    setLocal((l) => l.map((x) => (x.clientId === m.clientId ? { ...x, state: 'sending' } : x)));
    try {
      await post(`/chat/${id}/messages`, { body: m.body, clientId: m.clientId, ...(m.share_ ? { share: m.share_ } : {}) });
      await load();
    } catch (e) {
      setLocal((l) => l.map((x) => (x.clientId === m.clientId ? { ...x, state: 'failed' } : x)));
      setToast((e as Error).message);
    }
  }
  function send(body: string, shareRef?: { type: ChatShareType; id: string; title: string }) {
    const m: Local = {
      id: `local-${newClientId()}`, clientId: newClientId(), body, mine: true, createdAt: new Date().toISOString(), read: false, state: 'sending',
      share: shareRef ? { type: shareRef.type, id: shareRef.id, title: shareRef.title, meta: '', available: true } : null,
      share_: shareRef ? { type: shareRef.type, id: shareRef.id } : undefined,
    };
    nearBottom.current = true;
    setLocal((l) => [...l, m]);
    deliver(m);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    send(body);
  }

  async function respond(accept: boolean) {
    setBusy(true);
    try { await post(`/chat/${id}/${accept ? 'accept' : 'decline'}`); if (!accept) { router.replace('/chat'); return; } await load(); announceChat(); }
    catch (e) { setToast((e as Error).message); } finally { setBusy(false); }
  }
  async function cancelRequest() {
    setBusy(true);
    try { await api(`/chat/${id}/request`, { method: 'DELETE' }); router.replace('/chat'); }
    catch (e) { setToast((e as Error).message); setBusy(false); }
  }
  async function toggleBlock() {
    if (!c) return;
    setMenu(false);
    if (!c.blockedByMe && !window.confirm(t(`Block ${c.other.name}? You won’t be able to message each other.`, `บล็อก ${c.other.name}? คุณทั้งคู่จะส่งข้อความหากันไม่ได้`))) return;
    try {
      await api(`/chat/users/${c.other.id}/block`, { method: c.blockedByMe ? 'DELETE' : 'POST' });
      setToast(c.blockedByMe ? t('Unblocked', 'เลิกบล็อกแล้ว') : t('Blocked', 'บล็อกแล้ว'));
      await load();
    } catch (e) { setToast((e as Error).message); }
  }

  if (c === undefined) return <Spinner />;
  if (c === null) return <EmptyState icon={<MessageCircleOff />} title={t('Chat not found', 'ไม่พบห้องแชท')} action={<Link href="/chat" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Back to messages', 'กลับไปหน้าข้อความ')}</Link>} />;
  const canSend = c.status === 'ACCEPTED' && !c.blockedByMe && !c.blockedMe;

  return (
    <div className="-mt-4 flex min-h-[calc(100dvh-58px)] flex-col">
      {/* Contact navigation */}
      <div className="sticky top-[58px] z-30 -mx-5 flex items-center gap-2.5 border-b border-border/50 bg-card/95 px-4 py-2.5 backdrop-blur-xl">
        <Link href="/chat" aria-label={t('Back to messages', 'กลับไปหน้าข้อความ')} className="rounded-full p-1.5 text-indigo hover:bg-lavender-soft"><ArrowLeft className="size-5" /></Link>
        <Link href={`/society/u/${c.other.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
          <ChatAvatar user={c.other} size="sm" />
          <div className="min-w-0">
            <p className="flex items-center gap-1 text-sm font-extrabold"><span className="truncate">{c.other.name}</span>{c.other.verified && <VerifiedBadge size={14} />}</p>
            <p className={cx('flex items-center gap-1 truncate text-[11px]', c.other.online ? 'font-bold text-success' : 'text-muted-foreground')}>
              {c.other.online && <span className="size-1.5 rounded-full bg-success" />}{userLine(c.other, t, p, lang)}
            </p>
          </div>
        </Link>
        <div className="relative">
          <button type="button" onClick={() => setMenu((v) => !v)} aria-label={t('More', 'เพิ่มเติม')} aria-expanded={menu} className="rounded-full p-1.5 text-indigo hover:bg-lavender-soft"><Ellipsis className="size-5" /></button>
          {menu && (
            <div className="absolute top-10 right-0 z-40 w-52 overflow-hidden rounded-2xl bg-card p-1.5 shadow-float">
              <button type="button" onClick={toggleBlock} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold hover:bg-lavender-soft"><Ban className="size-4" />{c.blockedByMe ? t('Unblock', 'เลิกบล็อก') : t('Block', 'บล็อก')}</button>
              <button type="button" onClick={() => { setMenu(false); setReport(true); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-destructive hover:bg-destructive/10"><Flag className="size-4" />{t('Report', 'รายงาน')}</button>
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-2 py-3">
        {hasMore && <button type="button" onClick={loadOlder} className="mx-auto block rounded-full bg-card px-3 py-1 text-xs font-bold text-primary shadow-card">{t('Load earlier messages', 'โหลดข้อความก่อนหน้า')}</button>}
        {c.intro && <p className="mx-auto max-w-[85%] rounded-2xl bg-lavender-soft px-3 py-2 text-center text-xs text-indigo">“{c.intro}”</p>}
        {all.map((m, i) => {
          const newDay = i === 0 || dayKey(all[i - 1].createdAt) !== dayKey(m.createdAt);
          return (
            <div key={m.clientId ?? m.id}>
              {newDay && <p className="my-2 text-center"><span className="rounded-full bg-lavender px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide text-primary uppercase">{dayLabel(m.createdAt, t, lang)}</span></p>}
              <Bubble m={m} onRetry={() => deliver(m)} onDiscard={() => setLocal((l) => l.filter((x) => x.clientId !== m.clientId))} />
            </div>
          );
        })}
        {c.status === 'ACCEPTED' && !all.length && <p className="py-8 text-center text-sm text-muted-foreground">{t(`Say hi to ${c.other.name}!`, `ทักทาย ${c.other.name} ได้เลย!`)}</p>}
        <div ref={bottom} />
      </div>

      {/* State panels / composer */}
      <div className="sticky bottom-0 -mx-5 border-t border-border/50 bg-card/95 px-4 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] backdrop-blur-xl">
        {c.incoming ? (
          <div className="space-y-2">
            <p className="text-center text-sm"><b>{c.other.name}</b> {t('wants to chat with you', 'อยากคุยกับคุณ')}</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => respond(false)}>{t('Decline', 'ปฏิเสธ')}</Button>
              <Button type="button" className="flex-1" disabled={busy} onClick={() => respond(true)}>{t('Accept', 'รับคำขอ')}</Button>
            </div>
          </div>
        ) : c.status === 'PENDING' ? (
          <div className="space-y-1.5 text-center">
            <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-primary"><Clock3 className="size-4" />{t(`Waiting for ${c.other.name} to accept`, `รอ ${c.other.name} รับคำขอ`)}</p>
            <button type="button" onClick={cancelRequest} disabled={busy} className="text-xs font-bold text-muted-foreground hover:text-destructive">{t('Cancel request', 'ยกเลิกคำขอ')}</button>
          </div>
        ) : c.status === 'DECLINED' ? (
          <p className="py-1 text-center text-sm text-muted-foreground">{t('Your request wasn’t accepted.', 'คำขอยังไม่ได้รับการตอบรับ')}</p>
        ) : !canSend ? (
          <p className="py-1 text-center text-sm text-muted-foreground">{c.blockedByMe ? t('You blocked this person. Unblock to send messages.', 'คุณบล็อกผู้ใช้นี้อยู่ เลิกบล็อกเพื่อส่งข้อความ') : t('You can’t reply to this conversation.', 'ตอบกลับห้องนี้ไม่ได้')}</p>
        ) : (
          <form onSubmit={submit} className="flex items-end gap-2">
            <button type="button" onClick={() => setShare(true)} aria-label={t('Share an activity', 'แชร์กิจกรรม')} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lavender-soft text-primary hover:bg-lavender"><Plus className="size-5" /></button>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={CHAT_RULES.MAX_BODY}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
              aria-label={t('Message', 'ข้อความ')} placeholder={t('Write a message…', 'พิมพ์ข้อความ…')}
              className="max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-[20px] border border-border bg-card px-4 py-2 text-sm leading-6 outline-none focus:border-primary" />
            <button type="submit" disabled={!text.trim()} className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-bold text-white disabled:opacity-50">
              <SendHorizontal className="size-4" /><span className="max-sm:sr-only">{t('Send', 'ส่ง')}</span>
            </button>
          </form>
        )}
      </div>

      {share && <ShareModal onClose={() => setShare(false)} onPick={(s) => { setShare(false); send(text.trim(), s); setText(''); }} />}
      {report && <ReportModal name={c.other.name} userId={c.other.id} conversationId={c.id} onClose={(msg) => { setReport(false); if (msg) setToast(msg); }} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

function dayLabel(iso: string, t: (en: string, th: string) => string, lang: string) {
  const d = new Date(iso); const today = new Date();
  if (d.toDateString() === today.toDateString()) return t('Today', 'วันนี้');
  if (d.toDateString() === new Date(today.getTime() - 86_400_000).toDateString()) return t('Yesterday', 'เมื่อวาน');
  return d.toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function Bubble({ m, onRetry, onDiscard }: { m: Local; onRetry: () => void; onDiscard: () => void }) {
  const { t } = useT();
  return (
    <div className={cx('flex flex-col gap-1', m.mine ? 'items-end' : 'items-start')}>
      {m.body && (
        <p className={cx('max-w-[80%] rounded-[18px] px-3.5 py-2 text-sm leading-snug break-words whitespace-pre-wrap shadow-card',
          m.mine ? 'rounded-br-md bg-primary text-white' : 'rounded-bl-md bg-card', m.state === 'failed' && 'opacity-60')}>{m.body}</p>
      )}
      {m.share && <SharedActivityCard card={m.share} mine={m.mine} />}
      <span className="flex items-center gap-1 px-1 text-[10px] text-muted-foreground">
        {m.state === 'failed' ? (
          <span className="flex items-center gap-1.5 font-bold text-destructive">
            <AlertCircle className="size-3" />{t('Not sent', 'ส่งไม่สำเร็จ')}
            <button type="button" onClick={onRetry} className="underline">{t('Retry', 'ลองใหม่')}</button>
            <button type="button" onClick={onDiscard} aria-label={t('Discard', 'ลบทิ้ง')}><X className="size-3" /></button>
          </span>
        ) : m.state === 'sending' ? t('Sending…', 'กำลังส่ง…') : (
          <>{clockTime(m.createdAt)}{m.mine && (m.read ? <CheckCheck className="size-3.5 text-primary" aria-label={t('Read', 'อ่านแล้ว')} /> : <Check className="size-3.5" aria-label={t('Sent', 'ส่งแล้ว')} />)}</>
        )}
      </span>
    </div>
  );
}

/** Figma: CHAT / Share Activity */
function ShareModal({ onClose, onPick }: { onClose: () => void; onPick: (s: { type: ChatShareType; id: string; title: string }) => void }) {
  const { t } = useT();
  const [kind, setKind] = useState<ChatShareType | null>(null);
  const [rows, setRows] = useState<{ id: string; title: string; meta: string }[] | null>(null);
  useEffect(() => {
    if (!kind) return;
    setRows(null);
    if (kind === 'SURVEY') api<SurveySummary[]>('/surveys').then((r) => setRows(r.map((s) => ({ id: s.id, title: s.title, meta: s.ownerName ?? '' })))).catch(() => setRows([]));
    else if (kind === 'TUTOR') api<TutorPostSummary[]>('/tutors').then((r) => setRows(r.map((x) => ({ id: x.id, title: x.topic, meta: `${x.tutor.name} · ${x.pricePerHour} 🪙/h` })))).catch(() => setRows([]));
    else api<EventSummary[]>('/events').then((r) => setRows(r.map((e) => ({ id: e.id, title: e.title, meta: `${new Date(e.startsAt).toLocaleDateString()} · ${e.location}` })))).catch(() => setRows([]));
  }, [kind]);
  const opts = [
    { k: 'SURVEY' as const, icon: ClipboardList, label: t('Share Survey', 'แชร์แบบสอบถาม'), desc: t('Send a survey from TEMBO', 'ส่งแบบสอบถามจาก TEMBO') },
    { k: 'EVENT' as const, icon: CalendarDays, label: t('Share Event', 'แชร์กิจกรรม'), desc: t('Invite them to a campus event', 'ชวนไปกิจกรรมในมหาวิทยาลัย') },
    { k: 'TUTOR' as const, icon: GraduationCap, label: t('Share Tutor', 'แชร์ติวเตอร์'), desc: t('Recommend a tutor profile', 'แนะนำติวเตอร์') },
  ];
  return (
    <Modal label={t('Share an activity', 'แชร์กิจกรรม')} onClose={onClose}>
      <button type="button" onClick={onClose} aria-label={t('Close', 'ปิด')} className="absolute top-3 right-3 rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-5" /></button>
      <div className="text-left">
        {kind && <button type="button" onClick={() => setKind(null)} className="mb-1 inline-flex items-center gap-1 text-xs font-bold text-primary"><ArrowLeft className="size-3.5" />{t('Back', 'กลับ')}</button>}
        <p className="text-lg font-extrabold">{kind === 'SURVEY' ? t('Pick a survey', 'เลือกแบบสอบถาม') : kind === 'EVENT' ? t('Pick an event', 'เลือกกิจกรรม') : kind === 'TUTOR' ? t('Pick a tutor', 'เลือกติวเตอร์') : t('Share an activity', 'แชร์กิจกรรม')}</p>
        {!kind && <p className="text-xs text-muted-foreground">{t('Choose something helpful from TEMBO', 'เลือกสิ่งที่น่าสนใจจาก TEMBO')}</p>}
      </div>
      <div className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto text-left">
        {!kind ? (
          <>
            {opts.map((o) => (
              <button key={o.k} type="button" onClick={() => setKind(o.k)} className="flex w-full items-center gap-3 rounded-2xl bg-lavender-soft/70 p-3 text-left hover:bg-lavender-soft">
                <span className="flex size-9 items-center justify-center rounded-xl bg-lavender text-primary"><o.icon className="size-4" /></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold">{o.label}</span><span className="block text-[11px] text-muted-foreground">{o.desc}</span></span>
                <ChevronRight className="size-4 text-primary" />
              </button>
            ))}
          </>
        ) : rows === null ? <Spinner /> : !rows.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t('Nothing open right now', 'ยังไม่มีที่เปิดอยู่ตอนนี้')}</p> : rows.map((r) => (
          <button key={r.id} type="button" onClick={() => onPick({ type: kind, id: r.id, title: r.title })} className="flex w-full items-center gap-3 rounded-2xl border border-border/60 p-3 text-left hover:bg-lavender-soft">
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-extrabold">{r.title}</span><span className="block truncate text-[11px] text-muted-foreground">{r.meta}</span></span>
            <SendHorizontal className="size-4 shrink-0 text-primary" />
          </button>
        ))}
      </div>
    </Modal>
  );
}

function ReportModal({ name, userId, conversationId, onClose }: { name: string; userId: string; conversationId: string; onClose: (msg?: string) => void }) {
  const { t, p } = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    if (!reason) { setError(t('Choose a reason', 'เลือกเหตุผล')); return; }
    setBusy(true); setError('');
    try {
      await post(`/chat/users/${userId}/report`, { reason, detail, conversationId });
      if (block) await post(`/chat/users/${userId}/block`);
      onClose(t('Thanks. Our team will review this report.', 'ขอบคุณ ทีมงานจะตรวจสอบรายงานนี้'));
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <Modal label={t('Report user', 'รายงานผู้ใช้')} onClose={() => onClose()}>
      <div className="space-y-3 text-left">
        <p className="text-lg font-extrabold">{t(`Report ${name}`, `รายงาน ${name}`)}</p>
        <div role="radiogroup" className="space-y-1.5">
          {REPORT_REASONS.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
              className={cx('flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-bold', reason === r ? 'border-primary bg-lavender-soft text-primary' : 'border-border')}>
              {p(REPORT_REASON_LABEL[r])}{reason === r && <Check className="size-4" />}
            </button>
          ))}
        </div>
        <textarea value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} rows={2} placeholder={t('Tell us more (optional)', 'รายละเอียดเพิ่มเติม (ไม่บังคับ)')} className="w-full resize-none rounded-xl border border-border p-3 text-sm outline-none focus:border-primary" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />{t(`Also block ${name}`, `บล็อก ${name} ด้วย`)}</label>
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => onClose()}>{t('Cancel', 'ยกเลิก')}</Button>
          <Button type="button" variant="danger" className="flex-1" disabled={busy} onClick={submit}>{t('Send report', 'ส่งรายงาน')}</Button>
        </div>
      </div>
    </Modal>
  );
}

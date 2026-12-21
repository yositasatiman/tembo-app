'use client';
import { createContext, FormEvent, KeyboardEvent, ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AlertCircle, Check, CheckCheck, Maximize2, MessageCircle, Minus, SendHorizontal, SquarePen, ThumbsUp, X } from 'lucide-react';
import type { ChatMessageItem, ConversationDetail, ConversationSummary } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { ChatAvatar, clockTime, initialsOf, SharedActivityCard, shortTime } from '@/components/chat/ui';
import { cx, VerifiedBadge } from '@/components/ui';
import { useT } from '@/lib/i18n';

/**
 * แชทป๊อปอัปแบบ Facebook (จอ ≥ 768px)
 * - กดห้องแชทจากเมนูแชท/รายการแชท → เปิดหน้าต่างเล็กมุมขวาล่าง (สูงสุด 3 หน้าต่าง เกินนั้นย่อเป็นหัวกลมด้านขวา)
 * - หัวหน้าต่าง: ย่อ / ขยายเป็นหน้าแชทเต็ม / ปิด · ข้อความใหม่ดึงซ้ำทุก 4 วินาที
 * - จอมือถือ: เปิดหน้าแชทเต็มเหมือนเดิม · จำหน้าต่างที่เปิดไว้ข้ามหน้า (sessionStorage)
 */
interface Win { id: string; min: boolean }
interface Ctx { open: (id: string) => void }
const PopupCtx = createContext<Ctx>({ open: () => undefined });
export const useChatPopup = () => useContext(PopupCtx);

const KEY = 'tembo:chat-popups';
const MAX_OPEN = 3;
const wide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
const newClientId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function ChatPopupProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [wins, setWins] = useState<Win[]>([]);
  useEffect(() => { try { setWins(JSON.parse(sessionStorage.getItem(KEY) ?? '[]')); } catch { /* ไม่มีที่เก็บ */ } }, []);
  const save = (w: Win[]) => { setWins(w); try { sessionStorage.setItem(KEY, JSON.stringify(w)); } catch { /* ignore */ } };

  const open = useCallback((id: string) => {
    if (!wide()) { router.push(`/chat/${id}`); return; }
    setWins((cur) => {
      const rest = cur.filter((w) => w.id !== id);
      // หน้าต่างใหม่อยู่ขวาสุด · เปิดเกิน 3 → หน้าต่างเก่าสุดย่อเป็นหัวกลม
      const opened = rest.filter((w) => !w.min);
      const next = [...rest.map((w) => (opened.length >= MAX_OPEN && w.id === opened[0].id ? { ...w, min: true } : w)), { id, min: false }];
      try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [router]);

  useEffect(() => {
    const h = (e: Event) => open((e as CustomEvent<string>).detail);
    window.addEventListener('tembo:open-chat', h);
    return () => window.removeEventListener('tembo:open-chat', h);
  }, [open]);

  const onChatPage = path.startsWith('/chat');
  const openWins = wins.filter((w) => !w.min);
  const heads = wins.filter((w) => w.min);
  return (
    <PopupCtx.Provider value={{ open }}>
      {children}
      {!onChatPage && wins.length > 0 && (
        <div className="pointer-events-none fixed right-0 bottom-0 z-[45] hidden items-end gap-3 pr-[84px] md:flex">
          {openWins.map((w) => (
            <ChatWindow key={w.id} id={w.id}
              onMin={() => save(wins.map((x) => (x.id === w.id ? { ...x, min: true } : x)))}
              onClose={() => save(wins.filter((x) => x.id !== w.id))} />
          ))}
        </div>
      )}
      {!onChatPage && heads.length > 0 && (
        <div className="fixed right-4 bottom-4 z-[45] hidden flex-col-reverse gap-2.5 md:flex">
          {heads.map((w) => <Head key={w.id} id={w.id} onOpen={() => open(w.id)} onClose={() => save(wins.filter((x) => x.id !== w.id))} />)}
        </div>
      )}
    </PopupCtx.Provider>
  );
}

/** เปิดป๊อปอัปจากที่ไหนก็ได้ (นอก Provider ใช้ event) */
export const openChatPopup = (id: string) => window.dispatchEvent(new CustomEvent('tembo:open-chat', { detail: id }));

/** หัวกลม (ย่อหน้าต่าง) แบบ Facebook */
function Head({ id, onOpen, onClose }: { id: string; onOpen: () => void; onClose: () => void }) {
  const { t } = useT();
  const [c, setC] = useState<ConversationSummary | null>(null);
  useEffect(() => {
    const load = () => api<ConversationSummary[]>('/chat').then((r) => setC(r.find((x) => x.id === id) ?? null)).catch(() => undefined);
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [id]);
  if (!c) return null;
  return (
    <div className="group relative">
      <button type="button" onClick={onOpen} title={c.other.name} aria-label={t(`Open chat with ${c.other.name}`, `เปิดแชทกับ ${c.other.name}`)}
        className="flex size-12 items-center justify-center rounded-full bg-lavender text-sm font-extrabold text-primary shadow-float ring-2 ring-card transition hover:scale-105">
        {initialsOf(c.other.name)}
        {c.other.online && <span className="absolute right-0 bottom-0 size-3.5 rounded-full border-2 border-card bg-success" />}
        {c.unread > 0 && <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">{c.unread}</span>}
      </button>
      <button type="button" onClick={onClose} aria-label={t('Close', 'ปิด')}
        className="absolute -top-1.5 -left-1.5 hidden size-5 items-center justify-center rounded-full bg-card text-muted-foreground shadow-card group-hover:flex"><X className="size-3" /></button>
    </div>
  );
}

type Local = ChatMessageItem & { state?: 'sending' | 'failed' };

/** หน้าต่างแชท 328 × 455 */
function ChatWindow({ id, onMin, onClose }: { id: string; onMin: () => void; onClose: () => void }) {
  const { t } = useT();
  const [c, setC] = useState<ConversationDetail | null | undefined>(undefined);
  const [local, setLocal] = useState<Local[]>([]);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const count = useRef(0);

  const load = useCallback(async () => {
    try {
      const d = await api<ConversationDetail>(`/chat/${id}`);
      setC(d);
      setLocal((l) => l.filter((m) => !d.messages.some((x) => x.clientId && x.clientId === m.clientId)));
      window.dispatchEvent(new Event('tembo:chat'));
    } catch { setC((x) => (x === undefined ? null : x)); }
  }, [id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 4000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => { input.current?.focus(); }, [c?.id]);

  const all: Local[] = [...(c?.messages ?? []), ...local];
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (all.length !== count.current && (near || count.current === 0)) el.scrollTop = el.scrollHeight;
    count.current = all.length;
  });

  async function deliver(m: Local) {
    setLocal((l) => l.map((x) => (x.clientId === m.clientId ? { ...x, state: 'sending' } : x)));
    try { await post(`/chat/${id}/messages`, { body: m.body, clientId: m.clientId }); await load(); }
    catch { setLocal((l) => l.map((x) => (x.clientId === m.clientId ? { ...x, state: 'failed' } : x))); }
  }
  function send(body: string) {
    const clientId = newClientId();
    const m: Local = { id: `local-${clientId}`, clientId, body, mine: true, createdAt: new Date().toISOString(), read: false, share: null, state: 'sending' } as Local;
    setLocal((l) => [...l, m]);
    deliver(m);
  }
  function submit(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    send(body);
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  }
  async function respond(accept: boolean) {
    await post(`/chat/${id}/${accept ? 'accept' : 'decline'}`).catch(() => undefined);
    if (accept) load(); else onClose();
  }

  const canSend = c?.status === 'ACCEPTED' && !c.blockedByMe && !c.blockedMe;
  return (
    <section aria-label={c ? t(`Chat with ${c.other.name}`, `แชทกับ ${c.other.name}`) : t('Chat', 'แชท')}
      className="pointer-events-auto flex h-[455px] w-[328px] flex-col overflow-hidden rounded-t-xl bg-card shadow-[0_12px_28px_rgba(30,20,70,0.22),0_2px_4px_rgba(30,20,70,0.12)]">
      {/* หัวหน้าต่าง */}
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-1.5">
        <button type="button" onClick={onMin} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-lavender-soft">
          {c ? <ChatAvatar user={c.other} size="sm" /> : <span className="size-9 rounded-full bg-lavender" />}
          <span className="min-w-0 leading-tight">
            <b className="flex items-center gap-1 text-[15px]"><span className="truncate">{c?.other.name ?? '…'}</span>{c?.other.verified && <VerifiedBadge size={14} />}</b>
            <span className="block truncate text-[11px] text-muted-foreground">{c?.other.online ? t('Active now', 'ใช้งานอยู่') : c?.other.verified ? t('Verified CMU student', 'ยืนยันตัวตน มช. แล้ว') : ''}</span>
          </span>
        </button>
        <Link href={`/chat/${id}`} onClick={onClose} title={t('Open in full chat', 'เปิดในหน้าแชท')} aria-label={t('Open in full chat', 'เปิดในหน้าแชท')} className="rounded-full p-2 text-primary hover:bg-lavender-soft"><Maximize2 className="size-4" /></Link>
        <button type="button" onClick={onMin} title={t('Minimize', 'ย่อ')} aria-label={t('Minimize', 'ย่อ')} className="rounded-full p-2 text-primary hover:bg-lavender-soft"><Minus className="size-4" /></button>
        <button type="button" onClick={onClose} title={t('Close', 'ปิด')} aria-label={t('Close', 'ปิด')} className="rounded-full p-2 text-primary hover:bg-lavender-soft"><X className="size-4" /></button>
      </header>

      {/* ข้อความ */}
      <div ref={box} className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {c === undefined && <p className="py-8 text-center text-xs text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p>}
        {c === null && <p className="py-8 text-center text-xs text-muted-foreground">{t('Chat not found', 'ไม่พบห้องแชท')}</p>}
        {c && (
          <div className="flex flex-col items-center gap-1 pb-3 text-center">
            <ChatAvatar user={c.other} size="lg" />
            <b className="inline-flex items-center gap-1 text-[15px]">{c.other.name}{c.other.verified && <VerifiedBadge size={15} />}</b>
            {c.intro && <p className="max-w-[240px] text-xs text-muted-foreground">“{c.intro}”</p>}
          </div>
        )}
        {all.map((m, i) => {
          const prev = all[i - 1];
          const next = all[i + 1];
          const gap = !prev || Date.parse(m.createdAt) - Date.parse(prev.createdAt) > 15 * 60_000;
          const last = !next || next.mine !== m.mine;
          return (
            <div key={m.id}>
              {gap && <p className="py-2 text-center text-[11px] text-muted-foreground">{shortTime(m.createdAt, t)} · {clockTime(m.createdAt)}</p>}
              <div className={cx('flex items-end gap-1.5', m.mine ? 'justify-end' : 'justify-start')}>
                {!m.mine && (last && c ? <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-lavender text-[10px] font-extrabold text-primary">{initialsOf(c.other.name)}</span> : <span className="w-7 shrink-0" />)}
                <div className={cx('flex max-w-[75%] flex-col', m.mine ? 'items-end' : 'items-start')}>
                  {m.body && (
                    <p title={clockTime(m.createdAt)} className={cx('rounded-[18px] px-3 py-2 text-[14px] leading-snug break-words whitespace-pre-wrap',
                      m.mine ? 'bg-primary text-white' : 'bg-[#efedf6] text-indigo', m.state === 'failed' && 'opacity-60')}>{m.body}</p>
                  )}
                  {m.share && <div className="mt-1 scale-90 origin-top"><SharedActivityCard card={m.share} mine={m.mine} /></div>}
                  {m.mine && last && (
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                      {m.state === 'failed' ? <button type="button" onClick={() => deliver(m)} className="flex items-center gap-1 font-bold text-destructive"><AlertCircle className="size-3" />{t('Not sent · Retry', 'ส่งไม่สำเร็จ · ลองใหม่')}</button>
                        : m.state === 'sending' ? t('Sending…', 'กำลังส่ง…')
                          : m.read ? <><CheckCheck className="size-3 text-primary" />{t('Seen', 'อ่านแล้ว')}</> : <><Check className="size-3" />{t('Sent', 'ส่งแล้ว')}</>}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ช่องพิมพ์ */}
      {c && c.status === 'PENDING' && c.incoming ? (
        <div className="space-y-2 border-t border-border p-3 text-center text-xs">
          <p>{t(`${c.other.name} wants to chat with you`, `${c.other.name} อยากคุยกับคุณ`)}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => respond(false)} className="h-9 flex-1 rounded-full bg-lavender-soft font-bold text-indigo">{t('Decline', 'ปฏิเสธ')}</button>
            <button type="button" onClick={() => respond(true)} className="h-9 flex-1 rounded-full bg-primary font-bold text-white">{t('Accept', 'รับคำขอ')}</button>
          </div>
        </div>
      ) : c && !canSend ? (
        <p className="border-t border-border p-3 text-center text-xs text-muted-foreground">
          {c.status === 'PENDING' ? t('Waiting for them to accept your request', 'รออีกฝ่ายรับคำขอ') : t('You can’t send messages in this chat', 'ส่งข้อความในแชทนี้ไม่ได้')}
        </p>
      ) : (
        <form onSubmit={submit} className="flex items-end gap-1.5 p-2">
          <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} rows={1} maxLength={2000} disabled={!c}
            aria-label={t('Message', 'ข้อความ')} placeholder="Aa"
            className="max-h-24 min-h-9 flex-1 resize-none rounded-[18px] bg-[#efedf6] px-3 py-2 text-sm outline-none field-sizing-content" />
          {text.trim()
            ? <button aria-label={t('Send', 'ส่ง')} className="rounded-full p-2 text-primary hover:bg-lavender-soft"><SendHorizontal className="size-5" /></button>
            : <button type="button" aria-label={t('Send a like', 'ส่งไลก์')} disabled={!c} onClick={() => send('👍')} className="rounded-full p-2 text-primary hover:bg-lavender-soft"><ThumbsUp className="size-5" /></button>}
        </form>
      )}
    </section>
  );
}

/** เมนูแชทที่ไอคอนแชทบนแถบบน (แบบ Messenger ของ Facebook) */
export function ChatMenu({ onPick }: { onPick: () => void }) {
  const { t } = useT();
  const { open } = useChatPopup();
  const [rows, setRows] = useState<ConversationSummary[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => { api<ConversationSummary[]>('/chat').then(setRows).catch(() => setRows([])); }, []);
  const shown = (rows ?? []).filter((c) => c.status !== 'DECLINED' && (!q.trim() || c.other.name.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="absolute top-12 right-0 z-50 w-[360px] max-w-[calc(100vw-24px)] rounded-2xl bg-card p-2 shadow-float">
      <div className="flex items-center justify-between px-2 pt-1 pb-2">
        <h2 className="text-xl font-extrabold">{t('Chats', 'แชท')}</h2>
        <Link href="/chat/new" onClick={onPick} aria-label={t('New message', 'ข้อความใหม่')} className="rounded-full bg-lavender-soft p-2 text-indigo hover:bg-lavender"><SquarePen className="size-4" /></Link>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search chats', 'ค้นหาแชท')} placeholder={t('Search chats', 'ค้นหาในแชท')}
        className="mx-1 mb-1 h-9 w-[calc(100%-8px)] rounded-full bg-[#efedf6] px-3.5 text-sm outline-none focus:ring-2 focus:ring-primary" />
      <div className="max-h-[420px] overflow-y-auto">
        {rows === null ? <p className="py-6 text-center text-xs text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p>
          : !shown.length ? <p className="py-6 text-center text-xs text-muted-foreground">{t('No chats yet', 'ยังไม่มีแชท')}</p>
            : shown.map((c) => (
              <button key={c.id} type="button" onClick={() => { open(c.id); onPick(); }} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-lavender-soft">
                <ChatAvatar user={c.other} />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className={cx('flex items-center gap-1 text-sm', c.unread ? 'text-indigo' : 'font-bold')}><span className="truncate">{c.other.name}</span>{c.other.verified && <VerifiedBadge size={13} />}</b>
                  <span className={cx('block truncate text-xs', c.unread || c.incoming ? 'font-bold text-indigo' : 'text-muted-foreground')}>
                    {c.incoming ? t('Wants to chat with you', 'ส่งคำขอแชทมา') : c.last ? `${c.last.mine ? t('You: ', 'คุณ: ') : ''}${c.last.body || t('Shared an activity', 'แชร์กิจกรรม')} · ${shortTime(c.lastMessageAt, t)}` : ''}
                  </span>
                </span>
                {(c.unread > 0 || c.incoming) && <span className="size-3 shrink-0 rounded-full bg-primary" />}
              </button>
            ))}
      </div>
      <Link href="/chat" onClick={onPick} className="mt-1 flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-bold text-primary hover:bg-lavender-soft"><MessageCircle className="size-4" />{t('See all in Chat', 'ดูทั้งหมดในหน้าแชท')}</Link>
    </div>
  );
}

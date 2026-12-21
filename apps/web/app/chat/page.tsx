'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCheck, MessageCircle, Search, SquarePen } from 'lucide-react';
import type { ConversationSummary } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ChatAvatar, shortTime } from '@/components/chat/ui';
import { cx, EmptyState, Spinner, VerifiedBadge } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function ChatInboxPage() {
  return <AppShell><Inbox /></AppShell>;
}

/** Figma: CHAT / Inbox */
function Inbox() {
  const { t } = useT();
  const [rows, setRows] = useState<ConversationSummary[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => api<ConversationSummary[]>('/chat').then((r) => alive && setRows(r)).catch(() => alive && setRows((x) => x ?? []));
    load();
    const timer = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  const list = useMemo(() => (rows ?? []).filter((c) => !q.trim() || c.other.name.toLowerCase().includes(q.trim().toLowerCase())), [rows, q]);
  const requests = list.filter((c) => c.incoming);
  const chats = list.filter((c) => !c.incoming);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold tracking-tight">{t('Messages', 'ข้อความ')}</h1>
          <p className="text-xs text-muted-foreground">{t('Connect with the TEMBO community', 'คุยกับเพื่อน ๆ ในชุมชน TEMBO')}</p>
        </div>
        <Link href="/chat/new" aria-label={t('New message', 'แชทใหม่')} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-white shadow-card hover:bg-primary/90"><SquarePen className="size-5" /></Link>
      </div>
      <label className="flex h-11 items-center gap-2 rounded-2xl bg-card px-3.5 shadow-card">
        <Search className="size-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search messages', 'ค้นหาแชท')} placeholder={t('Search messages', 'ค้นหาแชท')} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </label>

      {rows === null ? <Spinner /> : !list.length ? (
        <EmptyState icon={<MessageCircle />} title={q ? t('No chats found', 'ไม่พบแชท') : t('No messages yet', 'ยังไม่มีข้อความ')}
          text={t('Find a classmate and send a chat request.', 'หาเพื่อนแล้วส่งคำขอแชทได้เลย')}
          action={<Link href="/chat/new" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('New message', 'แชทใหม่')}</Link>} />
      ) : (
        <>
          {requests.length > 0 && (
            <section className="space-y-1.5">
              <h2 className="text-xs font-extrabold text-muted-foreground">{t(`Chat requests (${requests.length})`, `คำขอแชท (${requests.length})`)}</h2>
              <ul className="overflow-hidden rounded-2xl bg-card shadow-card">{requests.map((c) => <Row key={c.id} c={c} />)}</ul>
            </section>
          )}
          {chats.length > 0 && <ul className="overflow-hidden rounded-2xl bg-card shadow-card">{chats.map((c) => <Row key={c.id} c={c} />)}</ul>}
        </>
      )}
    </div>
  );
}

function Row({ c }: { c: ConversationSummary }) {
  const { t } = useT();
  const preview = c.incoming
    ? (c.intro || t('Wants to chat with you', 'อยากคุยกับคุณ'))
    : c.status === 'PENDING' ? t('Request sent · waiting for response', 'ส่งคำขอแล้ว · รอตอบรับ')
      : c.status === 'DECLINED' ? t('Request not accepted', 'คำขอยังไม่ได้รับการตอบรับ')
        : c.last ? `${c.last.mine ? t('You: ', 'คุณ: ') : ''}${c.last.body || (c.last.share === 'EVENT' ? t('Shared an event', 'แชร์กิจกรรม') : c.last.share === 'TUTOR' ? t('Shared a tutor', 'แชร์ติวเตอร์') : t('Shared a survey', 'แชร์แบบสอบถาม'))}`
          : t('Say hi!', 'ทักทายกันได้เลย!');
  const unread = c.unread > 0 || c.incoming;
  return (
    <li className="border-b border-border/50 last:border-0">
      <Link href={`/chat/${c.id}`} className="flex items-center gap-3 px-3.5 py-3 hover:bg-lavender-soft/60">
        <ChatAvatar user={c.other} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-sm font-extrabold"><span className="truncate">{c.other.name}</span>{c.other.verified && <VerifiedBadge size={14} />}</p>
          <p className={cx('truncate text-xs', unread ? 'font-bold text-foreground' : 'text-muted-foreground')}>{preview}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={cx('text-[11px]', unread ? 'font-bold text-primary' : 'text-muted-foreground')}>{shortTime(c.last?.at ?? c.lastMessageAt, t)}</span>
          {c.incoming ? <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-extrabold text-white">{t('Request', 'คำขอ')}</span>
            : c.unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-extrabold text-white">{c.unread}</span>
              : c.last?.mine ? <CheckCheck className="size-4 text-muted-foreground" aria-label={t('Sent', 'ส่งแล้ว')} /> : null}
        </div>
      </Link>
    </li>
  );
}

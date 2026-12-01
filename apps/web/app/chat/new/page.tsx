'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, Search, Users } from 'lucide-react';
import type { ChatUser } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { ChatAvatar, userLine } from '@/components/chat/ui';
import { EmptyState, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function NewChatPage() {
  return <AppShell><NewChat /></AppShell>;
}

/** ค้นหาคนเพื่อเริ่มแชท */
function NewChat() {
  const { t, p, lang } = useT();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<ChatUser[] | null>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setRows([]); return; }
    setRows(null);
    const timer = setTimeout(() => api<ChatUser[]>(`/chat/users?q=${encodeURIComponent(term)}`).then(setRows).catch(() => setRows([])), 300);
    return () => clearTimeout(timer);
  }, [q]);
  return (
    <div className="space-y-3">
      <Link href="/chat" className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowLeft className="size-4" />{t('Messages', 'ข้อความ')}</Link>
      <h1 className="text-[26px] leading-tight font-extrabold tracking-tight">{t('New message', 'แชทใหม่')}</h1>
      <label className="flex h-11 items-center gap-2 rounded-2xl bg-card px-3.5 shadow-card">
        <Search className="size-4 text-muted-foreground" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search people by name', 'ค้นหาคนจากชื่อ')} placeholder={t('Search people by name', 'ค้นหาคนจากชื่อ')} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </label>
      {rows === null ? <Spinner /> : q.trim().length < 2 ? (
        <p className="px-1 text-xs text-muted-foreground">{t('Type at least 2 letters of their name.', 'พิมพ์ชื่ออย่างน้อย 2 ตัวอักษร')}</p>
      ) : !rows.length ? <EmptyState icon={<Users />} title={t('No one found', 'ไม่พบผู้ใช้')} text={t('Try another name.', 'ลองค้นหาชื่ออื่น')} /> : (
        <ul className="overflow-hidden rounded-2xl bg-card shadow-card">
          {rows.map((u) => (
            <li key={u.id} className="border-b border-border/50 last:border-0">
              <Link href={`/chat/u/${u.id}`} className="flex items-center gap-3 px-3.5 py-3 hover:bg-lavender-soft/60">
                <ChatAvatar user={u} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-extrabold">{u.name}{u.verified && <BadgeCheck className="size-3.5 shrink-0 text-success" />}</p>
                  <p className="truncate text-xs text-muted-foreground">{userLine(u, t, p, lang)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

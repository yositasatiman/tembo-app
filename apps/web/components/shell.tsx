'use client';
import { createContext, FormEvent, ReactNode, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Bell, CalendarDays, Check, ClipboardList, Coins, FileText, Gift, Home, Languages, LogOut, Menu, Search, GraduationCap, MessageCircle, ShieldAlert, UsersRound, ShieldCheck, Ticket, Trophy, UserRound, History,
} from 'lucide-react';
import { facultyLabel, type Lang, type MeResponse } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { api, getMe, post } from '@/lib/api';
import { Avatar, cx, Logo, Spinner, yearLabel, VerifiedBadge } from './ui';
import { setupPath } from '@/lib/setup';
import { ChatMenu, ChatPopupProvider } from './chat/popup';

interface MeCtx { me: MeResponse; reload: () => Promise<void> }
const Ctx = createContext<MeCtx | null>(null);
export function useMe() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useMe must be used inside <AppShell>');
  return c;
}

/** โครงหน้าหลักตาม Figma: แถบบน (เมนู · TEMBO · ค้นหา · โปรไฟล์) + เนื้อหาคอลัมน์เดียว */
export function AppShell(props: { children: ReactNode; requireOnboarded?: boolean; /** หน้า All / Feed แบบหลายคอลัมน์ (Figma) */ wide?: boolean; /** ไม่มีกรอบเนื้อหา (หน้าแอดมินจัดเลย์เอาต์เอง) */ bare?: boolean }) {
  return <Suspense fallback={<Spinner />}><Shell {...props} /></Suspense>;
}

function Shell({ children, requireOnboarded = true, wide = false, bare = false }: { children: ReactNode; requireOnboarded?: boolean; wide?: boolean; bare?: boolean }) {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const reload = useCallback(async () => {
    try {
      const m = await getMe();
      // บังคับยอมรับข้อกำหนด + ตั้งรหัสผ่านทุกคน (รวมผู้ใช้เดิม) ก่อนใช้งานหน้าไหนก็ได้
      if (!m.termsAccepted || !m.hasPassword || !m.profileDone || (requireOnboarded && !m.onboarded)) { router.replace(setupPath(m)!); return; }
      setMe(m);
    } catch { router.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); }
  }, [router, requireOnboarded]);
  useEffect(() => { reload(); }, [reload]);

  if (!me) return <Spinner />;
  return (
    <Ctx.Provider value={{ me, reload }}>
      <ChatPopupProvider>
        <Header me={me} />
        {bare ? <main>{children}</main> : <main className={cx('mx-auto px-5 pt-4 pb-16', wide ? 'max-w-[1328px] md:px-6' : 'max-w-2xl')}>{children}</main>}
      </ChatPopupProvider>
    </Ctx.Provider>
  );
}

// ───────────── เมนู ─────────────

const MAIN_NAV = [
  { href: '/explore', en: 'Feed', th: 'ฟีด', icon: Home, match: (p: string) => p === '/explore' || p === '/feed' },
  { href: '/surveys', en: 'Surveys', th: 'แบบสอบถาม', icon: FileText, match: (p: string) => p.startsWith('/surveys') },
  { href: '/events', en: 'Events', th: 'กิจกรรม', icon: CalendarDays, match: (p: string) => p.startsWith('/events') },
  { href: '/tutors', en: 'Tutors', th: 'ติวเตอร์', icon: GraduationCap, match: (p: string) => p.startsWith('/tutors') || p.startsWith('/bookings') },
  { href: '/society', en: 'Friends', th: 'เพื่อน', icon: UsersRound, match: (p: string) => p.startsWith('/society') },
  { href: '/quests', en: 'Quests', th: 'ภารกิจ', icon: Trophy, match: (p: string) => p.startsWith('/quests') },
  { href: '/chat', en: 'Chat', th: 'แชท', icon: MessageCircle, match: (p: string) => p.startsWith('/chat') },
];
const MORE_NAV = [
  { href: '/notifications', en: 'Notifications', th: 'แจ้งเตือน', icon: Bell, match: (p: string) => p.startsWith('/notifications') },
  { href: '/coin', en: 'Coins', th: 'เหรียญ', icon: Coins, match: (p: string) => p.startsWith('/coin') },
  { href: '/rewards', en: 'Reward shop', th: 'ร้านรางวัล', icon: Gift, match: (p: string) => p.startsWith('/rewards') },
  { href: '/me', en: 'Profile', th: 'โปรไฟล์', icon: UserRound, match: (p: string) => p === '/me' },
];

/** ปิด popover เมื่อคลิกข้างนอก / กด Esc / เปลี่ยนหน้า */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return { open, setOpen, ref };
}

function MenuItem({ href, label, icon: Icon, active, onClick }: { href?: string; label: string; icon: typeof Home; active?: boolean; onClick?: () => void }) {
  const cls = cx('flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] font-bold transition-colors',
    active ? 'bg-lavender-soft text-primary' : 'text-indigo hover:bg-lavender-soft');
  const inner = <><Icon className={cx('size-5', active ? 'text-primary' : 'text-muted-foreground')} /><span className="flex-1 text-left">{label}</span></>;
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

/** Figma: TEMBO / More menu (+ เปลี่ยนภาษา) */
function MoreMenu({ isAdmin }: { isAdmin: boolean }) {
  const { open, setOpen, ref } = usePopover();
  const path = usePathname();
  const { t } = useT();
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={t('Menu', 'เมนู')} aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex size-10 items-center justify-center rounded-xl text-indigo hover:bg-lavender-soft"><Menu className="size-6" /></button>
      {open && (
        <nav aria-label={t('Main menu', 'เมนูหลัก')} className="absolute top-12 left-0 z-50 max-h-[calc(100vh-80px)] w-[300px] space-y-0.5 overflow-y-auto rounded-2xl bg-card p-2 shadow-float">
          {MAIN_NAV.map((n) => <MenuItem key={n.href} href={n.href} icon={n.icon} label={t(n.en, n.th)} active={n.match(path)} />)}
          <hr className="mx-3 my-1.5 border-border" />
          {MORE_NAV.map((n) => <MenuItem key={n.href} href={n.href} icon={n.icon} label={t(n.en, n.th)} active={n.match(path)} />)}
          {isAdmin && <MenuItem href="/admin" label={t('Admin', 'แอดมิน')} icon={ShieldCheck} active={path.startsWith('/admin')} />}
          <hr className="mx-3 my-1.5 border-border" />
          <LanguageSwitch />
        </nav>
      )}
    </div>
  );
}

/** เปลี่ยนภาษาทั้งเว็บ (จำไว้ใน cookie — API ใช้ภาษาเดียวกัน) */
export function LanguageSwitch({ compact }: { compact?: boolean }) {
  const { t, lang, setLang } = useT();
  const opts: { v: Lang; label: string }[] = [{ v: 'en', label: 'English' }, { v: 'th', label: 'ภาษาไทย' }];
  return (
    <div className={compact ? '' : 'px-3 py-1.5'}>
      {!compact && <p className="mb-1.5 flex items-center gap-2 text-xs font-bold text-muted-foreground"><Languages className="size-4" />{t('Language', 'ภาษา')}</p>}
      <div role="radiogroup" aria-label={t('Language', 'ภาษา')} className="grid grid-cols-2 gap-1 rounded-xl bg-lavender-soft p-1">
        {opts.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={lang === o.v} lang={o.v} onClick={() => setLang(o.v)}
            className={cx('flex h-9 items-center justify-center gap-1 rounded-lg text-[13px] font-bold transition-colors',
              lang === o.v ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-indigo')}>
            {lang === o.v && <Check className="size-3.5" />}{o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Figma: TEMBO / Avatar account menu */
function AccountMenu({ me }: { me: MeResponse }) {
  const { open, setOpen, ref } = usePopover();
  const router = useRouter();
  const { t, p, lang } = useT();
  async function logout() {
    await post('/auth/logout').catch(() => undefined);
    router.replace('/login');
  }
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={t('My account', 'บัญชีของฉัน')} aria-expanded={open} onClick={() => setOpen(!open)} className="rounded-full ring-primary/30 hover:ring-4">
        <Avatar name={me.displayName} size="sm" />
      </button>
      {open && (
        <div className="absolute top-12 right-0 z-50 w-[300px] rounded-2xl bg-card p-2.5 shadow-float">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={me.displayName} />
            <div className="min-w-0 leading-tight">
              <p className="flex items-center gap-1 font-extrabold"><span className="truncate">{me.displayName}</span>{me.cmuVerified && <VerifiedBadge size={15} />}</p>
              <p className="truncate text-xs text-muted-foreground">{me.faculty ? p(facultyLabel(me.faculty)) : ''} · {yearLabel(me.studyYear, lang)}</p>
              {me.cmuVerified
                ? <p className="mt-1 text-[11px] font-bold text-[#1d9bf0]">{t('Verified CMU student', 'ยืนยันตัวตน มช. แล้ว')}</p>
                : <Link href="/me#cmu" className="mt-1 flex items-center gap-1 text-[11px] font-bold text-warning-foreground"><ShieldAlert className="size-3.5" />{t('Verify @cmu.ac.th for the blue badge', 'ยืนยัน @cmu.ac.th เพื่อรับติ๊กฟ้า')}</Link>}
            </div>
          </div>
          <hr className="mx-2 my-1.5 border-border" />
          <MenuItem href="/me" label={t('Profile', 'โปรไฟล์')} icon={UserRound} />
          <MenuItem href="/coin" label={`Coin · ${me.balance.toLocaleString()}`} icon={Coins} />
          <MenuItem href="/surveys?tab=mine" label={t('My surveys', 'แบบสอบถามของฉัน')} icon={ClipboardList} />
          <MenuItem href="/surveys?tab=history" label={t('Survey history', 'ประวัติการตอบแบบสอบถาม')} icon={History} />
          <MenuItem href="/events?filter=mine" label={t('My events', 'กิจกรรมของฉัน')} icon={Ticket} />
          <MenuItem href="/society/friends" label={t('My friends', 'เพื่อนของฉัน')} icon={UsersRound} />
          <MenuItem href="/tutors?filter=bookings" label={t('My bookings', 'การจองของฉัน')} icon={GraduationCap} />
          <MenuItem href="/quests" label={t('Quest progress', 'ความคืบหน้าภารกิจ')} icon={Trophy} />
          {me.role === 'ADMIN' && <MenuItem href="/admin" label={t('Admin', 'แอดมิน')} icon={ShieldCheck} />}
          <hr className="mx-2 my-1.5 border-border" />
          <MenuItem label={t('Log out', 'ออกจากระบบ')} icon={LogOut} onClick={logout} />
        </div>
      )}
    </div>
  );
}

function Header({ me }: { me: MeResponse }) {
  const router = useRouter();
  const { t } = useT();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const onSearchPage = usePathname() === '/search';
  // หน้าค้นหามีช่องค้นหาของตัวเอง: ซ่อนช่องในแถบบน
  useEffect(() => { if (onSearchPage) setSearchOpen(false); }, [onSearchPage]);
  function search(e: FormEvent) {
    e.preventDefault();
    router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
  }
  return (
    <header className="sticky top-0 z-40 bg-card/95 backdrop-blur-xl">
      <div className="mx-auto flex h-[60px] max-w-[1440px] items-center gap-2 px-3 sm:px-5 md:h-[68px] xl:h-[72px] xl:px-14">
        <div className="flex shrink-0 items-center gap-1.5 md:w-[200px] xl:w-[300px]">
          <MoreMenu isAdmin={me.role === 'ADMIN'} />
          <Link href="/explore" aria-label="TEMBO" className="shrink-0"><Logo size="sm" /></Link>
        </div>
        <form onSubmit={search} role="search" className={cx('relative min-w-0 flex-1 md:mx-auto md:max-w-[680px]', onSearchPage ? 'invisible hidden md:flex' : searchOpen ? 'flex' : 'hidden md:flex')}>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
          <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => !q && setSearchOpen(false)} aria-label={t('Search', 'ค้นหา')} placeholder={t('Search people, events, surveys, tutors', 'ค้นหาผู้คน กิจกรรม แบบสอบถาม ติวเตอร์')}
            onFocus={() => { if (!onSearchPage) router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search'); }}
            className="h-11 w-full rounded-full bg-[#ebe7f5] pr-4 pl-11 text-[15px] outline-none placeholder:text-muted-foreground focus:bg-card focus:ring-2 focus:ring-primary" />
        </form>
        <div className={cx('ml-auto flex shrink-0 items-center justify-end gap-1 md:ml-0 md:w-[200px] xl:w-[300px]', searchOpen && 'hidden md:flex')}>
          <button type="button" aria-label={t('Search', 'ค้นหา')} onClick={() => router.push('/search')}
            className="flex size-10 items-center justify-center rounded-xl text-indigo hover:bg-lavender-soft md:hidden"><Search className="size-5" /></button>
          <NotificationBell />
          <ChatButton />
          <AccountMenu me={me} />
        </div>
      </div>
    </header>
  );
}

/** กระดิ่งพร้อมจำนวนที่ยังไม่อ่าน — โหลดใหม่ทุก 60 วินาที, เมื่อเปลี่ยนหน้า และเมื่อหน้าแจ้งเตือนอ่านแล้ว */
function NotificationBell() {
  const path = usePathname();
  const { t } = useT();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => api<{ unread: number }>('/notifications/unread-count').then((r) => alive && setUnread(r.unread)).catch(() => undefined);
    load();
    const t = setInterval(load, 60_000);
    const onRead = (e: Event) => setUnread((e as CustomEvent<number>).detail);
    window.addEventListener('tembo:unread', onRead);
    return () => { alive = false; clearInterval(t); window.removeEventListener('tembo:unread', onRead); };
  }, [path]);
  return (
    <Link href="/notifications" aria-label={unread ? t(`Notifications, ${unread} unread`, `แจ้งเตือน ยังไม่อ่าน ${unread} รายการ`) : t('Notifications', 'แจ้งเตือน')}
      className="relative flex size-10 shrink-0 items-center justify-center rounded-xl text-indigo hover:bg-lavender-soft">
      <Bell className="size-5" />
      {unread > 0 && <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-extrabold text-white">{unread > 99 ? '99+' : unread}</span>}
    </Link>
  );
}

/** ไอคอนแชท + จำนวนข้อความที่ยังไม่อ่าน/คำขอที่รอตอบ — โหลดใหม่ทุก 30 วินาทีและเมื่อเปลี่ยนหน้า */
function ChatButton() {
  const path = usePathname();
  const router = useRouter();
  const { t } = useT();
  const { open, setOpen, ref } = usePopover();
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => api<{ unread: number; requests: number }>('/chat/unread').then((r) => alive && setN(r.unread + r.requests)).catch(() => undefined);
    load();
    const t = setInterval(load, 30_000);
    const onRead = () => load();
    window.addEventListener('tembo:chat', onRead);
    return () => { alive = false; clearInterval(t); window.removeEventListener('tembo:chat', onRead); };
  }, [path]);
  // จอใหญ่: เมนูแชทแบบ Messenger · มือถือ: ไปหน้าแชท
  const toggle = () => (window.matchMedia('(min-width: 768px)').matches ? setOpen(!open) : router.push('/chat'));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={n ? t(`Chat, ${n} new`, `แชท มีใหม่ ${n}`) : t('Chat', 'แชท')}
        className={cx('relative flex size-10 shrink-0 items-center justify-center rounded-xl text-indigo hover:bg-lavender-soft', (open || path.startsWith('/chat')) && 'bg-lavender-soft text-primary')}>
        <MessageCircle className="size-5" />
        {n > 0 && <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-white">{n > 99 ? '99+' : n}</span>}
      </button>
      {open && <ChatMenu onPick={() => setOpen(false)} />}
    </div>
  );
}
export const announceChat = () => window.dispatchEvent(new Event('tembo:chat'));

/** แจ้งให้กระดิ่งอัปเดตจำนวนที่ยังไม่อ่าน */
export const announceUnread = (n: number) => window.dispatchEvent(new CustomEvent('tembo:unread', { detail: n }));

// ───────────── แท็บฟีด (ใช้ทั้งหน้า ฟีด / แบบสอบถาม / Event) ─────────────

/** เมนูหลัก 5 หมวด (Navigation Menu Structure): All · Feed · Surveys · Events · Tutor */
const FEED_TABS = [
  { key: 'feed', en: 'Feed', th: 'ฟีด', href: '/explore' },
  { key: 'survey', en: 'Surveys', th: 'แบบสอบถาม', href: '/surveys' },
  { key: 'event', en: 'Events', th: 'กิจกรรม', href: '/events' },
  { key: 'tutor', en: 'Tutors', th: 'ติวเตอร์', href: '/tutors' },
] as const;

/** Figma: Category tabs — แท็บที่เลือกพื้นม่วง ติดเส้นม่วงด้านล่าง */
export function FeedTabs({ active }: { active: (typeof FEED_TABS)[number]['key'] }) {
  const { t: tr } = useT();
  return (
    <nav aria-label={tr('Main menu', 'เมนูหลัก')} className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
      <div className="flex min-w-max gap-2 border-b-[5px] border-primary md:min-w-0">
        {FEED_TABS.map((t) => (
          <Link key={t.key} href={t.href} aria-current={active === t.key ? 'page' : undefined}
            className={cx('shrink-0 rounded-t-[14px] px-4 py-2 text-[13px] font-bold whitespace-nowrap md:px-6',
              active === t.key ? 'bg-primary text-white' : 'mb-1 rounded-b-[14px] bg-lavender text-indigo/70 hover:text-indigo')}>{tr(t.en, t.th)}</Link>
        ))}
      </div>
    </nav>
  );
}

/** แท็บย่อยของ Feed: ทั้งหมด (/explore) · สำหรับคุณ · คณะของฉัน · มหาวิทยาลัย (/feed?tab=) — แต่ละแท็บใช้ logic เดิม */
const FEED_SUB = [
  { key: 'all', en: 'All', th: 'ทั้งหมด', href: '/explore' },
  { key: 'foryou', en: 'For You', th: 'สำหรับคุณ', href: '/feed' },
  { key: 'faculty', en: 'My Faculty', th: 'คณะของฉัน', href: '/feed?tab=faculty' },
  { key: 'university', en: 'University', th: 'มหาวิทยาลัย', href: '/feed?tab=university' },
] as const;
export type FeedSubKey = (typeof FEED_SUB)[number]['key'];
export function FeedSubTabs({ active }: { active: FeedSubKey }) {
  const { t } = useT();
  return (
    <nav aria-label={t('Feed', 'ฟีด')} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5">
      {FEED_SUB.map((x) => (
        <Link key={x.key} href={x.href} scroll={false} aria-current={active === x.key ? 'page' : undefined}
          className={cx('shrink-0 rounded-full px-4 py-2 text-[13px] font-bold whitespace-nowrap', active === x.key ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-sm hover:bg-lavender-soft')}>
          {t(x.en, x.th)}
        </Link>
      ))}
    </nav>
  );
}

/** เมนูย่อยของแต่ละหมวด (ชิปสีม่วงอ่อน ใต้เมนูหลัก) */
export function SubTabs<K extends string>({ items, active, onSelect, label }: { items: { key: K; en: string; th: string; count?: number }[]; active: K; onSelect: (k: K) => void; label: string }) {
  const { t } = useT();
  return (
    <div role="tablist" aria-label={label} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5">
      {items.map((x) => (
        <button key={x.key} type="button" role="tab" aria-selected={active === x.key} onClick={() => onSelect(x.key)}
          className={cx('shrink-0 rounded-full px-4 py-2 text-[13px] font-bold whitespace-nowrap', active === x.key ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-sm hover:bg-lavender-soft')}>
          {t(x.en, x.th)}{x.count ? <span className="ml-1 opacity-75">{x.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** หัวหน้า: ชื่อ + ปุ่มสร้าง + Coin (Figma: Results heading) */
export function PageHeading({ title, subtitle, create }: { title: string; subtitle?: string; create?: { href?: string; label: string } }) {
  const { me } = useMe();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 leading-tight">
          <h1 className="truncate text-[26px] font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {create && <Link href={create.href ?? '/create'} className="rounded-full bg-primary px-4 py-2.5 text-[13px] font-bold text-white hover:bg-primary/90">{create.label} +</Link>}
          <Link href="/coin" className="flex items-center gap-1.5 rounded-full bg-coin-soft px-3.5 py-2.5 text-[13px] font-bold"><Coins className="size-4 text-warning" />{me.balance.toLocaleString()}</Link>
        </div>
      </div>
    </div>
  );
}

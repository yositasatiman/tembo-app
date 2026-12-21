'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BadgePercent, CalendarCheck, Flag, Gift, HandCoins, Megaphone, Receipt, Scale, Settings2, ShieldCheck, Coins } from 'lucide-react';
import type { AdminSummary } from '@tembo/shared';
import { api } from '@/lib/api';
import { cx } from '@/components/ui';
import { useT } from '@/lib/i18n';

type Key = keyof AdminSummary;
interface Item { id: string; en: string; th: string; icon: ReactNode; count?: Key }

/** เมนูหน้าแอดมิน: กลุ่ม "งานรอตรวจ" (มีป้ายตัวเลข) และ "ตั้งค่า" — ลำดับตรงกับ section ในหน้า */
const GROUPS: { en: string; th: string; items: Item[] }[] = [
  {
    en: 'To review', th: 'งานรอตรวจ', items: [
      { id: 'topups', en: 'Coin top-ups', th: 'คำขอเติมเหรียญ', icon: <Receipt />, count: 'topups' },
      { id: 'events', en: 'Events', th: 'กิจกรรมรอตรวจ', icon: <CalendarCheck />, count: 'events' },
      { id: 'support', en: 'Support requests', th: 'คำขอสนับสนุน', icon: <HandCoins />, count: 'support' },
      { id: 'rewards', en: 'Rewards', th: 'ร้านรางวัล', icon: <Gift />, count: 'redemptions' },
      { id: 'disputes', en: 'Tutor disputes', th: 'ข้อพิพาทติวเตอร์', icon: <Scale />, count: 'disputes' },
      { id: 'reports', en: 'User reports', th: 'รายงานผู้ใช้', icon: <Flag />, count: 'reports' },
    ],
  },
  {
    en: 'Settings', th: 'ตั้งค่า', items: [
      { id: 'settings', en: 'Platform settings', th: 'ตั้งค่าแพลตฟอร์ม', icon: <Settings2 /> },
      { id: 'ads', en: 'Ads & promotion', th: 'โฆษณา', icon: <Megaphone /> },
      { id: 'official', en: 'Official posters', th: 'สิทธิ์โพสต์ทางการ', icon: <ShieldCheck /> },
      { id: 'grant', en: 'Add test Coin', th: 'เพิ่มเหรียญทดสอบ', icon: <Coins /> },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

/** ห่อแต่ละส่วนให้มี id + เว้นระยะจากหัวเว็บเวลากดเมนูแล้วเลื่อนมา */
export function AdminSection({ id, children }: { id: string; children: ReactNode }) {
  return <section id={id} data-admin-section className="scroll-mt-[124px] md:scroll-mt-[136px] lg:scroll-mt-[96px]">{children}</section>;
}

export function AdminNav() {
  const { t } = useT();
  const [active, setActive] = useState(ALL[0].id);
  const [counts, setCounts] = useState<AdminSummary | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const clicking = useRef<number | null>(null);

  const load = useCallback(() => { api<AdminSummary>('/admin/summary').then(setCounts).catch(() => undefined); }, []);
  // ตัวเลขงานค้าง: โหลดตอนเปิด, ทุก 30 วินาที และเมื่อกลับมาที่แท็บนี้
  useEffect(() => {
    load();
    const h = setInterval(load, 30_000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(h); window.removeEventListener('focus', onFocus); };
  }, [load]);

  // ไฮไลต์เมนูของส่วนที่กำลังดูอยู่ (scroll spy)
  useEffect(() => {
    const els = ALL.map((i) => document.getElementById(i.id)).filter(Boolean) as HTMLElement[];
    const onScroll = () => {
      if (clicking.current) return;
      const line = 160;
      let cur = els[0]?.id;
      for (const el of els) if (el.getBoundingClientRect().top - line <= 0) cur = el.id;
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) cur = els[els.length - 1]?.id;
      if (cur) setActive(cur);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // เปิดหน้าด้วย #topups (เช่น จากแจ้งเตือน) → เลื่อนไปส่วนนั้นหลังเนื้อหาโหลด
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!ALL.some((i) => i.id === id)) return;
    const h = setTimeout(() => go(id, 'auto'), 400);
    return () => clearTimeout(h);
  }, []);

  // แถบเมนูแนวนอน (จอเล็ก): เลื่อนให้ปุ่มที่เลือกอยู่ในจอ
  useEffect(() => {
    // ใช้ scrollTo ของแถบเอง (scrollIntoView จะไปขัดการเลื่อนหน้าที่กำลังเลื่อนอยู่)
    const nav = bar.current;
    const el = nav?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (nav && el) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
  }, [active]);

  function go(id: string, behavior: ScrollBehavior = 'smooth') {
    setActive(id);
    if (clicking.current) clearTimeout(clicking.current);
    clicking.current = window.setTimeout(() => { clicking.current = null; }, 900);
    document.getElementById(id)?.scrollIntoView({ behavior, block: 'start' });
    history.replaceState(null, '', `#${id}`);
    load();
  }

  const badge = (k?: Key, small = false) => {
    const n = k && counts ? counts[k] : 0;
    if (!n) return null;
    return <span className={cx('ml-auto shrink-0 rounded-full bg-destructive px-1.5 text-center font-extrabold text-white tabular-nums', small ? 'min-w-[18px] text-[10px] leading-[18px]' : 'min-w-5 text-[11px] leading-5')}>{n > 99 ? '99+' : n}</span>;
  };
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;

  return (
    <>
      {/* จอใหญ่: เมนูด้านซ้าย ติดอยู่ตลอดเวลาเลื่อน */}
      <aside className="hidden lg:block">
        <nav aria-label={t('Admin sections', 'เมนูหน้าแอดมิน')} className="sticky top-[88px] max-h-[calc(100vh-104px)] space-y-4 overflow-y-auto rounded-[20px] bg-card p-3 shadow-card">
          <p className="flex items-center gap-2 px-2 pt-1 text-sm font-extrabold">
            <BadgePercent className="size-4 text-primary" />{t('Admin menu', 'เมนูแอดมิน')}
            {total > 0 && <span className="ml-auto text-[11px] font-bold text-destructive">{t(`${total} to do`, `ค้าง ${total}`)}</span>}
          </p>
          {GROUPS.map((g) => (
            <div key={g.en} className="space-y-0.5">
              <p className="px-2 pb-1 text-[10px] font-extrabold tracking-wide text-muted-foreground uppercase">{t(g.en, g.th)}</p>
              {g.items.map((i) => (
                <a key={i.id} href={`#${i.id}`} aria-current={active === i.id ? 'true' : undefined}
                  onClick={(e) => { e.preventDefault(); go(i.id); }}
                  className={cx('flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-bold transition-colors [&_svg]:size-4 [&_svg]:shrink-0',
                    active === i.id ? 'bg-primary text-white' : 'text-indigo hover:bg-lavender-soft')}>
                  {i.icon}<span className="truncate">{t(i.en, i.th)}</span>{badge(i.count)}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* จอเล็ก/แท็บเล็ต: แถบเมนูแนวนอน ติดใต้หัวเว็บ เลื่อนซ้าย-ขวาได้ */}
      <div className="sticky top-[60px] z-30 -mx-5 mb-4 bg-background/95 px-5 py-2 backdrop-blur md:top-[72px] lg:hidden">
        <nav ref={bar} aria-label={t('Admin sections', 'เมนูหน้าแอดมิน')} className="relative flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {ALL.map((i) => (
            <a key={i.id} data-id={i.id} href={`#${i.id}`} aria-current={active === i.id ? 'true' : undefined}
              onClick={(e) => { e.preventDefault(); go(i.id); }}
              className={cx('flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap [&_svg]:size-3.5',
                active === i.id ? 'bg-primary text-white' : 'bg-card text-indigo shadow-card')}>
              {i.icon}{t(i.en, i.th)}{badge(i.count, true)}
            </a>
          ))}
        </nav>
      </div>
    </>
  );
}
